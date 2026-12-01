# DIANDI-002 跨仓实施计划

首个实施切片是一条定向命令驱动的三服务集成测试，覆盖 [AC01–AC03](task.md#验收判据)。需求方已确认范围。按两仓 `stdd-delivery` 先补验收测试，再实现编排。

## 开发基线

2026-11-30 从 Mono 根执行 `python3 -B scripts/mono.py baselines agent-service mem-you-service`，成功读取两仓 GitHub 默认分支。下表记录实际合入目标、分析版本和对应工作树 HEAD。新工作树分支均为 `codex/diandi-002`。`repos/` 仍是固定检出，`projects.json` 记录创建工作树所用的精确 SHA。

| 项目 | 远端合入目标 | 开发基线 SHA | 工作树与仓内变更 |
| --- | --- | --- | --- |
| agent-service | `origin` 的 `refs/heads/main` | `771c0b8f1ad329e6b98e504bf87f478ec33b6b9e` | [工作树](../../work/DIANDI-002/agent-service) · [005-real-record-integration](../../work/DIANDI-002/agent-service/changes/005-real-record-integration/change.md) |
| mem-you-service | `origin` 的 `refs/heads/main` | `ff0c0b1a9ac4636f33ed78f6ed7a59032098f835` | [工作树](../../work/DIANDI-002/mem-you-service) · [003-record-feedback-integration](../../work/DIANDI-002/mem-you-service/changes/003-record-feedback-integration/change.md) |

Memory 基线包含 DIANDI-001 合入的 `be6acd0` 及后续主干提交。已按目标 SHA 阅读两仓 AGENTS、STDD v1.5.0 工程及 Git 约定、开工与交付规则。准备 PR 时按各仓规则刷新目标，复跑受同步影响的检查。Agent 该主干 SHA 的完整 CI 历史失败由 AGENT-CI-001 跟踪。 [上期结案](../DIANDI-001/delivery.md#按-ci-例外正式收尾) · [本轮基线核对](delivery.md)

## 真实入口与影响范围

| 组件 | 当前入口及本切片接法 |
| --- | --- |
| 可信产品编排 | **落在 `mem-you-service/apps/record-service` 的产品侧应用层**。供本期测试及后续可信入口复用。经真实 RecordService HTTP 保存和回读，再由受信 Agent HTTP 客户端按需派发。反馈意图和派发绑定由产品侧持久记录，兼容 RecordService 的严格请求 schema。 [产品 HTTP](../../work/DIANDI-002/mem-you-service/apps/record-service/src/main.ts) · [业务请求 schema](../../work/DIANDI-002/mem-you-service/apps/record-service/src/protocol.ts) |
| 正式记录与 Outbox | `POST /v1/record-operations` 使用 `Idempotency-Key`。`GET /v1/record-operations?client_operation_id=…` 或 `GET /v1/record-operations/{operation_id}` 查回执，`GET /v1/records/{record_id}` 查条目。沿用 `record:start` 与 `record:outbox`。 [保存事务](../../work/DIANDI-002/mem-you-service/apps/record-service/src/records.ts) · [Outbox worker](../../work/DIANDI-002/mem-you-service/apps/record-service/src/worker.ts) |
| Agent 执行 | 沿用真实 router/runner，为每笔反馈使用一个隔离的空 session。通过公开 sessions/turns/items 接口提交与回读，参考现有幂等头、`diandiFeedbackKey` 和只读对账。仅保存时跳过 Agent session 与 turn。普通 turn 即使设置 `stream=false` 仍可能调用模型。从 Agent 侧复用现有 MySQL/Redis 纵向夹具，提供独立定向命令。 [HTTP 适配参考](../../work/DIANDI-002/agent-service/examples/record-assistant/fixtures/feedback-http.ts) · [OpenAPI](../../work/DIANDI-002/agent-service/packages/protocol/openapi.json) · [纵向测试入口](../../work/DIANDI-002/agent-service/apps/agent-runner/test/record-assistant-reference.mysql.test.ts) |
| Memory 导入 | 实际 worker 使用 importer grant 调用 `POST /v1/sources:upsert`，有 Memory operation ID 后轮询 `GET /v1/operations/{id}`。恢复真实 HTTP 时先用 `startMemoryServer` 的 `workerIntervalMs: 0` 暂缓应用，观察后以原库和入口启用应用。用隔离 reader grant 和 `evidence:batchGet` 核对正式来源修订。 [Memory HTTP](../../work/DIANDI-002/mem-you-service/src/http.ts) · [服务启动](../../work/DIANDI-002/mem-you-service/src/main.ts) · [产品契约测试](../../work/DIANDI-002/mem-you-service/apps/record-service/test/contract.test.ts) |

## 同一笔提交的关联与恢复

| 边界 | 关联键及验收证据 |
| --- | --- |
| 产品操作 → 正式回执 | 以已验证的 tenant/owner 和 `client_operation_id` 定位提交，可信编排固定保存字段及反馈意图。回执提供 `operation_id`、`action_id`、`record_id`、`record_version`。首次 Agent POST 前通过独立 RecordService HTTP GET 核对回执及条目。保存响应未知时先按原键查询，重试沿用原键和负载。 |
| 正式回执 → Agent turn | 产品侧以可信作用域及 `operation_id` 认领一次反馈执行，持久化反馈键和 `session_id` 后再派发。Agent POST 使用同一反馈键作 `Idempotency-Key` 及 `metadata.diandiFeedbackKey`。落盘 `turn_id` 和最终 `item_id` 或失败状态。精确重试回读同一绑定。首次 POST 响应未知时按原 session 和唯一匹配标记只读对账。session 创建或 turn 结果有歧义时保持待核。 |
| 正式回执 → Outbox → Memory | 以回执的 `record_id` 查 Outbox，核对 `external_record_ref` 的系统、ID 和版本。`stream_id`、`stream_sequence`、`event_id`、`payload_hash`、来源组和源 ID 固定。以 `event_id` 做投递幂等键，接收回执未知时可重投原文档。收到 `accepted` 记录独立的 `memory_operation_id`，此时 `applied_at` 为空。确认该 operation 为 `applied` 后落时间，并核对来源仅应用一次。 |

AC02 成功与 AC03 共用一组关联键。报告保存必要的合成 ID、摘要、时序、状态、计数与两仓受测版本。凭据留在测试环境。

## 首个实施切片

1. **接上真实测试环境。** 从相邻工作树以单个定向命令启动 RecordService、Outbox、Memory HTTP、Agent router/runner。复用本地签名发行器、PostgreSQL 17 的独立产品库与 Memory 库及各自角色、独占 MySQL 8 和 Redis 测试命名空间。使用回环端口、临时状态目录及 FakeVendor，通过就绪信号和有界轮询控制阶段。
2. **先写验收。** 固定 `kind=confirmed_drink`、`amount="300"`、`unit=ml`、`occurred_at=2026-11-24T14:30:00-08:00`、`timezone=America/Los_Angeles`。AC01 验证回读和零模型。AC02 观察提交后派发、精确重试和持久结果，另以独立操作注入不可重试的 FakeVendor 错误。AC03 在 AC02 成功分支保存前停止 Memory，观察 Outbox 投递受阻。保存、回读及反馈完成后，恢复同一个 Memory 库和入口，先停应用，再分别取 `accepted` 和 `applied` 证据。
3. **补最少的编排与接线。** 核对新增用例从基线失败的原因，实现产品侧意图分流、持久关联及两侧 HTTP 接线。验证成功 turn 自然结束及持久最终 item。业务事件由真实保存路径生成并由原 Outbox worker 投递。
4. **复跑并登记。** 单命令连续运行两次，记录两仓 SHA、各 AC、退出状态和清理结果。Agent 复跑 `pnpm run test:record-assistant-reference-mysql` 与 `pnpm typecheck`。Memory 复跑 `pnpm run typecheck`、`pnpm run test:record:unit`、`pnpm run test:record:contract` 及适用的 Memory HTTP 合同。联合证据通过 `mono-verify` 登记，交付门禁沿用两仓规则。

兼容顺序沿用现有三个服务的 HTTP 合同，先保证各服务可用，再接产品编排。先执行 RecordService 兼容迁移 `002_feedback.sql`，再启用产品编排。迁移使用独立版本标记，现有保存 API 和 Outbox 运行时仍验证原 `001` 版本。反馈故障时保留原绑定和正式记录，Memory 恢复继续使用原流、事件和 operation。清理限于本次运行资源。Chat H5「点滴记录」在集成测试通过后接入，D2 历史记忆召回另开需求。

## 确认记录

2026-11-30 需求方在本会话回复「好的，同意」，确认 RecordService 产品侧的内部编排与持久反馈绑定，以及本切片先交付本地单命令集成测试。跨仓 CI 接线随后推进。

## 复跑

相邻两仓工作树分别执行 `pnpm install --frozen-lockfile`。使用 Node.js 24、pnpm 12.5.1，准备专用回环 MySQL 8、Redis 及 PostgreSQL 17。为测试进程设置 `MYSQL_TEST_URL`、`REDIS_TEST_URL` 和 `RECORD_TEST_DATABASE_URL`。MySQL URL 使用有隔离测试库建库权限的测试账号，路径含 `test`。Redis URL 含明确库号。PostgreSQL URL 指向可丢弃实例的 `/postgres` 管理连接。运行时由夹具创建并回收本次库、账号及 Redis 命名空间。

在 Mono 根目录运行。

```sh
python3 -B scripts/mono.py run DIANDI-002 --ac AC01 --ac AC02 --ac AC03 \
  --ac AC04 --ac AC05 --ac AC06 --cwd work/DIANDI-002/agent-service -- pnpm run test:diandi-002
```

`pnpm run test:diandi-002` 从 Agent 工作树也可直接执行。凭据通过测试环境注入。测试报告关联同一业务 operation、Agent turn 和 Outbox event，Mono 回执绑定两仓 HEAD 和受测内容摘要。

## 实现接点

[产品编排](../../work/DIANDI-002/mem-you-service/apps/record-service/src/feedback.ts)通过现有 HTTP 接口读取正式数据。 [Agent HTTP 适配](../../work/DIANDI-002/mem-you-service/apps/record-service/src/feedback-agent.ts)依靠隔离 session 和持久认领避免并发重投。 `read` 可对账已派发 turn，状态歧义时保留待核。session 创建响应未知时保留认领和原保存回执，避免另建 session 后重复执行。

已有部署先用迁移角色执行 `pnpm run record:db:migrate`。可信编排的数据库角色需要读取 `accounts` 和用于回执绑定核对的 `record_operations`，以及对 `record_feedback` 的 SELECT、INSERT 和限定 UPDATE 权限。原保存与 worker 的迁移识别及 HTTP 协议继续沿用已发布接口。

## Chat H5 首版

首切片通过后，需求方确认继续 H5。沿用原两仓工作树和已验的 RecordService 编排，由可选的产品路由提供按原操作键提交和只读恢复。Chat H5 的本机代理通过独立私有配置持有合成账号令牌，只向固定回环 RecordService 发请求。浏览器沿用现有同源令牌，收到正式回执后才显示「已保存」，详情中单独展示反馈。标签页存储提供按原键刷新恢复和人工精确重试。跨仓 CI 与历史召回分别跟踪。

通过实际 H5 代理、真实 RecordService、Agent 与 Memory 测试 AC04–AC06。用页面脚本回归核对初始选择、刷新、明确重试和结果显示。 [H5 现有入口](../../work/DIANDI-002/agent-service/scripts/ops/chat-h5.mjs)
