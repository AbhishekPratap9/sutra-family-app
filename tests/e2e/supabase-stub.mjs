// A small in-memory stand-in for the parts of Supabase the smoke test touches.
// It has no row level security: tests/unit/rls.test.ts covers that with Postgres.
import { randomUUID } from "node:crypto";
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
    email: null,
    address: null,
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
  let uploads = [];

  return createServer(async (request, response) => {
    const url = new URL(request.url, "http://stub");
    const send = (status, body) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(body === undefined ? "" : JSON.stringify(body));
    };
    // Recordings are uploaded straight from the browser, so answer CORS.
    response.setHeader("access-control-allow-origin", "*");
    if (request.method === "OPTIONS") {
      response.setHeader("access-control-allow-headers", "*");
      response.setHeader("access-control-allow-methods", "GET, POST, PATCH, DELETE");
      response.writeHead(204);
      return response.end();
    }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);

    if (url.pathname === "/__reset") {
      tables = seed();
      uploads = [];
      return send(200, {});
    }
    if (url.pathname === "/auth/v1/user") {
      return request.headers.authorization === `Bearer ${accessToken}`
        ? send(200, user)
        : send(401, { message: "invalid token" });
    }
    if (url.pathname === "/auth/v1/.well-known/jwks.json") return send(200, { keys: [] });
    if (url.pathname.startsWith("/storage/v1/object/list/")) return send(200, []);
    if (url.pathname === "/__dump") return send(200, { tables, uploads });
    if (request.method === "POST" && url.pathname.startsWith("/storage/v1/object/voice-audio/")) {
      const path = url.pathname.slice("/storage/v1/object/voice-audio/".length);
      uploads.push({ path, bytes: Buffer.concat(chunks).length });
      return send(200, { Key: `voice-audio/${path}`, Id: randomUUID() });
    }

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
    if (request.method === "PATCH") {
      const changes = JSON.parse(Buffer.concat(chunks).toString());
      for (const row of found) Object.assign(row, changes);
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
    if (request.method === "POST") {
      const body = JSON.parse(Buffer.concat(chunks).toString());
      // Column defaults the database would fill in.
      const row = { ...seed().family_members[1], id: randomUUID(), ...body };
      tables[table].push(row);
      return send(201, request.headers.accept?.includes("vnd.pgrst.object") ? row : [row]);
    }
    return send(405, { message: "Not supported by the stub" });
  }).listen(port, "127.0.0.1");
}
