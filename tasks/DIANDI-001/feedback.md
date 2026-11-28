# DIANDI-001 按需反馈方案与测试

本切片沿用假 RecordService、本人饮水记录和原保存回执。在保存后决定是否回复，并用 FakeVendor 验证反馈执行和失败恢复。Mono AC02、AC07 的反馈专项及 AC01 默认仅保存回归均已通过。 [共同规格](task.md) · [反馈运行回执](evidence/run-9aa7f2b74d98.json) · [保存回归回执](evidence/run-1efefe297d28.json)

## 触发规则

先拿到 `committed` 回执，产品即可显示「已保存」。反馈决策由记录应用内的 Agent 编排负责，使用当前输入中已确认的事实。首轮采用可测试的规则，后续可扩展价值判断。

| 优先级 | 本次输入 | 决策 |
| --- | --- | --- |
| 1 | 可信入口标明用户明确请求反馈，例如「简单回我一下」 | 基于本次回执简短回复。即使同时存在值得补充的内容，本次只派发一次。 |
| 2 | 无明确请求，Agent 根据本次已确认的信息能补充一个有用事实 | 提议先支持瓶容量这一例。已确认喝了 300 mL，且本次输入确认所用水瓶容量为 500 mL，可补充「这次喝了这瓶的 60%」。保存条目仍为 300 mL 饮水，瓶容量仅是本次反馈上下文。 |
| 3 | 无请求，且本次没有可确认的补充信息 | 仅保存。无需新建反馈 session、派发 turn 或调用 FakeVendor。 |

夹具直接提供明确请求标志和可选的已确认瓶容量。首轮正例从本次用量和容量计算，容量缺失、不确切或超出可用范围时保持默认分支。通过测试观察 Agent 的分流和当前事实输入。真实短文本识别、主观价值判断和实际回复质量另行验收。

## 实施方式

1. **保存先结算。** 复用 `FakeRecordService.commit`，由可信 owner 和原操作键调用。对反馈侧只读提供 `lookupReceipt`、`readRecord` 及首次确认的反馈上下文。即使反馈没有完成，原操作也独立返回同一保存回执。反馈执行不持有写入记录的工具。
2. **反馈另记身份和结果。** 在记录助手示例新增独立的反馈编排和本地持久状态。按可信 owner、产品 `operationId` 和条目版本登记一次反馈决定及稳定 turn 幂等键。保存触发原因与本次确认数据，重复提交和重载沿用同一决定。首次派发仅由取得该操作执行权的调用方执行。当次决定为仅保存时，状态可读，反馈执行次数为零。
3. **就地执行一轮。** 复用仓内 Provider 方言测试的 `SessionHost`、`PiEngine`、`ProviderService`、`MemorySessionStore` 和 `MemoryEventBus` 装配。测试预备一个空历史且已绑定 owner 的 session，固定 agent/version，关闭工具和 fallback，模型入口只指向回环端口上的 `FakeVendor`。在已知 session 上用 `beginTurn` 保留 turn，把同一 `sessionId/turnId` 记入反馈状态后再 `run()`。如果已知的保留 turn 无法写入绑定，通过现有中断路径结算该保留 turn。反馈输入只含本次正式记录、版本关联和触发所需事实。
4. **按原结果恢复。** 反馈和保存分开读。只有原 turn 达到 `completed/end_turn`，并读到与它匹配的已完成 `agentMessage`，才发布一次反馈。失败或中断独立记为反馈失败。观察中断或结果未知时保留待核，已知 turn 只读核对；身份未能确认时保留待核。最终 item 已写、产品侧发布失败时，重载后读取那个 item 并补发布，复用原回执，模型和记录写入次数保持原值。

反馈编排在 `agent-service` 的记录助手示例内接续。从该仓根用 `node node_modules/vitest/vitest.mjs run packages/providers/test/record-feedback.test.ts` 复跑定向用例。用 Node 内置 SQLite 重开产品夹具及反馈状态。进程内用例使用 `MemorySessionStore` 保留 Harness 会话，用于回读原 turn。HTTP/SSE 纵向用例另行启动实际 router 和 runner。

[已验假 RecordService](../../work/DIANDI-001/agent-service/examples/record-assistant/fixtures/record-fixtures.ts) · [已有本地 Harness 测试装配](../../work/DIANDI-001/agent-service/packages/providers/test/dialect.test.ts) · [FakeVendor 脚本与计数](../../work/DIANDI-001/agent-service/packages/testkit/src/fake-vendor.ts) · [终态与回读参考](../../work/DIANDI-001/agent-service/examples/record-assistant/reference.ts)

## 测试判据

