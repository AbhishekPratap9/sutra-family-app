// A small in-memory stand-in for the parts of Supabase the smoke test touches.
// It has no row level security: tests/unit/rls.test.ts covers that with Postgres.
import { createServer } from "node:http";
import fixtures from "./fixtures.json" with { type: "json" };

const { userId, userEmail, familyId, memberId, accessToken } = fixtures;
const user = { id: userId, email: userEmail, aud: "authenticated", role: "authenticated" };

function seed() {
  const created_at = new Date(Date.now() - 10 * 86_400_000).toISOString();
  const member = {
    family_id: familyId,
    preferred_lang: "hi-IN",
    timezone: "Asia/Kolkata",
    phone_e164: null,
    quiet_hours_start: "22:00:00",
    quiet_hours_end: "07:30:00",
    cadence_days: 3,
    keyterms: [],
    ai_call_consent_at: null,
    voice_clone_consent_at: null,
    sarvam_voice_speaker: "shubh_enhi_companion",
    role: "member",
    last_contact_at: null,
    created_at,
  };
  return {
    families: [{ id: familyId, name: "My Family", created_by: userId, created_at }],
    family_members: [
      { ...member, id: "self", user_id: userId, display_name: "Tester", relation_label: "Me" },
      { ...member, id: memberId, user_id: null, display_name: "Amma", relation_label: "Mum" },
    ],
    memory_facts: [
      {
        id: "fact-1",
        family_id: familyId,
        member_id: memberId,
        fact_text: "Knee check-up this week",
        due_date: null,
        source_interaction_id: null,
        resolved: false,
        created_at,
      },
    ],
    interactions: [],
    push_subscriptions: [],
    scheduled_nudges: [],
  };
}

export function startStub(port) {
  let tables = seed();

  return createServer((request, response) => {
    const url = new URL(request.url, "http://stub");
    const send = (status, body) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(body === undefined ? "" : JSON.stringify(body));
    };
    request.resume();

    if (url.pathname === "/__reset") {
      tables = seed();
      return send(200, {});
    }
    if (url.pathname === "/auth/v1/user") {
      return request.headers.authorization === `Bearer ${accessToken}`
        ? send(200, user)
        : send(401, { message: "invalid token" });
    }
    if (url.pathname === "/auth/v1/.well-known/jwks.json") return send(200, { keys: [] });
    if (url.pathname.startsWith("/storage/v1/object/list/")) return send(200, []);

    const table = url.pathname.match(/^\/rest\/v1\/([a-z_]+)$/)?.[1];
    if (!table || !tables[table]) return send(404, { message: `No stub for ${url.pathname}` });

    // Only `eq` filters are applied; the other filters the app uses do not
    // change the result for this seed data.
    const matches = (row) =>
      [...url.searchParams].every(
        ([column, value]) => !value.startsWith("eq.") || String(row[column]) === value.slice(3),
      );
    const found = tables[table].filter(matches);

    if (request.method === "GET" || request.method === "HEAD") {
      const single = request.headers.accept?.includes("vnd.pgrst.object");
      return send(200, single ? found[0] : found);
    }
    if (request.method === "DELETE") {
      tables[table] = tables[table].filter((row) => !matches(row));
      if (table === "families") {
        const gone = new Set(found.map((family) => family.id));
        for (const name of Object.keys(tables)) {
          tables[name] = tables[name].filter((row) => !gone.has(row.family_id));
        }
      }
      return send(204);
    }
    return send(405, { message: "Not supported by the stub" });
  }).listen(port, "127.0.0.1");
}
