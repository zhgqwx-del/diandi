# DIANDI-002 饮水记录的真实三服务联调

用一条可重复运行的跨仓集成测试，证明真实 RecordService 的保存回执可以驱动按需反馈，并可核对同一次提交对应的 Outbox 事件在真实 Memory HTTP 服务中的应用结果。

负责人待分配。参与项目为 `agent-service` 和 `mem-you-service`。DIANDI-001 已分别验收真实 RecordService 到 Memory、假 RecordService 到真实 Agent router/runner。本次把两段接到同一笔真实提交。 [上期交付](../DIANDI-001/delivery.md) · [上期验收](../DIANDI-001/verification.json)

## 共享契约

- **正式保存**。产品后端验证合成账号并确定本人主体。`mem-you-service/apps/record-service` 在同一事务持久化正式记录、`committed` 回执和 Outbox。产品以回执确认保存，按原身份查询。保存可在 Memory 不可用时完成。
- **按需反馈**。默认仅保存。用户明确请求时，可信产品编排先取得可读回的正式回执，再经真实 Agent router/runner 派发反馈。反馈只使用本次正式记录和回执。精确重试复用已有 turn 与状态或结果。反馈失败时仍可独立读取原正式记录和回执。
- **Memory 应用**。Outbox 以原事件身份和负载异步导入。收到 `accepted` 后仍待应用。确认同一 Memory operation 为 `applied` 后，才以 `applied_at` 标记事件同步完成。

## 验收判据

三条判据共用固定样例「本人喝了 300 mL 水」，夹具提供已确认字段、合成账号、固定发生时间和时区。使用隔离数据库、回环 FakeVendor 和三个真实服务。每笔独立变体使用独立客户端操作键。AC02 成功分支与 AC03 使用同一笔正式提交。

| ID | 初始条件与操作 | 可观察的通过结果 |
| --- | --- | --- |
| AC01 仅保存 | 以合成本人身份提交固定样例，意图为仅保存。用原客户端操作键和服务端 operation ID 查回回执，再按 record ID 查回正式记录。 | 得到同一 `committed` 回执及正式记录，operation、action、record ID 与版本一致，饮水量、单位和时间符合夹具。记录、回执和 Outbox 各新增一条。该操作新建的反馈会话、turn、主模型和摘要模型调用均为零。 |
| AC02 保存并反馈 | 明确请求反馈。见证首次 turn POST 前已取得可独立查回的正式回执。反馈完成后用原键及相同负载精确重试。另用一笔独立操作注入 FakeVendor 失败，再查询和精确重试。 | 成功分支在原回执后完成同一 turn，终态为 `completed/end_turn`，可读回持久最终 item。两种分支的精确重试均复用原回执与反馈状态或结果，记录、回执、Outbox、turn 和模型调用均无新增。失败分支仍可查原 `committed` 回执与同版本记录。 |
| AC03 Memory 离线与恢复 | AC02 成功分支保存时关闭 Memory HTTP，RecordService、Outbox 和 Agent 继续运行。保存和回读后以同一库和入口恢复 Memory HTTP，暂缓应用 worker，观察 `accepted`，再放行并查询原 Memory operation。 | 离线期间已取得并查回原正式记录与回执。Outbox 重投原 event ID、stream ID、sequence 和负载摘要，来源引用与 AC02 的 record ID 和版本一致。`accepted` 时保存同一 Memory operation ID，`applied_at` 为空。该 operation 为 `applied` 后才填 `applied_at`。一笔记录、一份回执、一条业务事件、一次逻辑应用。 |

[结构化规格](task.json) · [实施计划](plan.md) · [验收状态](verification.json)

Chat H5「点滴记录」在首轮集成测试通过后接入，判据见下节。D2 历史记忆召回作为独立需求推进。首切片使用已确认字段和用户的明确反馈选择。需求方已确认 [实施范围](plan.md#确认记录)。

## Chat H5 后续切片

需求方在首切片通过后确认继续。在隔离的 Chat H5 本地体验台启用「点滴记录」，填写本人饮水量，时间取提交动作首次发生时。提交前明确展示保存默认行为和可选反馈。可信代理持有经签发的产品凭据，服务端校验本人主体。页面在当前标签页保存原操作号及待核请求，刷新时只读核对。

| ID | 初始条件与动作 | 可观察的通过结果 |
| --- | --- | --- |
| AC04 H5 仅保存 | 合成账号输入 300 mL，按默认行为提交，再刷新并打开原记录。 | 正式回执出现后显示已保存。刷新只读查回同一笔，Agent 和 FakeVendor 无新增请求，浏览器无产品或模型凭据。 |
| AC05 H5 按需反馈 | 勾选保存后反馈，分别跑一次成功和模型失败，再刷新。 | 成功可恢复原反馈，失败显示反馈失败。两种分支仍可显示已保存，每笔仅一轮反馈执行。 |
| AC06 H5 精确重试 | 客户端丢失首次 POST 响应，刷新后查回，或主动使用原请求重试。 | 刷新只触发 GET。主动重试沿用原请求键、量、时间和意图，复用原记录、回执和适用的反馈执行。 |
