# 跨仓决定

## 2026-11-24 以业务回执确认正式记录

沿用记忆服务现行合同的职责分工。产品后端对正式记录、精确统计及保存回执负责；MemoryService 保存授权来源镜像和带证据的记忆。产品提交后通过 Outbox 镜像来源，保留正式保存与记忆应用各自的状态。这让仅保存、延后补齐和来源更正具有可分别核对的回执。涉及宿主清理时，同时保留来源控制和记忆消费各自的确认记录。

[边界与架构约定](../../repos/mem-you-service/docs/spec-v1/00-boundaries-and-invariants.md) · [业务时序与恢复](../../repos/mem-you-service/docs/spec-v1/03-agent-sequences-and-recovery.md)

## 2026-11-24 以独立检出接入两仓

原仓继续承载各自的日常开发和本机体验环境。Mono 的 `repos/` 保存从原仓本地 Git 对象复制出的独立基线，`origin` 指向相应 GitHub 仓库，后续需求可从这里建立 `work/` 下的任务工作树。这一安排将原仓的工作树登记和私有运行配置留在原处。各项目仍通过其仓内 STDD 跟踪规格、实现和验收。

[基线核验](operations.md) · [STDD 对接](stdd-sdd.md)

## 2026-11-25 产品入口与记忆服务分开授权

DIANDI-001 将产品 RecordService 放在 `mem-you-service` 仓的独立应用目录里。RecordService 负责用户签名验证、账号本人映射、正式条目、回执和 Outbox。Memory 持有来源镜像，用自己的 importer 和 reader grant 单独判断可写与可见范围。共用 PostgreSQL 实例时，两者各用独立逻辑库和运行角色。产品请求在记忆镜像暂不可用时仍能提交，恢复后投递原事件。

产品和记忆的授权分别取证。新的双服务 CI 用本仓 RecordService 生成数据，原 Memory D1 回归仍可使用 Agent 合成夹具。最终身份提供方接入属于后续发布验证。 [决定来源](../../tasks/DIANDI-001/delivery.md#ac08-独立-recordservice) · [启动和测试](operations.md#recordservice-和-memory-候选入口)

## 2026-11-30 产品侧在正式回执后派发按需反馈

可信编排落在独立 RecordService 应用。饮水默认仅保存，用户明确请求反馈时，编排持久维护原业务操作和 Agent 执行的绑定。H5 只读查回原操作，结果未知时由用户主动精确重试。反馈和记忆各自用独立状态，正式记录以 committed 回执确认。 [确认与实施](../../tasks/DIANDI-002/plan.md#确认记录) · [人工与自动验收](../../tasks/DIANDI-002/verification.json)
