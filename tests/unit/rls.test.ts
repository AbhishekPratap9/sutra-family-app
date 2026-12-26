import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Runs the real migrations in an in-process Postgres with minimal stand-ins for
 * the Supabase `auth` and `storage` schemas, then queries as two different users.
 */
const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";
const RELATIVE_USER = "33333333-3333-4333-8333-333333333333";
const FAMILY_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const FAMILY_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MEMBER_A = "a0000000-0000-4000-8000-000000000001";
const MEMBER_B = "b0000000-0000-4000-8000-000000000001";

const migration = (name: string) =>
  readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8");

let db: PGlite;

async function as(userId: string) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId]);
  await db.exec("set role authenticated");
}

async function count(sql: string, params: unknown[] = []) {
  const result = await db.query(sql, params);
  return result.rows.length;
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role authenticated;
    create role anon;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean);
    create table storage.objects (id serial primary key, bucket_id text, name text);
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql immutable as
      $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  `);
  await db.exec(migration("0001_initial_schema.sql"));
  await db.exec(migration("0002_hardening.sql"));
  // Table privileges must come from the migrations, not from this harness.
  await db.exec(migration("0003_grants.sql"));
  await db.exec(migration("0004_contact_details.sql"));
  await db.exec(`
    grant usage on schema auth, storage to authenticated;
    grant all on all tables in schema storage to authenticated;
    grant usage on all sequences in schema storage to authenticated;
    insert into auth.users (id) values ('${USER_A}'), ('${USER_B}'), ('${RELATIVE_USER}');
  `);

  for (const [user, family, member] of [
    [USER_A, FAMILY_A, MEMBER_A],
    [USER_B, FAMILY_B, MEMBER_B],
  ] as const) {
    await as(user);
    // Inserted without RETURNING: see the note in src/lib/family.ts.
    await db.query("insert into families (id, name, created_by) values ($1, 'Fam', $2)", [
      family,
      user,
    ]);
    await db.query(
      "insert into family_members (id, family_id, display_name, relation_label) values ($1, $2, 'Amma', 'Mum')",
      [member, family],
    );
    await db.query(
      "insert into interactions (family_id, member_id, channel, direction) values ($1, $2, 'manual_log', 'outbound')",
      [family, member],
    );
    await db.query(
      "insert into memory_facts (family_id, member_id, fact_text) values ($1, $2, 'Knee check-up')",
      [family, member],
    );
    await db.query("insert into storage.objects (bucket_id, name) values ('voice-audio', $1)", [
      `${family}/clip-src.webm`,
    ]);
  }
});

describe("row level security", () => {
  it("shows each user only their own family's rows", async () => {
    await as(USER_B);
    for (const table of ["families", "family_members", "interactions", "memory_facts"]) {
      expect(await count(`select * from ${table}`), table).toBe(1);
    }
    expect(await count("select * from family_members where id = $1", [MEMBER_A])).toBe(0);
  });

  it("blocks cross-account writes", async () => {
    await as(USER_B);
    await expect(
      db.query(
        "insert into family_members (family_id, display_name, relation_label) values ($1, 'X', 'Y')",
        [FAMILY_A],
      ),
    ).rejects.toThrow(/row-level security/);
    expect(
      await count("update family_members set display_name = 'X' where id = $1 returning id", [
        MEMBER_A,
      ]),
    ).toBe(0);
    expect(await count("delete from families where id = $1 returning id", [FAMILY_A])).toBe(0);
  });

  it("blocks cross-account storage reads and writes", async () => {
    await as(USER_B);
    expect(await count("select * from storage.objects")).toBe(1);
    await expect(
      db.query("insert into storage.objects (bucket_id, name) values ('voice-audio', $1)", [
        `${FAMILY_A}/planted.mp3`,
      ]),
    ).rejects.toThrow(/row-level security/);
  });

  it("keeps webhook_events closed to end users", async () => {
    await as(USER_A);
    await expect(
      db.query("insert into webhook_events (event_id, provider) values ('e1', 'sarvam')"),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("0003 grants", () => {
  it("lets the server role reach every table and leaves anonymous users out", async () => {
    await db.exec("reset role");
    await db.exec("set role service_role");
    for (const table of ["families", "scheduled_nudges", "webhook_events"]) {
      await expect(db.query(`select * from ${table}`), table).resolves.toBeDefined();
    }
    await db.exec("reset role");
    await db.exec("set role anon");
    await expect(db.query("select * from families")).rejects.toThrow(/permission denied/);
    await db.exec("reset role");
  });
});

describe("0002 hardening", () => {
  it("rejects a row that points at another family's member", async () => {
    await as(USER_B);
    await expect(
      db.query(
        "insert into interactions (family_id, member_id, channel, direction) values ($1, $2, 'manual_log', 'outbound')",
        [FAMILY_B, MEMBER_A],
      ),
    ).rejects.toThrow(/interactions_member_family_fk/);
  });

  it("rejects an audio path outside the family folder", async () => {
    await as(USER_B);
    await expect(
      db.query("update interactions set source_audio_path = $1 where family_id = $2", [
        `${FAMILY_A}/clip-src.webm`,
        FAMILY_B,
      ]),
    ).rejects.toThrow(/interactions_source_audio_in_family/);
  });

  it("stops a non-owner member from forging another member's consent or roles", async () => {
    await as(USER_A);
    await db.query(
      "insert into family_members (family_id, user_id, display_name, relation_label) values ($1, $2, 'Cousin', 'Cousin')",
      [FAMILY_A, RELATIVE_USER],
    );
    await as(RELATIVE_USER);
    await expect(
      db.query("update family_members set ai_call_consent_at = now() where id = $1", [MEMBER_A]),
    ).rejects.toThrow(/privileged member fields/);
    await expect(
      db.query("update family_members set role = 'admin' where user_id = $1", [RELATIVE_USER]),
    ).rejects.toThrow(/privileged member fields/);
    for (const column of ["email", "address"]) {
      await expect(
        db.query(`update family_members set ${column} = 'x@example.test' where id = $1`, [MEMBER_A]),
        column,
      ).rejects.toThrow(/privileged member fields/);
    }
    // Ordinary edits and their own consent still work.
    expect(
      await count("update family_members set cadence_days = 5 where id = $1 returning id", [
        MEMBER_A,
      ]),
    ).toBe(1);
    expect(
      await count(
        "update family_members set ai_call_consent_at = now() where user_id = $1 returning id",
        [RELATIVE_USER],
      ),
    ).toBe(1);
  });
});

describe("what Phase 5 relies on", () => {
  it("will not let an upsert take over another account's push subscription", async () => {
    const upsert = (user: string) =>
      db.query(
        `insert into push_subscriptions (user_id, endpoint, p256dh, auth)
         values ($1, 'https://fcm.googleapis.com/x', 'k', 'a')
         on conflict (endpoint) do update set user_id = excluded.user_id`,
        [user],
      );
    await as(USER_A);
    await upsert(USER_A);
    await as(USER_B);
    // The subscribe route turns this error code into a 409.
    await expect(upsert(USER_B)).rejects.toMatchObject({ code: "42501" });
  });

  // Keep last: it deletes family A.
  it("removes every child row when the owner deletes a family", async () => {
    await as(USER_A);
    await db.query(
      `insert into scheduled_nudges (family_id, member_id, run_at, nudge_type)
       values ($1, $2, now(), 'push_reminder')`,
      [FAMILY_A, MEMBER_A],
    );
    expect(await count("delete from families where id = $1 returning id", [FAMILY_A])).toBe(1);
    await db.exec("reset role");
    for (const table of ["family_members", "interactions", "memory_facts", "scheduled_nudges"]) {
      expect(await count(`select * from ${table} where family_id = $1`, [FAMILY_A]), table).toBe(0);
    }
  });
});
