import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { isAbsolute, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const state = process.env.DIANDI022_STATE;
const phase = process.argv[2];
assert.ok(state && isAbsolute(state) && ["before", "after"].includes(phase),
  "Set DIANDI022_STATE and run verify-native.mjs before|after");
const config = JSON.parse(await readFile(join(state, "config.json"), "utf8"));
const { ports, tenantId, agentId, keys, accounts, native, mysql: mysqlConfig } = config;
assert.equal(mysqlConfig.database, "diandi_delivery_test", "Expected a disposable DIANDI-022 database");
const origin = port => {
  assert.ok(Number.isInteger(port) && port >= 1024 && port <= 65535, "Invalid local instance port");
  return `http://127.0.0.1:${port}`;
};
const agent = origin(ports.router), memory = origin(ports.memory);
const beforePath = join(state, "native-before.json");
const faultPath = join(state, "native-fault.json");
const tracePath = join(state, "native-trace.jsonl");
const mysql = createRequire(new URL("../agent-service/package.json", import.meta.url))("mysql2/promise");
const pg = createRequire(new URL("../mem-you-service/package.json", import.meta.url))("pg");

async function jsonRequest(base, path, { method = "GET", headers = {}, body } = {}) {
  const reply = await fetch(base + path, {
    method, headers: { ...headers, ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(4500), redirect: "error",
  });
  return { status: reply.status, body: reply.status === 204 ? undefined : await reply.json() };
}

const agentCall = (path, { method, body, key, owner = accounts.a.owner } = {}) => jsonRequest(agent, path, {
  method, body, headers: { authorization: `Bearer ${keys.service}`, "x-user-id": owner,
    ...(key ? { "idempotency-key": key } : {}) },
});
const memoryCall = (path, token, body, key) => jsonRequest(memory, path, {
  method: "POST", body, headers: { authorization: `Bearer ${token}`, "x-diandi-expected-tenant": tenantId,
    "x-diandi-expected-owner": accounts.a.owner, ...(key ? { "idempotency-key": key } : {}) },
});

async function until(description, read, timeout = 18_000) {
  const deadline = performance.now() + timeout;
  do {
    const value = await read();
    if (value) return value;
    await delay(75);
  } while (performance.now() < deadline);
  assert.fail(`Timed out waiting for ${description}`);
}

async function traces() {
  const lines = (await readFile(tracePath, "utf8")).split("\n");
  lines.pop(); // An append concurrent with this read may have an incomplete last row.
  return lines.filter(Boolean).map(line => JSON.parse(line));
}

function newestBoot(rows) {
  const boot = rows.findLast(row => row.event === "boot")?.boot;
  assert.match(boot ?? "", /^[a-f0-9-]{36}$/u, "Native loopback route must record its process boot");
  return boot;
}

function deliveries(rows, item) {
  return rows.filter(row => row.event === "upsert" && row.conversationId === item.sessionId && row.itemId === item.itemId);
}

async function setFault(upsert, check = []) {
  const temporary = faultPath + "." + randomUUID();
  try {
    await writeFile(temporary, JSON.stringify({ upsert, check }), { mode: 0o600, flag: "wx" });
    await rename(temporary, faultPath);
  } finally { await rm(temporary, { force: true }); }
}

async function openSession() {
  const reply = await agentCall("/v1/sessions", { method: "POST", body: { agentId, agentVersion: 1 } });
  assert.equal(reply.status, 201, "Agent must create an ordinary native session");
  assert.equal(reply.body.userId, accounts.a.owner);
  return reply.body.id;
}

async function chat(sessionId, text) {
  const path = `/v1/sessions/${sessionId}/turns`;
  const input = [{ type: "text", text }];
  const accepted = await agentCall(path, { method: "POST", key: randomUUID(), body: { stream: false, input } });
  assert.equal(accepted.status, 202, "Native chat turn must be accepted");
  const turnId = accepted.body.turn.id;
  await until("completed synthetic native turn", async () => {
    const current = await agentCall(`${path}/${turnId}`);
    assert.equal(current.status, 200);
    assert.ok(!["failed", "cancelled", "interrupted"].includes(current.body.status), "Synthetic native turn unexpectedly failed");
    return current.body.status === "completed";
  });
  const items = await agentCall(`/v1/sessions/${sessionId}/items`);
  assert.equal(items.status, 200);
  const user = items.body.data.filter(item => item.turnId === turnId && item.type === "userMessage");
  assert.equal(user.length, 1);
  assert.deepEqual(user[0].content, input);
  assert.equal(items.body.data.filter(item => item.turnId === turnId && item.type === "agentMessage").length, 1);
  return { sessionId, itemId: user[0].id };
}

const exact = (sessionId, slot, version, owner) => agentCall(`/v1/sessions/${sessionId}/native-chat/evidence`, {
  method: "POST", body: { slot, version }, owner,
});

async function currentProjection(sessionId, slot, version, value) {
  return until("current native projection", async () => {
    const reply = await exact(sessionId, slot, version);
    if (reply.status === 404 || reply.status === 409) return undefined;
    assert.equal(reply.status, 200);
    assert.equal(reply.body.ref.version, version);
    assert.equal(reply.body.content.structured.schema_id, "conversation.native-declaration");
    assert.equal(reply.body.content.structured.data.value, value);
    return reply.body;
  });
}

async function assertStale(sessionId, slot, previousValue) {
  const stale = await exact(sessionId, slot, 1);
  assert.equal(stale.status, 409, "Old native projection must be stale");
  assert.equal(stale.body.error.code, "STALE_REFERENCE");
  assert.equal(stale.body.content, undefined);
  assert.ok(!JSON.stringify(stale.body).includes(previousValue));
}

async function readJournal(db, item) {
  const [rows] = await db.execute(`SELECT source_id,state,memory_operation_id FROM diandi_native_input_journal
    WHERE item_id=? AND session_id=? AND tenant_id=? AND owner_id=? AND source_system_id=?`,
  [item.itemId, item.sessionId, tenantId, accounts.a.owner, native.system]);
  assert.ok(rows.length <= 1);
  return rows[0];
}

async function readSource(db, sourceId) {
  const { rows } = await db.query("SELECT document, operation_id FROM source_revisions WHERE tenant_id=$1 AND owner_id=$2 AND source_id=$3",
    [tenantId, accounts.a.owner, sourceId]);
  assert.ok(rows.length <= 1);
  return rows[0];
}

async function applied(mysqlDb, pgDb, item) {
  return until("one real native write and its durable receipt", async () => {
    const row = await readJournal(mysqlDb, item);
    if (row?.state !== "applied") return undefined;
    const source = await readSource(pgDb, row.source_id);
    assert.equal(source?.document.lifecycle, "active");
    assert.equal(source?.operation_id, row.memory_operation_id);
    assert.ok(deliveries(await traces(), item).some(event => event.disposition === "forwarded"));
    return row;
  });
}

async function pending(mysqlDb, pgDb, item) {
  return until("one durable native input with its upstream delivery held", async () => {
    const row = await readJournal(mysqlDb, item);
    if (!row || !deliveries(await traces(), item).some(event => event.disposition === "blocked")) return undefined;
    assert.equal(row.state, "pending");
    assert.equal(row.memory_operation_id, null);
    assert.equal(await readSource(pgDb, row.source_id), undefined);
    return row;
  });
}

async function assertControls(pgDb, entry) {
  const { rows } = await pgDb.query(`SELECT control_kind,control_generation::int FROM native_chat_gates
    WHERE tenant_id=$1 AND owner_id=$2 AND source_system_id=$3 AND conversation_id=$4`,
  [tenantId, accounts.a.owner, native.system, entry.sessionId]);
  assert.deepEqual(rows, [{ control_kind: entry.kind, control_generation: entry.kind === "deleted" ? 2 : 1 }]);
  const checked = await memoryCall("/v1/native-chat:check", native.token, {
    source_system_id: native.system, conversation_id: entry.sessionId,
  });
  assert.equal(checked.status, 200);
  assert.equal(checked.body.status, "suppressed");
  const old = await readSource(pgDb, entry.appliedSourceId);
  assert.deepEqual(old?.document, { lifecycle: entry.kind === "deleted" ? "deleted" : "retracted" });
  assert.equal(await readSource(pgDb, entry.pendingSourceId), undefined);
  assert.equal((await exact(entry.sessionId, entry.slot, 1)).status, 404);
  assert.equal((await agentCall(`/v1/sessions/${entry.sessionId}/items`)).status, entry.kind === "deleted" ? 404 : 200);
}

async function prepare(mysqlDb, pgDb) {
  assert.equal(await readFile(beforePath, "utf8").catch(error => {
    if (error?.code === "ENOENT") return undefined;
    throw error;
  }), undefined, "This instance already contains a native restart checkpoint");
  const run = randomUUID().slice(0, 8);
  const correction = { sessionId: await openSession(), slot: `local-proof-${run}`, oldValue: `简洁-${run}`, value: `详细-${run}` };
  await applied(mysqlDb, pgDb, await chat(correction.sessionId, `记住 偏好 ${correction.slot}：${correction.oldValue}`));
  await currentProjection(correction.sessionId, correction.slot, 1, correction.oldValue);
  await applied(mysqlDb, pgDb, await chat(correction.sessionId, `更正 偏好 ${correction.slot} v1：${correction.value}`));
  correction.evidence = await currentProjection(correction.sessionId, correction.slot, 2, correction.value);
  await assertStale(correction.sessionId, correction.slot, correction.oldValue);
  assert.equal((await exact(correction.sessionId, correction.slot, 2, accounts.b.owner)).status, 404);

  const targeted = [];
  for (const kind of ["deleted", "access_revoked"]) {
    const sessionId = await openSession();
    const slot = `control-${kind === "deleted" ? "del" : "rev"}-${run}`;
    const live = await applied(mysqlDb, pgDb, await chat(sessionId, `记住 偏好 ${slot}：原生候选-${run}`));
    await currentProjection(sessionId, slot, 1, `原生候选-${run}`);
    targeted.push({ kind, slot, sessionId, appliedSourceId: live.source_id });
  }
  const unrelatedSession = await openSession();
  const heldSessions = [...targeted.map(entry => entry.sessionId), unrelatedSession];
  await setFault(heldSessions);
  for (const entry of targeted) {
    entry.pending = await chat(entry.sessionId, `待发送的控制输入-${entry.kind}-${run}`);
    entry.pendingSourceId = (await pending(mysqlDb, pgDb, entry.pending)).source_id;
  }
  const unrelated = await chat(unrelatedSession, `待发送的无关输入-${run}`);
  const unrelatedRow = await pending(mysqlDb, pgDb, unrelated);
  const [deleted, revoked] = targeted;
  await setFault(heldSessions, [revoked.sessionId]);
  assert.equal((await agentCall(`/v1/sessions/${deleted.sessionId}`, { method: "DELETE", owner: accounts.b.owner })).status, 404);
  assert.equal((await agentCall(`/v1/sessions/${deleted.sessionId}`, { method: "DELETE" })).status, 204);
  const event = `diandi022-native-revoke-${run}`;
  const access = await memoryCall("/v1/native-chat:control", native.control, { source_system_id: native.system,
    conversation_id: revoked.sessionId, control_event_id: event, control_position: event, control_kind: "access_revoked",
    control_generation: 1 }, event);
  assert.equal(access.status, 200);
  assert.equal(access.body.local_enforced, true);
  for (const entry of targeted) await assertControls(pgDb, entry);
  assert.equal((await readJournal(mysqlDb, deleted.pending)).state, "suppressed");
  assert.equal((await readJournal(mysqlDb, revoked.pending)).state, "pending");
  assert.equal((await readJournal(mysqlDb, unrelated)).state, "pending");
  const observed = await traces();
  await writeFile(beforePath, JSON.stringify({ boot: newestBoot(observed), targeted, unrelated, unrelatedSourceId: unrelatedRow.source_id,
    correction }, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  console.log("DIANDI-022 native before " + JSON.stringify({ initiallyDelivered: 2, heldTargetedItems: 2,
    confirmedDelete: true, confirmedRevoke: true, revokedStillPending: true, independentPending: 1,
    correctedVersion: 2, staleVersionStatus: 409, crossAccountStatus: 404 }));
}

async function verifyRestart(mysqlDb, pgDb) {
  const proof = JSON.parse(await readFile(beforePath, "utf8"));
  const boot = newestBoot(await traces());
  assert.notEqual(boot, proof.boot, "Restart the package before verifying native continuation");
  await rm(faultPath, { force: true });
  assert.equal((await applied(mysqlDb, pgDb, proof.unrelated)).source_id, proof.unrelatedSourceId);
  assert.ok(deliveries(await traces(), proof.unrelated).some(event => event.boot === boot && event.disposition === "forwarded"),
    "Unrelated old input must be delivered by the restarted instance");
  for (const entry of proof.targeted) {
    await until("controlled native input to become durably suppressed after restart", async () => {
      const row = await readJournal(mysqlDb, entry.pending);
      return row?.state === "suppressed" && row.memory_operation_id === null;
    });
    await assertControls(pgDb, entry);
  }
  const { correction } = proof;
  assert.deepEqual(await currentProjection(correction.sessionId, correction.slot, 2, correction.value), correction.evidence);
  await assertStale(correction.sessionId, correction.slot, correction.oldValue);
  const observed = await traces();
  for (const entry of proof.targeted) {
    const attempts = deliveries(observed, entry.pending);
    assert.ok(attempts.length > 0 && attempts.every(event => event.boot === proof.boot && event.disposition === "blocked"),
      "No restarted host may attempt to transmit the targeted pending message");
  }
  console.log("DIANDI-022 native after " + JSON.stringify({ fullRelayRestart: true, oldTargetedMessages: 2,
    oldTargetedUpsertAttemptsAfterRestart: 0, unrelatedPendingDelivered: 1, acknowledgedControlsPreserved: 2,
    correctedVersion: 2, staleVersionStatus: 409 }));
}

const mysqlDb = await mysql.createConnection({ host: "127.0.0.1", port: ports.mysql, user: "root",
  database: mysqlConfig.database, connectTimeout: 4000 });
const pgDb = new pg.Client({ host: "127.0.0.1", port: ports.postgres, database: "memory", user: "postgres",
  options: "-c search_path=memory_data,pg_catalog", connectionTimeoutMillis: 4000 });
try {
  await pgDb.connect();
  if (phase === "before") await prepare(mysqlDb, pgDb);
  else await verifyRestart(mysqlDb, pgDb);
} catch (error) {
  await rm(faultPath, { force: true });
  throw error;
} finally {
  await Promise.all([mysqlDb.end(), pgDb.end()]);
}
