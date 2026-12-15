# Agent 本机优先验收实施计划

## 影响范围

Agent 工作树 `work/AGENT-CI-002/agent-service`，分支 `codex/agent-ci-local-first`。以 GitHub `main@b4d0a13ca698296906bb457354fa27b81fba99ca` 开工，目标为 Agent `main`。2026-12-14 用户确认将 DIANDI-023 的本机优先合入方式用于日常开发。Memory 沿用既有 AC08，不需要独立工作树。

## 实施与验证

1. 把 `.github/workflows/ci.yml` 的自动触发改为 `workflow_dispatch`，保留完整作业定义和证明。独立的 `ci-quick.yml` 在 PR 和 `main` 推送上运行轻量检查。
2. 用仓内测试检查实际触发、完整作业图和快检范围。运行密钥扫描、OpenAPI 生成一致性、类型、CI 证据合同和 OpenAPI 契约测试。
3. 锁定实际合并版本，核对 GitHub 草稿 PR 的快检与完整工作流运行记录。通过标准 PR 合入后，记录实际 `main` 版本和手动运行入口。

DIANDI-023 两仓合入后，同步已验证的 Agent `main@d4a56717a98672ab9c19f9fb5bfbc3175c99825f`。重新在预期合并树 `9b4324897ba3755cacc7ad1563378f39f0922966` 上执行本机快检，然后沿用草稿 PR 已验证的触发配置合入。
