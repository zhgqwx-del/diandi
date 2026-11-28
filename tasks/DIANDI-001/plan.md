# DIANDI-001 跨项目实施与验收计划

已确认首个场景为本人饮水，默认仅保存。产品后端未定，首个实施切片用假 RecordService，验收范围固定为 AC01、AC04、AC05、AC09。明确请求和 Agent 判断有价值均可触发反馈，反馈的运行验收在下一切片。 [共享规格](task.md)

## 首批夹具验收

四条用例各自独立初始化。使用一个合成本人和一个已注册正式条目流，预置产品已提交且 Memory 已应用至序号 10。已确认输入固定为当地 2026-11-24 14:30 的白水 300 毫升，时区为 `America/Los_Angeles`，规范化字段为 `value="300"`、`unit=ml`、`beverage_kind=water`。用例独立记录本轮条目、回执和事件的数量增量。

假 RecordService 需要持久化存储，并提供提交、按原身份查业务回执和读回条目，以及供测试观察的 Outbox 入口。测试重启后复用同一数据。Memory 接收夹具独立控制拒连、已接收、已应用和接收后响应丢失。已知 Memory operation 时按原 ID 查状态。响应丢失且 operation 未知时，精确重投原事件以恢复原 operation。以下字段描述夹具合同，真实产品接口后续映射。

| 检查点 | 需观察的数据 |
| --- | --- |
| 业务回执 | `committed`、`operation_id`、`action_id`、`record_id` 和条目版本，可按可信 owner 查回已保存字段。重复查询或精确重试的条目、版本及回执身份一致。 |
| 幂等键 | 可信 `tenant/owner` 范围内的 `client_operation_id`，对应固定 `operation_id`、单一 `action_id` 及规范化请求摘要。发生时间和时区按首次确认值复用。同键异负载保留原结果并报冲突。 |
| Outbox | 同一事务提交回执、条目和一条事件。事件带 `stream_id`、`stream_seq`、`event_id`、负载摘要、`source_group_id` 和 `external_record_ref`，可在发送前后核对。 |
| 记忆状态 | `pending` 表示尚无应用确认。收到 `accepted` 可记录 Memory operation 以便查询，记忆仍待应用。只有该事件的 `applied` 回执或适用的连续屏障能证明其处理完成。 |

| 验收 | 执行顺序 | 通过条件与证据 |
| --- | --- | --- |
| AC01 保存回执 | 提交一次，拿到响应后重启，再按原身份查询回执和条目。 | 正式条目、回执和事件各增加 1。提交和重启后的只读查询一致，已提交字段符合夹具。默认分支返回可显示「已保存」的结果，没有聊天回复或模型派发。 |
| AC04 幂等重试 | 两个相同请求并发，丢弃成功响应。重启后先只读查询原请求，再精确重试。随后同键改量为 350 mL，最后用新键再次提交 300 mL。 | 原键的并发提交、查询和重试只对应 1 条记录、回执和事件。异负载返回冲突，旧内容不变。新键使三项各再增加 1，使用新业务身份和来源组。待核期间只查原身份，无额外动作。 |
| AC09 提交原子性 | 独立运行两个故障点。第一组在事务内三项均已准备写入后、提交前回滚。第二组在提交后、响应和投递前终止，随后重启。 | 第一组的条目、成功回执、事件增量均为 0，下一笔成功提交取得 seq 11。第二组恢复的三项增量均为 1，读回原回执和 seq 11 的原事件，事件身份与摘要可复核。 |
| AC05 Memory 离线与恢复 | 持续拒连直到产品保存响应及只读查询都完成。重启投递方再恢复连接。分别演练接收后延迟应用、接收响应丢失后重投。 | 产品响应和只读查询在恢复连线前完成，原 Outbox 重启可见。重投复用同一 stream/seq/event/hash 和来源组。收到 `accepted` 时仍待应用，查到同一事件 `applied` 后才更新。产品仅提交 1 次，接收夹具对事件只逻辑应用 1 次。 |

