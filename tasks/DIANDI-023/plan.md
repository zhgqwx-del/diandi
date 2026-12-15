# DIANDI-023 首版主线整合与复验计划

## 工作树与目标

在 `work/DIANDI-023/` 下分别建立两仓工作树，任务分支均为 `codex/diandi-023`。从 DIANDI-022 的人工签收提交开工，刷新远端后将 Agent 的 `main@b4d0a13` 合入任务分支，使签收版本和当时的目标分支都保留在历史中。Memory 签收候选已包含目标基线 `main@59b8b96`。 [候选锁定](candidates.json) · [DIANDI-022 签收](../DIANDI-022/delivery.md)

## 验证与合入

1. 锁定 Agent `cb4d225` 和 Memory `68760ec`，在两仓工作树干净时构建。复验入口在私有临时目录复用 DIANDI-022 打包与验收脚本，使用两套新三库执行空库初始化、真实 H5 与 API、FakeVendor、删除撤权更正、全栈停启及无关消息投递对照。留存浏览器截图、结构化证据和 Mono 回执。 [双仓复验入口](run-revalidation.py) · [Mono 验收](verification.json)
2. 使用一次性回环夹具分别运行 Agent 主测试及仓内覆盖率门槛、历史迁移、运行时与发布包、S3 与备份验证。重型套件在同一台主机上分开运行，避免冷库准备互相占用资源。对 MySQL 夹具清理的失败，采集元数据锁及所有者，核对锁的类型与期限，并用真实前台锁做清理拒绝对照。 [回环夹具](../DIANDI-021/run-local-infra.py) · [Agent 验收入口](run-agent-local-verification.py)
3. 按 2026-12-14 需求方确认的方式，以 Agent 本机完整证据和 Memory 已通过的 GitHub AC08 作为合入依据。合并前核对 PR head、实际目标、预演树、适用评审与必检。候选或预演树发生变化时重新绑定并验证受影响范围。使用标准 PR 先合入 Agent，再合入 Memory。两个合并提交避免重复触发 GitHub CI。将实际合入提交和源码树与本机证据核对后登记。 [最终交接](delivery.md)
4. 运行环境先部署支持 `source_revised` 的 Agent，再启用 Memory 011，随后验证启动门禁、宿主清理及 ACK。原签收归档与人工回执持续绑定原两仓提交。 [操作手册](../DIANDI-022/manual.md)

## 后续验证口径

日常使用类型、OpenAPI、改动相关的 MySQL/PostgreSQL 测试和 FakeVendor 做本机复验。涉及删除和恢复时补充完整集群套件。Agent 的 PR 快检和按需全量 CI 已单独合入。Linux 启动、镜像和部署用对应冻结候选手动执行完整 CI。Memory 沿用分支规则集的 AC08 必检。 [CI 交接](../AGENT-CI-002/delivery.md)
