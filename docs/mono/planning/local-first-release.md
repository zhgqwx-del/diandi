# 点滴本机首版交付

DIANDI-022 已在 macOS ARM64 通过人工体验和签收。DIANDI-023 在最新业务候选上通过本机复验，并经标准 PR 合入两仓。Agent 的日常合入流程随后改为本机验收优先，完整 GitHub CI 按需启动。

| 记录 | 已验收版本 | 合入与证据 |
| --- | --- | --- |
| [DIANDI-022 原包签收](../../../tasks/DIANDI-022/delivery.md#人工签收) | Agent `2956d6d`、Memory `68760ec` | [签收回执](../../../tasks/DIANDI-022/evidence/human-signoff.json) · [启动、日志和恢复](../../../tasks/DIANDI-022/manual.md) |
| [DIANDI-023 双仓合入](../../../tasks/DIANDI-023/delivery.md) | Agent `cb4d225`、Memory `68760ec` | Agent `d4a5671`、Memory `24fd259`。合入源码树与本机受测树一致。 |
| [AGENT-CI-002 本机优先](../../../tasks/AGENT-CI-002/delivery.md) | Agent `4f309d7` | 合入 `ecd10b1`。草稿 PR 的 GitHub 快检通过，完整 CI 仅手动触发。Memory 保留 AC08。 |

## 签收包

原包 `diandi-022-darwin-arm64.tar.gz` 保留在签收主机的 `tasks/DIANDI-022/artifacts/`。摘要 `ad767518c94e152adedcd582ecfd077767e88664154a3aaee3c9e3c2bf388c58` 继续绑定原签收。DIANDI-023 的整合候选有独立复验归档及摘要。 [原包校验文件](../../../tasks/DIANDI-022/artifacts/diandi-022-darwin-arm64.tar.gz.sha256) · [整合候选证据](../../../tasks/DIANDI-023/delivery.md#本机复验)

本机首版覆盖 FakeVendor、空库迁移、H5 和 API、授权回顾、更正、删除撤权及完整停启。正式身份、真实模型与物理独立故障域属于后续上线验收。本机包的操作与恢复从一页手册进入。 [运行手册](../../../tasks/DIANDI-022/manual.md)

## 复核历史凭证

发布副本保留当时的验收编号、用例结果、业务 SHA 和内容摘要。原始命令、目录和输出由签收工作区留存。每份脱敏运行回执的 `publication.original_sha256` 可用于核对对应原件。

Mono 的历史回执绑定执行时的共享说明和业务工作树。使用临时干净检出，从各任务的 `projects.json` 读取相对路径，并按签收、配对复验、CI 配置最终受测版本分别恢复工作树。签收参考 `base_sha`，后两项参考正式回执的 `before` 与 `after`，或 DIANDI-023 的 `candidates.json`。把基于 `7f9cf56` 的历史共享说明补丁应用到临时检出后，可以运行原 Mono 核对。 [历史说明补丁](../../../tasks/DIANDI-023/evidence/recorded-mono-context.patch)

```sh
patch=tasks/DIANDI-023/evidence/recorded-mono-context.patch
git apply --check --unidiff-zero "$patch"
git apply --unidiff-zero "$patch"
python3 -B scripts/mono.py check DIANDI-022
python3 -B scripts/mono.py check DIANDI-023
python3 -B scripts/mono.py check AGENT-CI-002
git apply --reverse --unidiff-zero "$patch"
```
