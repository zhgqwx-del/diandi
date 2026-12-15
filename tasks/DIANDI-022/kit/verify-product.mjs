import { createHash, randomUUID } from "node:crypto";
import { lstat, readFile, realpath, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { isAbsolute, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";

const reply = "点滴本机验收反馈。";
const timezone = "America/Los_Angeles";
const historyTime = "2026-11-24T14:30:00-08:00";
const currentTime = "2026-11-26T18:00:00-08:00";
const recordOperations = "/v1/record-operations";
const state = process.env.DIANDI022_STATE;
const mode = process.argv.slice(2);
let phase = "configuration";

class VerificationError extends Error {}

function requireCheck(condition, message) {
  if (!condition) throw new VerificationError(message);
}

const equal = (left, right, message) => requireCheck(isDeepStrictEqual(left, right), message);

function loopback(port) {
  requireCheck(Number.isInteger(port) && port > 0 && port < 65_536, "Invalid loopback port in the private configuration");
  return `http://127.0.0.1:${port}`;
}

async function request(origin, path, { body, headers = {}, status = 200 } = {}) {
  const response = await fetch(origin + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { ...headers, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(15_000),
  });
  const text = await response.text();
  const payload = JSON.parse(text);
  const error = payload.error?.code ?? payload.error;
  const code = typeof error === "string" && /^[A-Za-z_]{1,64}$/.test(error) ? ` (${error})` : "";
  requireCheck(response.status === status, `${path.split("/").slice(0, 3).join("/")} returned ${response.status}${code}, expected ${status}`);
  return { payload, text };
}

async function until(read, label, timeout = 20_000) {
  const deadline = performance.now() + timeout;
  do {
    const value = await read();
    if (value !== undefined) return value;
    await delay(70);
  } while (performance.now() < deadline);
  throw new VerificationError(`${label} did not reach its expected state before the deadline`);
}

async function writeProof(name, value) {
  await writeFile(join(state, name), JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
}

async function readPrivate(name) {
  const path = join(state, name);
  const info = await lstat(path);
  requireCheck(info.isFile() && info.nlink === 1 && info.uid === process.getuid() && (info.mode & 0o077) === 0,
    "Expected an owned private instance file");
  return readFile(path, "utf8");
}

async function vendorRows() {
  try {
    const text = await readFile(join(state, "vendor-audit.jsonl"), "utf8");
    return text.trimEnd().split("\n").filter(Boolean).map(line => JSON.parse(line));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

function drink(amount, occurred_at, history_query) {
  return { amount, occurred_at, timezone, requested: history_query !== undefined,
    ...(history_query === undefined ? {} : { history_query }) };
}

async function verify() {
  requireCheck(state && isAbsolute(state), "Set DIANDI022_STATE to the absolute instance directory");
  requireCheck(mode.length === 0 || isDeepStrictEqual(mode, ["--after-restart"]), "Usage: verify-product.mjs [--after-restart]");
  const directory = await lstat(state);
  requireCheck(directory.isDirectory() && directory.uid === process.getuid() && (directory.mode & 0o077) === 0
    && await realpath(state) === state, "Expected an owned private instance directory");
  const config = JSON.parse(await readPrivate("config.json"));
  const { ports, accounts, tenantId, keys } = config;
  const recordOrigin = loopback(ports.record), memoryOrigin = loopback(ports.memory);
  const bearer = Object.fromEntries(await Promise.all(["a", "b"].map(async account => [account, {
    authorization: `Bearer ${(await readPrivate(`product-${account}.jwt`)).trim()}`,
  }])));
  const privateValues = [keys.service, ...Object.values(bearer).map(value => value.authorization.slice(7))];
  function privateContent(text) {
    requireCheck(privateValues.every(value => typeof value === "string" && value.length >= 7 && !text.includes(value)),
      "A service credential reached the browser response");
  }

  async function h5Client(port) {
    const origin = loopback(port);
    const app = await fetch(origin + "/", { redirect: "error", signal: AbortSignal.timeout(5_000) });
    requireCheck(app.ok && /text\/html/i.test(app.headers.get("content-type") ?? ""), "H5 did not serve its actual HTML entry");
    privateContent(await app.text());
    const { payload, text } = await request(origin, "/api/config");
    privateContent(text);
    requireCheck(/^[0-9a-f]{64}$/.test(payload.csrfToken), "H5 returned no CSRF token");
    requireCheck(/^[0-9a-f]{64}$/.test(payload.recordScope), "H5 did not load the private record configuration");
    const call = async (key, body, status) => {
      const result = await request(origin, `/api/diandi/drinks/${key}`, { body, status,
        headers: { "x-chat-token": payload.csrfToken } });
      privateContent(result.text);
      return result.payload;
    };
    return { call, recordScope: payload.recordScope };
  }

  const [a, b] = await Promise.all([h5Client(ports.h5), h5Client(ports.h5Other)]);
  const h5 = { a, b };
  requireCheck(a.recordScope !== b.recordScope, "H5 sessions failed to establish distinct account scopes");

  async function records(account, path, { body, status, key } = {}) {
    return (await request(recordOrigin, path, { body, status, headers: {
      ...bearer[account], ...(key === undefined ? {} : { "idempotency-key": key }),
    } })).payload;
  }

  async function memory(account, credential, path, { body, status, key } = {}) {
    const selected = accounts[account];
    return (await request(memoryOrigin, path, { body, status, headers: { authorization: `Bearer ${selected[credential]}`,
      "x-diandi-expected-tenant": tenantId, "x-diandi-expected-owner": selected.owner,
      ...(key === undefined ? {} : { "idempotency-key": key }),
    } })).payload;
  }

  async function evidence(account, id, version, credential = "erase", status = 200) {
    const result = await memory(account, credential, "/v1/evidence:batchGet", { status,
      body: { refs: [{ kind: "source", id, version }], projection: "structured" } });
    if (status !== 200) return result;
    requireCheck(result.results?.length === 1, "Exact evidence response did not contain one result");
    return result.results[0];
  }

  function expectProtected(result, status) {
    equal(result.status, status, "The old or foreign body was not blocked at the exact evidence endpoint");
    equal(result.content, undefined, "An unavailable evidence result returned content");
  }

  const receiptIdentity = receipt => ({ operation_id: receipt.operation_id,
    record_id: receipt.record_id, record_version: receipt.record_version });

  async function assertControlAcknowledged(account, id) {
    return until(async () => {
      const operation = await memory(account, "erase", `/v1/operations/${id}`);
      const cleanup = operation.consumer_cleanup;
      if (cleanup?.status !== "completed") return;
      requireCheck(cleanup.required_consumers > 0, "The invalidation did not affect a real registered consumer");
      equal(cleanup.acknowledged_consumers, cleanup.required_consumers, "A registered host consumer has not acknowledged durable cleanup");
      return cleanup.acknowledged_consumers;
    }, "Host cleanup acknowledgement");
  }

  async function assertPersisted(checkpoint) {
    const foreignReceipt = await b.call(checkpoint.a.seedKey, undefined, 404);
    requireCheck(!JSON.stringify(foreignReceipt).includes(checkpoint.a.seedReceipt.record_id), "A foreign account response returned the owner's record ID");
    for (const account of ["a", "b"]) {
      const saved = checkpoint[account];
      const recorded = await h5[account].call(saved.seedKey);
      equal(receiptIdentity(recorded.receipt), saved.seedReceipt, "The authoritative save receipt changed after invalidation or restart");
      equal(recorded.feedback.status, "skipped", "A save-only request began returning feedback");
      const feedback = await until(async () => {
        const result = await h5[account].call(saved.feedbackKey);
        if (result.feedback.status === "pending") return;
        return result;
      }, "H5 feedback protection");
      equal(receiptIdentity(feedback.receipt), saved.feedbackReceipt, "The protected feedback receipt changed");
      equal(feedback.feedback.status, "failed", "A protected old response was still exposed after invalidation");
      equal(feedback.feedback.text, undefined, "The protected feedback read included old text");
    }
    expectProtected(await evidence("a", checkpoint.a.source, 1), "NOT_FOUND_OR_NOT_VISIBLE");
    const revoked = await evidence("b", checkpoint.b.source, 1, "reader", 403);
    equal(revoked.error?.code, "GRANT_REVOKED", "The revoked reader still reached the evidence endpoint");
    expectProtected(await evidence("a", checkpoint.weight.source, 1), "STALE_REFERENCE");
    const current = await evidence("a", checkpoint.weight.source, 2);
    equal(current.status, "ok", "The unrelated current weight version became unavailable");
    equal(current.content?.structured?.data?.value, "64.5", "The current weight differs after invalidation or restart");
    return { erase: await assertControlAcknowledged("a", checkpoint.erase), revoke: await assertControlAcknowledged("b", checkpoint.revoke) };
  }

  if (mode.length) {
    phase = "restore protected product reads";
    const checkpoint = JSON.parse(await readFile(join(state, "product-resume.json"), "utf8"));
    const before = (await vendorRows()).length;
    const controlAcknowledgements = await assertPersisted(checkpoint);
    const product = JSON.parse(await readFile(join(state, "product-proof.json"), "utf8"));
    const addedCalls = (await vendorRows()).length - before;
    equal(addedCalls, 0, "A read-only H5 restore check called the model again");
    const afterRestart = { receiptsStable: true, oldBodiesDelivered: 0, readOnlyVendorCalls: addedCalls,
      currentWeightVersion: 2, controlAcknowledgements };
    await writeProof("product-proof.json", { ...product, afterRestart });
    console.log("DIANDI-022 restored product " + JSON.stringify(afterRestart));
    return;
  }

  const requireMemory = createRequire(new URL("../mem-you-service/package.json", import.meta.url));
  const { Pool } = requireMemory("pg");
  requireCheck(Number.isInteger(ports.postgres) && ports.postgres > 0 && ports.postgres < 65_536, "Invalid PostgreSQL port");
  const audit = new Pool({ connectionString: `postgresql://postgres@127.0.0.1:${ports.postgres}/records`,
    options: "-c search_path=record_data,pg_catalog", max: 1, connectionTimeoutMillis: 3_000, query_timeout: 5_000 });
  try {
    async function applied(account, receipt) {
      const result = await until(async () => {
        const { rows } = await audit.query(`SELECT document->>'source_id' AS source, applied_at, memory_operation_id
          FROM record_outbox WHERE tenant_id=$1 AND owner_id=$2 AND record_id=$3
          AND document#>>'{external_record_ref,external_version}'=$4`,
        [tenantId, accounts[account].owner, receipt.record_id, String(receipt.record_version)]);
        requireCheck(rows.length <= 1, "One record version created duplicate outbox events");
        return rows[0]?.applied_at && rows[0]?.memory_operation_id ? rows[0] : undefined;
      }, "Memory outbox application");
      return result.source;
    }

    phase = "H5 save and account isolation";
    const vendorBefore = (await vendorRows()).length;
    const aKey = randomUUID(), bKey = randomUUID();
    const aSeed = await a.call(aKey, drink("731", historyTime));
    const bSeed = await b.call(bKey, drink("843", historyTime));
    for (const saved of [aSeed, bSeed]) {
      equal(saved.receipt.status, "committed", "H5 save did not return a committed receipt");
      equal(saved.feedback.status, "skipped", "A save-only request ran an interactive turn");
    }
    const idempotent = await a.call(aKey, drink("731", historyTime));
    equal(idempotent.receipt, aSeed.receipt, "A repeated save request changed its original receipt");
    await b.call(aKey, undefined, 404);
    const aSource = await applied("a", aSeed.receipt), bSource = await applied("b", bSeed.receipt);
    requireCheck(aSource !== bSource, "Two owners unexpectedly shared the same source identity");
    equal((await vendorRows()).length, vendorBefore, "A save-only path dispatched a model request");

    async function recall(account, amount, historicalAmount, source) {
      const key = randomUUID();
      const initial = await h5[account].call(key, drink(amount, currentTime, `找一下之前 0.${historicalAmount} 升的饮水记录`));
      equal(initial.receipt.status, "committed", "H5 authorized feedback did not preserve the save receipt");
      const finished = await until(async () => {
        const result = await h5[account].call(key);
        requireCheck(["completed", "pending"].includes(result.feedback.status), "H5 authorized history feedback failed");
        return result.feedback.status === "completed" ? result : undefined;
      }, "H5 authorized history");
      equal(finished.receipt, initial.receipt, "The H5 feedback operation changed its original receipt");
      equal(finished.feedback.text, reply, "The H5 response did not come from the local FakeVendor");
      const captures = await vendorRows();
      equal(captures.at(-1)?.sourceRefs, [{ id: source, version: 1 }], "FakeVendor received the wrong history source or scope");
      return { feedbackKey: key, feedbackReceipt: receiptIdentity(finished.receipt) };
    }

    phase = "H5 authorized history";
    const aFeedback = await recall("a", "221", "731", aSource);
    const bFeedback = await recall("b", "222", "843", bSource);

    phase = "RecordService correction and version-pinned review";
    const weight = await records("a", recordOperations, { status: 201, key: randomUUID(), body: {
      kind: "confirmed_weight", value: "65", unit: "kg", occurred_at: historyTime, timezone,
    } });
    equal(weight.record_version, 1, "The original weight did not establish version one");
    const weightSource = await applied("a", weight);
    const original = await evidence("a", weightSource, 1);
    equal(original.content?.structured?.data?.value, "65", "Initial weight evidence is missing");
    const corrected = await records("a", recordOperations, { status: 201, key: randomUUID(), body: {
      kind: "corrected_weight", record_id: weight.record_id, expected_record_version: 1, value: "64.5", unit: "kg",
    } });
    equal(corrected.record_id, weight.record_id, "A correction created a new record identity");
    equal(corrected.record_version, 2, "The correction did not advance to version two");
    equal(await applied("a", corrected), weightSource, "A correction created a new source identity");
    expectProtected(await evidence("a", weightSource, 1), "STALE_REFERENCE");
    expectProtected(await evidence("b", weightSource, 2), "NOT_FOUND_OR_NOT_VISIBLE");
    await records("b", `/v1/records/${weight.record_id}`, { status: 404 });
    const review = `/v1/weight-feedback/${randomUUID()}`;
    await records("a", review, { body: { record_id: weight.record_id, record_version: 2 } });
    const reviewed = await until(async () => {
      const result = await records("a", review);
      requireCheck(["completed", "pending"].includes(result.feedback.status), "Weight review failed");
      return result.feedback.status === "completed" ? result : undefined;
    }, "Current weight review");
    equal(reviewed.receipt, corrected, "Weight review substituted a different receipt");
    equal(reviewed.record.value, "64.5", "Weight review returned an incorrect version");
    equal(reviewed.feedback.text, reply, "Weight review did not use the local FakeVendor");
    const captures = await vendorRows();
    equal(captures.length - vendorBefore, 3, "Unexpected number of FakeVendor dispatches");
    equal(captures.at(-1)?.sourceRefs, [{ id: weightSource, version: 2 }], "The FakeVendor did not receive the exact corrected source version");

    phase = "Memory erase and revoke";
    const erase = await memory("a", "erase", "/v1/forget", { key: randomUUID(), body: {
      mode: "erase", targets: { source_ids: [aSource] }, reason_code: "user_requested",
    } });
    equal(erase.local_enforced, true, "Erase did not confirm a local source gate");
    equal(erase.external_business_data_deleted, false, "A Memory erase claimed deletion of the formal product record");
    const revoke = await memory("b", "access", "/v1/access:apply", { key: randomUUID(), body: {
      grant_id: createHash("sha256").update(accounts.b.reader).digest("hex").slice(0, 16), expected_policy_epoch: 1, status: "revoked",
    } });
    equal(revoke.status, "revoked", "The consent revoke operation did not complete");
    equal(revoke.policy_epoch, 2, "The revoke operation did not advance the consent epoch");
    const checkpoint = {
      a: { seedKey: aKey, seedReceipt: receiptIdentity(aSeed.receipt), source: aSource, ...aFeedback },
      b: { seedKey: bKey, seedReceipt: receiptIdentity(bSeed.receipt), source: bSource, ...bFeedback },
      weight: { source: weightSource }, erase: erase.operation_id, revoke: revoke.operation_id,
    };
    const controlAcknowledgements = await assertPersisted(checkpoint);
    equal((await vendorRows()).length, captures.length, "Invalidated feedback triggered a new FakeVendor request");

    const proof = { h5EntryServed: true, savedOnly: 2, idempotentSave: true, crossAccountH5Status: 404,
      authorizedH5History: 2, exactWeightVersions: [1, 2], fakeVendorCalls: 3, savedOnlyVendorCalls: 0,
      correctedWeightVersion: 2, erasedSourceDenied: true, revokedReaderStatus: 403,
      controlAcknowledgements, protectedFeedbackTextDeliveredAfterControl: 0, receiptsStable: true };
    await writeProof("product-resume.json", checkpoint);
    await writeProof("product-proof.json", proof);
    console.log("DIANDI-022 product " + JSON.stringify(proof));
  } finally { await audit.end(); }
}

try { await verify(); }
catch (error) {
  console.error(`DIANDI-022 product failed during ${phase}: ${error instanceof VerificationError ? error.message : "local fixture operation failed"}`);
  process.exitCode = 1;
}
