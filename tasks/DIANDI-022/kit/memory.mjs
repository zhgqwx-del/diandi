import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { isAbsolute, join } from "node:path";
import { connectDatabase, migrateDatabase } from "../mem-you-service/src/db.ts";
import { migrateRecordDatabase } from "../mem-you-service/apps/record-service/src/db.ts";
import { rebuildRetrievalIndex } from "../mem-you-service/src/retrieval-index.ts";

const directory = process.env.DIANDI022_STATE;
assert.ok(directory && isAbsolute(directory));
const { ports, tenantId, agentId, keys, accounts, native } = JSON.parse(await readFile(join(directory, "config.json"), "utf8"));
const issuer = "https://diandi-local.invalid", audience = "diandi-record-service";
const kid = "diandi-local-signing";
const pg = createRequire(new URL("../mem-you-service/package.json", import.meta.url))("pg");
const address = port => `http://127.0.0.1:${port}`;
const hash = value => createHash("sha256").update(value).digest("hex");
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const save = (name, value, exclusive = false) => writeFile(join(directory, name), value, { mode: 0o600, flag: exclusive ? "wx" : "w" });

async function init() {
  const base = `postgresql://postgres@127.0.0.1:${ports.postgres}/postgres`;
  const admin = new pg.Pool({ connectionString: base, connectionTimeoutMillis: 2000 });
  const pools = [];
  async function role(name, database) {
    const password = randomBytes(24).toString("hex");
    await admin.query(`CREATE ROLE ${name} LOGIN PASSWORD '${password}' NOINHERIT`);
    return `postgresql://${name}:${password}@127.0.0.1:${ports.postgres}/${database}`;
  }
  try {
    const { rows } = await admin.query("SELECT datname FROM pg_database WHERE datname IN ('memory','records')");
    assert.equal(rows.length, 0, "Expected new PostgreSQL without product databases");
    const recordsOwner = await role("records_owner", "records");
    const recordsApi = await role("records_api", "records");
    const recordsWorker = await role("records_outbox", "records");
    const memoryOwner = await role("memory_owner", "memory");
    const memoryApi = await role("memory_api", "memory");
    await admin.query("CREATE DATABASE records OWNER records_owner");
    await admin.query("CREATE DATABASE memory OWNER memory_owner");
    await admin.query(`REVOKE ALL ON DATABASE records, memory FROM PUBLIC;
      GRANT CONNECT ON DATABASE records TO records_api, records_outbox;
      GRANT CONNECT ON DATABASE memory TO memory_api`);
    const records = connectDatabase(recordsOwner, "record_data");
    const memory = connectDatabase(memoryOwner, "memory_data");
    pools.push(records, memory);
    await migrateRecordDatabase(records);
    await migrateDatabase(memory, "memory_data");
    await records.query(`GRANT USAGE ON SCHEMA record_data TO records_api, records_outbox;
      GRANT SELECT ON schema_migrations, accounts, record_streams, record_operations, records, record_receipts TO records_api;
      GRANT INSERT ON record_operations, records, record_receipts, record_outbox TO records_api;
      GRANT SELECT (record_id,tenant_id,owner_id,document,applied_at) ON record_outbox TO records_api;
      GRANT SELECT, INSERT ON record_feedback TO records_api;
      GRANT UPDATE (operation_id,phase,session_id,turn_id,outcome) ON record_feedback TO records_api;
      GRANT UPDATE (last_sequence) ON record_streams TO records_api;
      GRANT UPDATE (document) ON records TO records_api;
      GRANT SELECT ON schema_migrations, record_outbox TO records_outbox;
      GRANT UPDATE (memory_operation_id,applied_at) ON record_outbox TO records_outbox`);
    await memory.query(`GRANT USAGE ON SCHEMA memory_data TO memory_api;
      GRANT SELECT ON ALL TABLES IN SCHEMA memory_data TO memory_api;
      GRANT INSERT, UPDATE ON ALL TABLES IN SCHEMA memory_data TO memory_api;
      REVOKE INSERT, UPDATE ON index_generation, retrieval_projection, retrieval_canonical_input FROM memory_api;
      GRANT USAGE ON ALL SEQUENCES IN SCHEMA memory_data TO memory_api`);

    async function grant(account, token, caller, actions, domains, streams) {
      const digest = hash(token), grantId = digest.slice(0, 16);
      await memory.query(`INSERT INTO grants (token_hash,tenant_id,owner_id,grant_id,agent_id,caller_type,policy_epoch,actions,entities,domains,streams)
        VALUES ($1,$2,$3,$4,$5,$6,1,$7,$8,$9,$10)`, [digest, tenantId, account.owner, grantId, agentId, caller, actions,
        [account.entity], domains, streams]);
      return grantId;
    }
    const service = (account, token, actions) => memory.query(`INSERT INTO lifecycle_service_clients (token_hash,tenant_id,owner_id,agent_id,actions)
      VALUES ($1,$2,$3,$4,$5)`, [hash(token), tenantId, account.owner, agentId, actions]);
    const productDomains = ["hydration", "health.weight"];
    for (const account of Object.values(accounts)) {
      await records.query(`INSERT INTO accounts (identity_issuer,identity_subject,tenant_id,owner_id,self_subject_id)
        VALUES ($1,$2,$3,$4,$5)`, [issuer, account.subject, tenantId, account.owner, account.entity]);
      await records.query("INSERT INTO record_streams (tenant_id,owner_id,stream_id,last_sequence) VALUES ($1,$2,$3,0)",
        [tenantId, account.owner, account.stream]);
      await memory.query(`INSERT INTO external_streams (tenant_id,owner_id,stream_id,system_id,applied_through_seq,highest_received_seq)
        VALUES ($1,$2,$3,'diandi-record-service',0,0)`, [tenantId, account.owner, account.stream]);
      await grant(account, account.importer, "trusted_importer", ["source.write", "operation.read"], productDomains, [account.stream]);
      await grant(account, account.reader, "trusted_adapter", ["operation.read", "evidence.read", "context.read", "consumer.manage"], productDomains, [account.stream]);
      await grant(account, account.erase, "trusted_adapter", ["memory.erase", "operation.read", "evidence.read", "service.discover"], productDomains, [account.stream]);
      await service(account, account.access, ["access.manage"]);
      await service(account, account.cleanup, ["changes.read", "consumer.ack"]);
    }
    for (const [token, actions] of [[native.token, ["source.write", "memory.write", "memory.revise"]], [native.reader, ["evidence.read"]]]) {
      const id = await grant(accounts.a, token, "trusted_adapter", actions, ["conversation.input"], []);
      await memory.query(`INSERT INTO native_chat_registrations (tenant_id,owner_id,grant_id,source_system_id,entity_id)
        VALUES ($1,$2,$3,$4,$5)`, [tenantId, accounts.a.owner, id, native.system, accounts.a.entity]);
    }
    await service(accounts.a, native.control, ["native_chat.control"]);

    const control = join(directory, "control-journal"), nativeJournal = join(directory, "native-journal");
    await mkdir(control, { mode: 0o700 });
    await mkdir(nativeJournal, { mode: 0o700 });
    const index = await rebuildRetrievalIndex(memory, control);
    assert.equal(index.projectedRows, 0, "Fresh deployment should have no prior retrieval data");
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    await save("issuer.pem", privateKey.export({ type: "pkcs8", format: "pem" }), true);
    const recordAuth = { issuer, audience, keys: [{ ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" }] };
    const env = {
      memory: { MEMORY_DATABASE_URL: memoryApi, MEMORY_DB_SCHEMA: "memory_data", MEMORY_PORT: String(ports.memory),
        MEMORY_CONTROL_LEDGER_DIR: control, MEMORY_NATIVE_RECOVERY_LEDGER_DIR: nativeJournal, MEMORY_ENABLE_NATIVE_CHAT: "1",
        MEMORY_ENABLE_NATIVE_CHAT_DERIVATION: "1", MEMORY_ENABLE_RETRIEVAL_INDEX: "1", MEMORY_ORDERED_IMPORT_WORKER: "process" },
      record: { RECORD_DATABASE_URL: recordsApi, RECORD_PORT: String(ports.record), RECORD_AUTH_CONFIG: JSON.stringify(recordAuth),
        RECORD_FEEDBACK_CONFIG: JSON.stringify({ origin: address(ports.router), tenantId, apiKey: keys.service, id: agentId,
          version: 1, historySigningKey: keys.history }) },
      outbox: { RECORD_DATABASE_URL: recordsWorker, RECORD_MEMORY_URL: address(ports.memory), RECORD_IMPORTERS: JSON.stringify(Object.values(accounts)
        .map(account => ({ tenant_id: tenantId, owner_id: account.owner, stream_id: account.stream, token: account.importer }))) },
    };
    await save("memory-runtime.json", JSON.stringify(env), true);
    const memoryVersions = (await memory.query("SELECT version FROM schema_migrations ORDER BY version")).rows.map(row => row.version);
    const recordsVersions = (await records.query("SELECT version FROM schema_migrations UNION ALL SELECT version FROM record_feedback_migrations ORDER BY version")).rows.map(row => row.version);
    assert.deepEqual(memoryVersions, Array.from({ length: 11 }, (_, index) => index + 1));
    assert.deepEqual(recordsVersions, [1, 2, 3, 4]);
    console.log("Memory and RecordService migrations " + JSON.stringify({ memory: memoryVersions, records: recordsVersions,
      retrievalGeneration: index.generationId, initialProjectionRows: index.projectedRows, distinctLogicalDatabases: true }));
  } finally {
    try { await Promise.all(pools.map(pool => pool.end())); }
    finally { await admin.end(); }
  }
}

async function mint() {
  const key = await readFile(join(directory, "issuer.pem"));
  for (const [name, account] of Object.entries(accounts)) {
    const now = Math.floor(Date.now() / 1000);
    const body = `${encode({ alg: "RS256", kid })}.${encode({ iss: issuer, aud: audience, sub: account.subject, exp: now + 12 * 60 * 60 })}`;
    const jwt = `${body}.${sign("RSA-SHA256", Buffer.from(body), key).toString("base64url")}`;
    await save(`product-${name}.jwt`, jwt);
    await save(`chat-${name}.json`, JSON.stringify({ BASE_URL: address(ports.router), SERVICE_API_KEY: keys.service, USER_ID: account.owner,
      AGENT_ID: agentId, AGENT_VERSION: "1", MODEL_CALL_ACK: "allow-model-calls-v1", REQUEST_TIMEOUT_MS: "5000", OPERATION_TIMEOUT_MS: "20000" }));
    await save(`record-${name}.json`, JSON.stringify({ BASE_URL: address(ports.record), USER_TOKEN: jwt }));
  }
}

if (process.argv[2] === "init") await init();
else if (process.argv[2] === "mint") await mint();
else throw new Error("Use memory.mjs init or mint");
