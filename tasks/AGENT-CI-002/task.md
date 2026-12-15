# AGENT-CI-002 Agent 本机优先验收与按需 GitHub CI

日常 Agent 改动在本机验证实际候选后走标准 PR 合入，需要 Linux、镜像或部署证据时手动运行完整 GitHub CI。

负责人为点滴需求方。

## 共享契约

完整 CI 仅由 `workflow_dispatch` 启动，保留原作业和覆盖率门禁。PR 快检覆盖草稿与常规 PR。Memory 的 `record-service-ac08` 继续按现有规则执行。

## 验收判据

核对两个工作流的实际触发、检查范围和完整作业图。使用仓内快检验证生成产物、类型、OpenAPI 契约和 CI 证据合同，再观察一次草稿 PR 的实际 GitHub 作业。