各用例使用同一类合成 owner、固定时间的 300 mL 饮水及独立的临时目录。记录保存回执、条目/回执/Outbox 增量、反馈决定、实际新建或启动的 turn 数量、FakeVendor `ioSnapshot.requests`、实际模型输入及最终 item ID。用屏障观察反馈尚未返回时产品回执已可查。每条已提交的输入都只有一条记录、一个回执和一条 Outbox 事件。

| 场景 | 初始条件与动作 | 通过条件 |
| --- | --- | --- |
| 默认仅保存，AC01 回归 | 无明确请求，也无可用容量；另用容量不确切作为负例。提交后重开存储读回。 | 同一保存回执可查，反馈为未触发。新建反馈 session 数、反馈 turn 数、FakeVendor 请求数和可见回复数均为 0。 |
| 明确要求回复，AC02 | 带明确请求标志，FakeVendor 脚本返回简短确认。另测同次输入也有价值线索。再重放同一产品操作。 | 正式回执先可查；只派发 1 个 turn，请求 FakeVendor 1 次，得到同一 turn 的 `completed/end_turn` 和 1 条最终回复。两种触发同时命中时仍为一次。重放只回读原结果。 |
| Agent 判断有价值，AC02 | 无明确请求。已确认本次 300 mL 和 500 mL 瓶容量。用相同口径检查送入模型的事实，FakeVendor 返回预定补充。 | 由 Agent 分流触发 1 次，请求只含本次保存事实和 60% 的计算依据。发布 1 条可查回的回复，原条目及 Outbox 内容照旧。 |
| 模型失败，AC07 | 在正式保存后用 FakeVendor 返回不可重试的 HTTP 错误。关闭并重开产品夹具和反馈记录，按原身份读取。 | 反馈显示失败，原条目、回执 ID 与版本可查，产品仍为已保存。无可见成功回复，无第二笔业务提交或自动模型重发。 |
| 观察断开与最终结果恢复，AC07 | 先用屏障暂停 FakeVendor，断开调用方等待或订阅，保留原 turn 继续。另测该 turn 已有最终 item、产品侧第一次发布失败。重载后按原身份读取。 | 原回执始终可查。结果未定时显示待核，完成后从原 turn 和 item 恢复一次回复。两个变体都不再启动 turn、重跑模型或重写条目。 |
| 非自然终态，AC07 | 给发布条件一个 `completed/max_steps` 和已有的部分内容。 | 仍能查回原回执，部分内容和该终态不计为已完成反馈。 |
| 保留 turn 的响应或绑定丢失，AC07 | 分别注入已保留的 turn 响应丢失，以及 SQLite 拒绝持久记录 turn 绑定。 | 响应未知时保持待核，重载沿原操作读回。绑定写入失败时中断已知的保留 turn。两种情况下原回执可查，FakeVendor 请求均为 0。 |

## Router/runner 纵向联调

在 `agent-service` 工作树运行 `pnpm run test:record-assistant-reference-mysql`。假 RecordService 的回执和反馈状态仍由 SQLite 持久化。真实 router 代理 HTTP/SSE 至真实 runner，终态和最终 item 在服务退出后用 MySQL 受限账号查回。FakeVendor 只监听本机回环。 [Agent 仓内复跑条件](../../work/DIANDI-001/agent-service/changes/001-first-slice/test-plan.md#routerrunner-http-与-sse-联调)

SSE 断线验证从已经得到 turn ID 的订阅开始，续接使用 `Last-Event-ID`。公开 turn POST 在响应前派发，适配器先认领产品操作，再在收到并解析 202 后保存 turn ID。记忆上下文、真实模型质量及产品授权各自沿后续切片验收。 [SSE 证据](delivery.md#按需反馈-http-与-sse-纵向联调)

## 首次 turn POST 丢响应后的对账

在派发前将反馈操作的稳定键与专用会话一起写入 SQLite。通过 router 提交时，幂等请求头和 turn metadata 使用同一个键。响应丢失后，调用方从原产品操作查询回执，并仅以 GET 对账原会话。唯一候选在同一会话且键匹配时才绑定该 turn，并从原 turn 取回最终 item。

查无、端点暂不可用、键不符、歧义或列表不完整时保留待核，重复查询或开始同一反馈也只做只读核对。缺少匹配标记的旧未知 turn 保留待核。 [纵向实测](delivery.md#首次-turn-post-丢响应后的对账)

反馈定向套件通过 12 项，原四条保存验收回归通过 8 项。FakeVendor 的响应是固定脚本，验收以实际派发、实际送入的字段和已写入测试会话存储的终态为依据。 [验收状态](verification.json)
