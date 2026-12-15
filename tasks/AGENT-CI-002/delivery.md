# AGENT-CI-002 本机优先验收交接

## 工作流与本机验证

Agent `49e6fe9` 将完整 CI 改为手动触发。日常在本机验收最新目标 `main` 上的实际候选，通过标准 PR 合入。需要 Linux、镜像、部署或远端故障的证据时，为冻结的候选手动运行完整 CI。草稿和常规 PR 自动执行快检。Memory 继续沿用现有 AC08。

同一提交通过了依赖安装、密钥扫描、OpenAPI 产物和 TypeScript 检查、CI 证据合同 473 项、OpenAPI 契约 15 项及 Git 空白检查。完整 CI 作业定义的 SHA-256 为 `b0a57e6484c90d9773956234b4e74e9226152c7e9099e8da75bf5cfa3abef906`，与修改前一致。 [本机回执](evidence/run-fe7ee93c3b60.json)

GitHub 草稿 PR 在 `49e6fe9` 只启动 `CI Quick`，从创建到完成用时 87 秒，全部步骤通过。合并预演 `93581c6bf2d58e3fd2ed97bbc70066cdccbe23c1` 的父提交为 `b4d0a13` 和 `49e6fe9`，预演树 `6423578d293c44baa696ce25308d74393f7b01d3` 与本机受测树一致。 [草稿 PR 快检](https://github.com/zhgqwx-del/agent-service/actions/runs/49442738529)

DIANDI-023 合入后，在 `main@d4a5671` 上锁定 `4f309d7`。最终本机密钥、OpenAPI、类型、CI 证据合同 475 项及 OpenAPI 契约 15 项全部通过。GitHub 预演 `57c1eadf44ff74db6dc8e9644d123a9ee56de3c8` 与实际合入树均为 `9b4324897ba3755cacc7ad1563378f39f0922966`，与本机受测树一致。 [最终本机回执](evidence/run-2afbd5f7cc80.json)

## 各仓合入状态

| 业务仓 | PR head | 目标 | 状态 | 合入提交 |
| --- | --- | --- | --- | --- |
| `agent-service` | `4f309d7` | `main@d4a5671` | [PR #5 已合入](https://github.com/zhgqwx-del/agent-service/pull/5)，最终本机快检通过 | `ecd10b1c5adb7823317f57d66a9900d2fec31879` |

在 GitHub 默认分支读取两份已启用的工作流。完整 `CI` 的唯一触发为 `workflow_dispatch`，`CI Quick` 由 PR 和 `main` 推送触发。本次配置合入提交未启动重复运行。Memory 的 `record-service-ac08` 规则保持启用。 [Agent 完整工作流](https://github.com/zhgqwx-del/agent-service/actions/workflows/ci.yml) · [Agent 快检工作流](https://github.com/zhgqwx-del/agent-service/actions/workflows/ci-quick.yml)
