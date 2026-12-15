# diandi 系统关系

点滴是记录型 Agent。用户可以随时发来一句简短描述、几条零碎信息或一段具体经过，记录身体状态、月经、症状、体重、心情、饮食、性生活、排便、睡眠、用药、营养补剂、白带、体温、财务或本人及家人的日常。产品按当次需要给反馈、追问，或仅保存。

| 组件 | 职责 | 当前基线与 DIANDI-001 候选 |
| --- | --- | --- |
| 产品后端 / RecordService | 可信用户映射、正式条目、业务回执与 Outbox | 独立产品入口在 `mem-you-service` 的任务工作树中，以本地签名发行器验证。最终产品身份提供方待接入 |
| `agent-service` | 通用 Agent Harness。router 承接 HTTP/SSE，runner 与 `SessionHost` 执行会话、模型和工具，保存执行结果 | 通用运行时与记录助手参考集成已有实现。点滴 MemoryAdapter、宿主证据依赖及清理接入仍待实现 |
| `mem-you-service` | 来源镜像、可追溯记忆、授权召回和取证、来源更正与失效 | 现行合同为 V1.2 修订 2。任务候选已实现来源写入、操作回执、有序导入和最小取证。宿主原生历史与受控记忆消费按 D2、D3 推进 |
| `record_client` | 点滴客户端产品方案与 iOS 交互设计 | 当前基线包含方案文档。首个 SwiftUI 技术试跑计划通过 `mem-you-service` 中的产品 RecordService API 联调饮水和体重 |

[Agent 基线进度](../../repos/agent-service/docs/PROGRESS.md) · [RecordService 与 Memory 候选入口](operations.md#recordservice-和-memory-候选入口) · [DIANDI-001 交接](../../tasks/DIANDI-001/delivery.md) · [仓库清单与基线](projects.md)

客户端方案依赖产品 API 提供的身份、记录、回执和反馈。Agent 和 Memory 由产品后端按授权调用。iOS 实现与真机联调待开展。 [客户端产品方案](../../repos/record_client/docs/product-plan.md) · [iOS 交互方案](../../repos/record_client/docs/ios-interaction.md)

## 已有调用入口

产品可信后端可以通过 Agent OpenAPI/SDK 创建 session、提交 turn、读取 items 和 SSE。请求经 router 到 runner，runner 装配 `SessionHost`。记录助手参考代码展示同一主题下的分析、补充、更正及追问。示例使用进程内 fixture 保存主题关联，仅覆盖示例范围。

[Agent OpenAPI](../../repos/agent-service/packages/protocol/openapi.json) · [router 入口](../../repos/agent-service/apps/agent-router/src/main.ts) · [runner 入口](../../repos/agent-service/apps/agent-runner/src/main.ts) · [SessionHost](../../repos/agent-service/packages/core/src/session/host.ts) · [记录助手参考集成](../../repos/agent-service/examples/record-assistant/README.md)

## 点滴饮水候选

DIANDI-002 的本机 Chat H5「点滴记录」经可信代理调用 RecordService 的饮水反馈路由。RecordService 以正式回执解锁可选 Agent 执行，并持久关联 operation 和 turn。Outbox 独立把正式条目镜像到 Memory。人工及自动验收所用候选见任务记录。 [DIANDI-002 交接](../../tasks/DIANDI-002/delivery.md)

## 记忆接入设计

- **业务链**。产品后端提交正式记录并保留业务回执，Outbox 通过可信导入器向 MemoryService 镜像来源。正式保存和精确统计走产品权威数据，提交无需等待记忆派生。
- **记忆使用链**。记录应用的可信 MemoryAdapter 负责身份和授权映射、原输入镜像、按需 `prepare/skip`、取证及 consumer ACK。设计入口包括 `POST /v1/sources:upsert`、`POST /v1/context:prepare`、`POST /v1/evidence:batchGet` 和 `POST /v1/bundles:validate`。通用 Host 负责受控证据装配和模型、工具、交付前的消费门禁，并依据 `GET /v1/changes` 驱动的流程清理副本后，由 Adapter 确认消费。
- **宿主来源链**。宿主的原生消息身份和来源删除、撤权经注册的 History Adapter 传递。MemoryService 应用失效后，宿主独立确认来源控制。可选 B 切片增加 MemoryService 对授权历史的有界取证。
- **仅保存与无模型执行**。是否反馈由记录应用决定。确定性保存路径的 Host 接入仍待实现。已有的普通 POST turn 会走模型准备，`stream=false` 只影响输出方式。

[记忆服务边界](../../repos/mem-you-service/docs/spec-v1/00-boundaries-and-invariants.md) · [现行 Memory API](../../repos/mem-you-service/docs/spec-v1/02-api-contract.md) · [宿主接入与恢复时序](../../repos/mem-you-service/docs/spec-v1/03-agent-sequences-and-recovery.md) · [宿主验收与交付顺序](../../repos/mem-you-service/docs/spec-v1/04-evaluation-and-acceptance.md)

协作负责人和项目负责人待登记。跨仓需求从 [协作流程](workflow.md) 进入，仓内实现和验收遵循 [各仓规范](stdd-sdd.md)。
