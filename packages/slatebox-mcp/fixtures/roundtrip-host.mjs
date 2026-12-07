// A local fake of the Slatebox endpoints the diagram round trip uses: /oauth device sign-in,
// /api/v1/me, /projects, /slates/mermaid (create and sync, with or without touched),
// /slates/{id} and /slates/{id}/comments. It records every byte it is sent, so tests can assert
// what leaves the machine. Not a model of the real planner: notes sit on a grid.
import http from "node:http";
import { classify, nodesOf } from "../src/roundtrip/hook.mjs";

export async function startRoundtripHost({ touched = true, device = true } = {}) {
  const state = {
    requests: [],
    tokens: new Set(["sbx_fixture_personal_token"]),
    projects: [],
    slates: new Map(),
    comments: new Map(),
    force: [],
    tokenPolls: 0,
    touchedSupported: touched,
    deviceSupported: device,
    seq: 0,
  };
  const send = (res, status, body) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(body === undefined ? "" : JSON.stringify(body));
  };
  const problem = (res, status, code, message) => send(res, status, { error: { code, message } });

  const layout = (mermaid) => {
    const { kind } = classify(mermaid);
    return { kind, nodes: nodesOf(mermaid, kind) };
  };

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      const url = new URL(req.url, "http://x");
      state.requests.push({ method: req.method, path: url.pathname, query: url.search, headers: req.headers, body: raw });
      const forced = state.force.findIndex((f) => f.method === req.method && f.path.test(url.pathname));
      if (forced >= 0) {
        const f = state.force[forced];
        if (!f.times || --f.times <= 0) state.force.splice(forced, 1);
        return send(res, f.status, f.body);
      }
      if (url.pathname === "/oauth/device_authorization" && req.method === "POST") {
        if (!state.deviceSupported) return send(res, 400, { error: "invalid_scope" });
        return send(res, 200, { device_code: "dev-code-1", user_code: "ABCD-EFGH", verification_uri: `${origin}/device`, verification_uri_complete: `${origin}/device?code=ABCD-EFGH`, expires_in: 600, interval: 1 });
      }
      if (url.pathname === "/oauth/token" && req.method === "POST") {
        state.tokenPolls++;
        if (state.tokenPolls < 2) return send(res, 400, { error: "authorization_pending" });
        state.tokens.add("sbo_fixture_device_token");
        return send(res, 200, { access_token: "sbo_fixture_device_token", token_type: "Bearer", expires_in: 7776000, scope: "slates:read slates:write projects:read projects:write" });
      }
      if (!url.pathname.startsWith("/api/v1/")) return problem(res, 404, "not_found", "No such route.");
      const token = (req.headers.authorization || "").replace(/^Bearer /, "");
      if (!state.tokens.has(token)) return problem(res, 401, "sign_in_required", "Sign in.");
      const route = url.pathname.slice("/api/v1".length);
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch { return problem(res, 400, "invalid_request", "Send JSON."); }

      if (route === "/me") return send(res, 200, { id: "acct-1", name: "Fixture Person" });
      if (route === "/projects" && req.method === "GET") return send(res, 200, { projects: state.projects });
      if (route === "/projects" && req.method === "POST") {
        const p = { projectId: `proj${++state.seq}`, kind: "drive", driveId: "", name: body.name, role: "owner" };
        p.driveId = p.projectId;
        state.projects.push(p);
        return send(res, 201, { ...p, mode: "save" });
      }
      if (route === "/slates/mermaid" && req.method === "POST") {
        if (body.touched !== undefined && !state.touchedSupported) return problem(res, 400, "invalid_request", "touched is not a field this request accepts.");
        if (body.touched !== undefined && !body.sync) return problem(res, 400, "invalid_request", "touched goes with sync: true.");
        const { kind, nodes } = layout(body.mermaid);
        if (!kind) return problem(res, 422, "mermaid_unsupported", "Not a diagram kind this reads.");
        if (/BROKEN/.test(body.mermaid)) return problem(res, 400, "mermaid_invalid", "Line 3: expected a node.");
        if (!body.shareId) {
          const shareId = `s${++state.seq}`;
          const notes = new Map(nodes.map((n, i) => [n.id, { id: n.id, text: n.label, x: 100 + (i % 4) * 200, y: 100 + Math.floor(i / 4) * 150, width: 140, height: 60, shape: "rectangle" }]));
          state.slates.set(shareId, { shareId, name: body.name, projectId: body.projectId, revision: 1, notes, access: { visibility: "private", yourRole: "EDIT", isOwner: true, canEdit: true, linkRole: null, othersCanEdit: false } });
          return send(res, 201, { ok: true, mode: "save", shareId, url: `${origin}/canvas/${shareId}`, revision: 1, kind, notes: nodes.length, lines: 0, created: nodes.map((n) => n.id), message: "Imported." });
        }
        const slate = state.slates.get(body.shareId);
        if (!slate) return problem(res, 404, "not_found", "No such slate.");
        if (!body.sync) return problem(res, 400, "invalid_request", "fixture only syncs");
        const base = body.base ? new Set(layout(body.base).nodes.map((n) => n.id)) : new Set();
        const t = body.touched ?? {};
        const want = new Map(nodes.map((n) => [n.id, n]));
        const created = [], updated = [], deleted = [], kept = [];
        for (const [id, n] of want) {
          const has = slate.notes.get(id);
          if (!has) {
            if (t[id]?.includes("deleted")) { kept.push(id); continue; }
            slate.notes.set(id, { id, text: n.label, x: 100 + slate.notes.size * 200, y: 400, width: 140, height: 60, shape: "rectangle" });
            created.push(id);
          } else if (has.text !== n.label) {
            if (t[id]?.includes("text")) kept.push(id);
            else { has.text = n.label; updated.push(id); }
          }
        }
        for (const id of [...slate.notes.keys()]) if (!want.has(id) && base.has(id)) { slate.notes.delete(id); deleted.push(id); }
        if (created.length || updated.length || deleted.length) slate.revision++;
        return send(res, 201, { ok: true, mode: "save", shareId: slate.shareId, url: `${origin}/canvas/${slate.shareId}`, revision: slate.revision, kind, notes: created.length, lines: 0, created, updated, deleted, kept, warnings: [], message: "Synced." });
      }
      const m = /^\/slates\/([^/]+)(\/comments)?$/.exec(route);
      if (m && req.method === "GET") {
        const slate = state.slates.get(decodeURIComponent(m[1]));
        if (!slate) return problem(res, 404, "not_found", "No such slate.");
        if (m[2]) return send(res, 200, { comments: state.comments.get(slate.shareId) ?? [] });
        return send(res, 200, { shareId: slate.shareId, revision: slate.revision, name: slate.name, url: `${origin}/canvas/${slate.shareId}`, access: slate.access, nodeCount: slate.notes.size, nodes: [...slate.notes.values()].map((n) => ({ ...n })), nextCursor: null });
      }
      return problem(res, 404, "not_found", "No such route.");
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    origin,
    state,
    /** A person's edit on the slate: fn(notes Map, slate) → revision++. */
    edit(shareId, fn) {
      const slate = state.slates.get(shareId);
      fn(slate.notes, slate);
      slate.revision++;
    },
    comment(shareId, comment) {
      const list = state.comments.get(shareId) ?? [];
      list.push({ commentId: `c${++state.seq}`, resolved: false, created: new Date().toISOString(), author: "Fixture Person", yours: true, ...comment });
      state.comments.set(shareId, list);
    },
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }),
  };
}