首批通过需有四条用例的实际回执、跨重启查询、故障位置、数量差及事件身份对照。记录 Memory 拒连和 `accepted` 时的正式保存回执及记忆状态，并核对恢复后应用的事件。真实产品存储、Memory D1 和 Harness 分别取得各自的运行证据。 [Outbox 崩溃边界](../../repos/mem-you-service/docs/spec-v1/03-agent-sequences-and-recovery.md#33-更正与删除的跨系统边界) · [Memory 接收和应用回执](../../repos/mem-you-service/docs/spec-v1/02-api-contract.md#24-写回执与新鲜度)

## 工作入口与影响面

| 责任方 | 已有入口 | 本次拟补齐及阶段 |
| --- | --- | --- |
| 产品后端 / RecordService | 仓库尚未登记。Harness 的 `ReferenceApp` 给出了业务记录、主题映射及结果保存的最小接口参考，当前样例用进程内 fixture | 按首批验收建立可重启的假 RecordService、稳定 operation 和 Outbox。后续给 D1 复用原断言夹具，给 Harness 复用正式回执。确认真实产品仓后替换夹具并复跑产品侧验收。 |
| `agent-service` | `packages/protocol/openapi.json` 的 sessions、turns、items、events，`examples/record-assistant/reference.ts` 的编排，`apps/agent-runner/src/main.ts` 的 `SessionHost` 装配，`packages/core/src/session/host.ts` 的 turn 准入和用户消息持久化 | D1 使用已绑定、隔离且无历史的测试 session，经现有 HTTP/SDK 跑一次仅消费本次回执的反馈，冻结业务 operation 与原生身份/结果回读边界。D2 设计并验证可信无模型输入接口及动态记忆证据门禁。通用接入落在 runner/Host，产品记录及授权决策留在业务编排。 |
| `mem-you-service` | 现行 V1.2 修订 2 的 01、02、04、06 为合同。已在 `changes/001-first-slice` 记录 Node.js 24、TypeScript、PostgreSQL 17 首段设计及验收。 | 用独立 HTTP 服务验证合成授权、来源写入、操作查询、精确取证及有序恢复。假 RecordService 保留原业务回执，注册导入器复用其原 Outbox 事件。 |

[Agent OpenAPI](../../repos/agent-service/packages/protocol/openapi.json) · [SDK 参考编排](../../repos/agent-service/examples/record-assistant/reference.ts) · [runner 装配](../../repos/agent-service/apps/agent-runner/src/main.ts) · [SessionHost](../../repos/agent-service/packages/core/src/session/host.ts) · [Harness 业务任务与来源设计](../../repos/agent-service/docs/design/10-task-context-and-orchestration.md) · [Memory 首切片验收草案](../../work/DIANDI-001/mem-you-service/changes/001-first-slice/test-plan.md)

## 实施顺序与各阶段出口

1. **首批夹具验收。** 已用可重启的假 RecordService 跑通正式保存、精确重试和同事务 Outbox，以及提交前后崩溃、Memory 离线与恢复。夹具放在 `agent-service` 的记录助手示例下，复跑命令和实际证据见[交付记录](delivery.md)。
2. **按需反馈。** 已用假 RecordService、进程内 Harness 和 FakeVendor 跑通三种决策和失败后的回执恢复。随后经实际 router/runner HTTP/SSE 验证 AC01、AC02、AC07。宿主原生无模型接收留到 D2。 [反馈方案与测试](feedback.md)
3. **接通 Memory D1 的最小来源链。** AC-MEM-001 至 007 已用隔离 PostgreSQL 17.12 跑通，覆盖授权、输入源 CAS 和操作回执、正式条目有序导入、精确关联、取证屏障及同库重启。合成非聊天输入覆盖两种到达顺序。实际原生聊天接入仍等待持久 item 和可信绑定就绪。 [仓内验收记录](../../work/DIANDI-001/mem-you-service/changes/001-first-slice/verification.md) · [仓内技术设计](../../work/DIANDI-001/mem-you-service/changes/001-first-slice/design.md)
4. **后续做真实产品联调与宿主接入。** 替换假 RecordService 后，从真实产品入口重跑保存、反馈和负例。D2 补 Host 的可信非模型接收/执行和真实原生来源绑定。对新接入的自由输入和历史反馈执行现行 prepare/validate 规则，实际验证模型前、相关工具前及交付前的依赖。D3 验证来源生命周期和宿主所有可访问副本的失效及双向回执，再按现行合同评估个人记忆上线。

本工单的 D1 第一段验证有范围边界。现行完整 D1 出口包括 C01–C05、C08–C10、C19、§5.2 对应变体和 source 恢复。AC05/06/08/09 只映射适用断言，尤其 source CAS 证据不能替代 C03 的 memory CAS 并发验收，单条场景也不替代合同规定的次数和覆盖。宿主固定变体按 D1 夹具、D2 集成、D3 生命周期分别记录。

[Memory 阶段出口与责任](../../repos/mem-you-service/docs/spec-v1/04-evaluation-and-acceptance.md#9-交付顺序与责任) · [宿主接入固定变体](../../repos/mem-you-service/docs/spec-v1/04-evaluation-and-acceptance.md#54-agent-service宿主接入的固定变体) · [业务时序与存量运行时边界](../../repos/mem-you-service/docs/spec-v1/03-agent-sequences-and-recovery.md#22-当前-agent-service-的落点与新增工作)

## 验收层次与证据

| 层次 | 判据与原合同映射 | 用什么证明 |
| --- | --- | --- |
| 首批夹具，然后真实产品端 | AC01、AC04、AC05、AC09。参考 A01–A03 与 §5.2 的提交/Outbox 崩溃变体。AC03 的待补另验 | 合成登录与固定时区，观察产品 operation、持久条目、Outbox、Memory 接收夹具状态和恢复查询。真实后端注册后复跑适用用例。 |
| 按需反馈夹具与纵向联调 | AC01、AC02、AC07。参考 A02 与 §5.4 的未知执行/结果恢复变体 | 进程内回归覆盖保留和终态负例。纵向由实际 router/runner 处理 HTTP/SSE，核对保存时序、单次派发、SSE 续接、首次 POST 响应丢失后的只读对账、原回执及 MySQL 持久最终 item。 [反馈测试方案](feedback.md#测试判据) · [丢响应对账](feedback.md#首次-turn-post-丢响应后的对账) |
| Memory D1 HTTP 合同与恢复 | AC05、AC06、AC08、AC09。参考 C01/C02、C04/C05、C08/C09/C10、C19 及 source 恢复 | 在隔离持久库用固定 grant、可信输入来源、有序正式流和两名测试用户验证回执、精确关联、水位、查询屏障及拒绝。`pnpm run test:contract` 覆盖断线、重复、乱序和重启。AC08 另需产品授权证据，AC09 的业务事务证据来自保存夹具。 |
| D2/D3 宿主真实集成 | AC01、AC05、AC07/08 的宿主边界。按 A01–A03、A11/A12 及 §5.4 执行适用项 | 同时观察摘要模型和主模型请求计数、真实持久 item 与原生来源绑定、业务条目及镜像回执。引入历史后检验读取、实际入模、交付和失效。 |

AC03 已通过，假 RecordService 将“喝了水”留在待补操作，重启可读回原文与缺用量状态。首次反馈 turn POST 丢响应后的对账已补到 AC07 的实际 router/runner 验收。AC08 从双用户夹具推进至下节的产品 HTTP 验收。 [待补输入实测](delivery.md#待补输入和双用户夹具) · [丢响应实测](delivery.md#首次-turn-post-丢响应后的对账)

### AC08 产品侧实施

用户确认在 `mem-you-service` 的 DIANDI-001 工作树以 `apps/record-service` 为独立产品入口，沿用 Node.js 24、TypeScript 与 PostgreSQL 17。实际产品 HTTP 双用户授权和实际 Memory grant 验收通过，身份以本地发行器签名凭证为入口。单元和契约测试已接入仓内的 `record-service-ac08` 工作流。最终身份提供方接入与远端合入状态检查按发布阶段核对。 [技术设计](../../work/DIANDI-001/mem-you-service/changes/001-first-slice/record-service-design.md) · [产品侧验收与 CI](../../work/DIANDI-001/mem-you-service/changes/001-first-slice/test-plan.md#ac08-产品侧验收与-ci)

验收数据用合成消息、两个相互隔离的测试主体、固定时区及发生时间。每条 AC 证据保留产品 operation 和条目版本、相关 turn 或 Memory 回执、事件次序及调用计数等必要字段。按实际参与组件记录版本，真实产品后端加入后同时绑定其受测 SHA。使用 Mono 纵向回执和各仓 STDD 证据记录实际退出状态与覆盖范围。

[Agent 现有定向测试与前提](../../repos/agent-service/examples/record-assistant/README.md#验证范围) · [Memory 验收矩阵](../../repos/mem-you-service/docs/spec-v1/04-evaluation-and-acceptance.md#5-服务与接入合同验收矩阵) · [Memory 最小屏障和取证协议](../../repos/mem-you-service/docs/spec-v1/02-api-contract.md)

## 兼容和故障恢复

- 先稳定产品的保存及查询，再让可信应用发起可选反馈和异步镜像。等 Memory 与导入方的身份、schema 和顺序约定均通过合同验证，再对测试授权启用镜像。启用顺序在各仓候选确定后随交付登记。
- 产品提交未知，按原 operation/action 核对权威回执，保留已提交条目。session 创建未知时保留 pending 映射，等可证明的核对结果。已知 turn 或已持久输出按原身份读取，不另派发一次未知调用。产品侧只重存已经核对的结果。
- Memory 遇到断线、缺序或暂时不可用时保留原源计划和已有 Outbox，使用同一身份重送。缺口关闭前仅以连续水位判断可读。停止试验时可停止反馈派发与新镜像消费，保留正式回执、原事件和待处理状态以便恢复。
