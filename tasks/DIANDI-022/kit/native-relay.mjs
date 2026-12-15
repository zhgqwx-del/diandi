import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { appendFile, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { isAbsolute, join } from "node:path";

const state = process.env.DIANDI022_STATE;
assert.ok(state && isAbsolute(state), "Set DIANDI022_STATE to the private instance directory");
const { ports } = JSON.parse(await readFile(join(state, "config.json"), "utf8"));
for (const port of [ports.memory, ports.nativeRelay]) {
  assert.ok(Number.isInteger(port) && port >= 1024 && port <= 65535, "Invalid local native relay port");
}
const upstream = `http://127.0.0.1:${ports.memory}`;
const boot = randomUUID();
const faultPath = join(state, "native-fault.json");
const tracePath = join(state, "native-trace.jsonl");
const routes = new Set([
  "/v1/sources:upsert", "/v1/native-chat:check", "/v1/native-chat:control", "/v1/native-chat:deleted",
  "/v1/native-chat:evidence", "/v1/native-chat:recovery-next",
]);
const scopeId = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;

async function faults() {
  const raw = await readFile(faultPath, "utf8").catch(error => {
    if (error?.code === "ENOENT") return "{}";
    throw error;
  });
  const rules = JSON.parse(raw);
  if (!rules || typeof rules !== "object" || Array.isArray(rules)
    || Object.keys(rules).some(key => !["upsert", "check"].includes(key))) {
    throw new Error("Invalid local native relay rules");
  }
  for (const ids of Object.values(rules)) {
    if (!Array.isArray(ids) || ids.some(id => typeof id !== "string" || !scopeId.test(id))) {
      throw new Error("Invalid local native relay conversation IDs");
    }
  }
  return rules;
}

function trace(event) {
  // Identifiers and outcome only. Never persist a request body, bearer or reply.
  return appendFile(tracePath, JSON.stringify({ boot, ...event }) + "\n", { mode: 0o600 });
}

function localReply(response, status, code) {
  response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  response.end(JSON.stringify({ error: { code } }));
}

async function dispatch(request, response) {
  if (request.method === "GET" && request.url === "/readyz") {
    response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end('{"status":"ready"}');
    return;
  }
  const path = request.url;
  if (request.method !== "POST" || !routes.has(path)) {
    localReply(response, 404, "LOCAL_NATIVE_ROUTE_NOT_FOUND");
    request.resume();
    return;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 65_536) {
      localReply(response, 413, "LOCAL_NATIVE_REQUEST_TOO_LARGE");
      request.resume();
      return;
    }
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks);
  const rules = await faults();
  if (path === "/v1/sources:upsert" || path === "/v1/native-chat:check") {
    let input;
    try { input = JSON.parse(body.toString("utf8")); }
    catch { localReply(response, 400, "LOCAL_NATIVE_INVALID_JSON"); return; }
    const upsert = path === "/v1/sources:upsert";
    const conversationId = upsert ? input?.origin_ref?.conversation_id : input?.conversation_id;
    if (typeof conversationId !== "string" || !scopeId.test(conversationId)) {
      localReply(response, 400, "LOCAL_NATIVE_INVALID_SCOPE");
      return;
    }
    const blocked = (upsert ? rules.upsert : rules.check)?.includes(conversationId) ?? false;
    if (upsert) {
      const itemId = input?.origin_ref?.item_id;
      if (typeof itemId !== "string" || !scopeId.test(itemId)) {
        localReply(response, 400, "LOCAL_NATIVE_INVALID_ITEM");
        return;
      }
      await trace({ event: "upsert", conversationId, itemId, disposition: blocked ? "blocked" : "forwarded" });
    }
    if (blocked) {
      localReply(response, 503, "LOCAL_NATIVE_ACCEPTANCE_HOLD");
      return;
    }
  }
  const names = ["authorization", "content-type", "idempotency-key", "x-diandi-expected-tenant", "x-diandi-expected-owner",
    "x-diandi-recovery-checkpoint"];
  const headers = Object.fromEntries(names.flatMap(name => typeof request.headers[name] === "string" ? [[name, request.headers[name]]] : []));
  const reply = await fetch(upstream + path, { method: "POST", headers, body, redirect: "error", signal: AbortSignal.timeout(2200) });
  const bytes = Buffer.from(await reply.arrayBuffer());
  response.writeHead(reply.status, { "content-type": reply.headers.get("content-type") ?? "application/json", "cache-control": "no-store" });
  response.end(bytes);
}

const server = createServer((request, response) => {
  dispatch(request, response).catch(() => {
    if (response.headersSent) response.destroy();
    else localReply(response, 503, "LOCAL_NATIVE_RELAY_UNAVAILABLE");
  });
});
server.on("error", () => { console.error("DIANDI-022 native relay could not listen"); process.exitCode = 1; });
await trace({ event: "boot" });
server.listen(ports.nativeRelay, "127.0.0.1", () => console.log("DIANDI-022 native relay ready"));
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => { server.close(); server.closeAllConnections(); });
}
