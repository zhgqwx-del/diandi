# DIANDI-002 交付与结案

**交付状态**　2026-11-30 正式结案，两仓功能已合入 `main`。 [结案记录](#正式结案)

2026-11-30 已完成 Mono 开工准备。规格、计划、两棵隔离工作树和两仓 STDD 草稿可供评审。开工时三条联合验收待执行，下方记录本轮首切片的实测结果。 [共享规格](task.md) · [实施计划](plan.md) · [确认记录](plan.md#确认记录) · [验收状态](verification.json)

## 最新基线核对

`mono.py baselines` 成功核对两仓 GitHub 默认分支 `refs/heads/main`，使用返回的精确 SHA 创建两棵工作树。首次查询时，本机配置的 GitHub 代理拒绝连接，随后使用单次 Git 配置直连并成功。两棵工作树的 HEAD 与核对结果一致，任务分支均为 `codex/diandi-002`。业务仓本轮只有 STDD 草稿变更。 [工作树登记](projects.json) · [STDD 关联](stdd.json)

## 本轮检查

| 项目与受测 HEAD | 命令 | 结果 |
| --- | --- | --- |
| Agent `771c0b8f1ad329e6b98e504bf87f478ec33b6b9e` | `pnpm install --frozen-lockfile` · `pnpm run typecheck` | 均退出 0 |
| Agent 同一 HEAD | `node --test examples/record-assistant/fixtures/record-fixtures.test.ts` · `pnpm run test:record-assistant-reference` | 分别 10 项和 5 项通过，均退出 0 |
| Memory `ff0c0b1a9ac4636f33ed78f6ed7a59032098f835` | `pnpm install --frozen-lockfile` · `pnpm run typecheck` | 均退出 0 |
| Memory 同一 HEAD | `pnpm run test:record:unit` | 4 项通过，退出 0 |
| 两仓 | `python3 -B scripts/check_traceability.py` | 均退出 0，现行 `specs/` 扫描均为 0 条，变更草稿另有场景映射 |

检查使用 Node.js 24.21.0 和 pnpm 12.5.1。上表为开工阶段的基线检查。上期完整 CI 证据与本轮基线验收状态见各自记录。 [DIANDI-001 结案](../DIANDI-001/delivery.md#按-ci-例外正式收尾) · [AGENT-CI-001](../AGENT-CI-001/delivery.md)

## 首切片交付

需求方同意在 RecordService 产品侧交付内部编排和持久反馈绑定，并先完成本地集成测试。新增 `002_feedback.sql` 兼容已有产品库，旧 API 与 Outbox 的 001 校验保持有效。Agent 侧提供 `pnpm run test:diandi-002` 独立入口。 [编排与复跑](plan.md#复跑)

真实三服务联合验收覆盖三个 AC。AC02 的成功记录贯穿 AC03 的离线重投和应用确认。模型请求全部由 FakeVendor 响应。AC02 另验证了并发、精确重放、首次 turn 响应丢失及故障隔离。 [逐项证据](verification.json)

| 检查 | 结果 |
| --- | --- |
| 两仓类型检查与 STDD 静态检查 | 通过 |
| Agent SDK 及真实 router/runner 原有套件 | 5 项及 3 项通过 |
| RecordService 单元及真实 HTTP 契约 | 4 项及 4 项通过 |
| Memory HTTP 契约 | 16 项通过 |
| RecordService 升级 | 已有记录的 001 库可升 002，重复迁移成功，原回执和 Outbox 可读 |

本地联合测试使用 MySQL 8.0.46、Redis 8.10.3 和 PostgreSQL 17.12。跨仓 CI、Chat H5 和 D2 历史召回各自后续跟踪。交付在两仓任务工作树，PR 与完整 CI 留待交付流程。 [Agent 仓内报告](../../work/DIANDI-002/agent-service/changes/005-real-record-integration/verification.md) · [RecordService 与 Memory 报告](../../work/DIANDI-002/mem-you-service/changes/003-record-feedback-integration/verification.md)

最终工作树组合连续通过两次联合验收。两次运行的合成事件及测试资源独立，`mono.py check DIANDI-002` 确认回执与当前规格和两仓内容匹配。临时 PostgreSQL、MySQL 和 Redis 实例已停止。 [首次回执](evidence/run-245213c2df29.json) · [复跑回执](evidence/run-88ccb4f27ce2.json)

## Chat H5 交付

在原两仓工作树接入本机 H5「点滴记录」。受保护的 `--record-config` 启用入口，产品令牌留在本机代理。本人饮水默认仅保存，明确勾选才派发反馈。当前标签页刷新用原键 GET，主动精确重试沿用原输入。成功、进行中和失败的反馈与正式保存分别显示。 [本机启用](../../work/DIANDI-002/agent-service/docs/operations/chat-h5.md#点滴记录本机合成账号)

最终工作树组合覆盖 AC01–AC06。浏览器脚本 4 项、真实服务纵向 2 项、完整 H5 套件 167 项、RecordService HTTP 契约 4 项及两仓类型检查全部通过。用隔离 Chrome 在移动端及桌面视口核对渲染和刷新恢复。首次新增浏览器用例在功能入口尚未实现时因脚本缺失失败，接入后通过。联合回执绑定最终规格和两仓实际受测内容。 [最终联合回执](evidence/run-c3f1b8c98f0f.json) · [逐项验收](verification.json)

## 人工验收与 PR 收尾

2026-11-30，需求方用本机合成账号和 FakeVendor 试用，确认「点滴记录」仅保存、按需反馈、刷新恢复符合预期。独立试用的 H5、RecordService、Outbox、Memory、Agent router/runner、FakeVendor、PostgreSQL、MySQL 和 Redis 均已停止。 [人工验收](verification.json)

两仓收尾均从 GitHub 刷新 `origin/main`，目标仍为开工表所列的 SHA。提交前 HEAD 与目标计数为 0/0。用户授权提交、开 PR 和跟进 CI。经日志证实的超时失败可按本次授权登记例外，GitHub 的原始运行结果保留。跨仓联调由本地固定候选复跑，各仓 PR 走各自现有 GitHub 工作流。

| 业务仓 | 候选 HEAD | PR | GitHub Actions |
| --- | --- | --- | --- |
| agent-service | `744832458c55f5f2e851820687deb9c307180df2` | [#3](https://github.com/zhgqwx-del/agent-service/pull/3) | [CI 46551233188](https://github.com/zhgqwx-del/agent-service/actions/runs/46551233188) |
| mem-you-service | `78eb2c4b3297e7ab500ad10a1cabb211bb9e1243` | [#4](https://github.com/zhgqwx-del/mem-you-service/pull/4) | [RecordService AC08 46551233985](https://github.com/zhgqwx-del/mem-you-service/actions/runs/46551233985) |

两份 PR 均以 `main` 为目标。提交后以两个候选 HEAD 复跑联合验收，4 项浏览器脚本及 2 项真实服务纵向测试通过，AC01–AC06 证据与两仓候选内容一致。 [提交后联合回执](evidence/run-62d054cf90bd.json)

### Memory PR CI

`record-service-ac08` 已通过。运行 `46551233985` 的第 1 次尝试与 PR head `78eb2c4b3297e7ab500ad10a1cabb211bb9e1243` 对应，下载的 `commit.txt` 确认实际受测合并 SHA 为 `dee9629b9c2f7182bca62843a86e8986ec4a6713`。类型检查、4 项单元和 4 项 HTTP 契约通过。PR 必跑检查回查为 `SUCCESS`。 [必跑检查结果](https://github.com/zhgqwx-del/mem-you-service/actions/runs/46551233985/job/142314840937)

系统关系、运行手册和跨仓决定已补充本地试用入口、产品侧编排及职责边界。更新共享说明后，再用同一对候选 HEAD 复跑 AC01–AC06 并通过。测试数据库已关闭。 [当前联合回执](evidence/run-e9b635f31a83.json)

### Agent PR CI 与超时例外

`CI 46551233188` 第 1 次尝试终态为 `failure`。GitHub 运行绑定 PR head `744832458c55f5f2e851820687deb9c307180df2`，主测试分片 3 原生产物确认实际受测合并 SHA 为 `666e26e0d58b358bec5d2e87336b70706b23a77b`。已核对两个 PR 的远端合并树与已通过本地联合验收的对应候选树一致。 [原始运行](https://github.com/zhgqwx-del/agent-service/actions/runs/46551233188/attempts/1)

主测试分片 3 共 2,620 项通过、9 项跳过及 2 项失败。新增 H5 4 项和既有真实 router/runner 3 项全部通过。原生日志上的两项失败均为 30,000 ms 测试超时，两项测试文件均未进入本 PR 差异。 [主测试分片 3](https://github.com/zhgqwx-del/agent-service/actions/runs/46551233188/job/142314839710)

- `packages/store/test/blob-storage-control.mysql.test.ts` 的并发激活与旧 writer 测试超时。
- `packages/store/test/tenant-telemetry-capture-checkpoint.mysql.test.ts` 的两个 MySQL pool 并发创建与精确重放测试超时。

其余主测试分片、运行时检查、两个镜像和历史迁移检查通过。历史迁移汇总的 58 个文件共 358 项通过。主测试汇总、核心门禁、总门禁的失败均来自分片 3 失败的依赖链。本次按需求方授权接受这两项超时例外，GitHub 的原始失败保持可查。本轮只运行一次现有 CI。 [历史迁移汇总](https://github.com/zhgqwx-del/agent-service/actions/runs/46551233188) · [原始总门禁](https://github.com/zhgqwx-del/agent-service/actions/runs/46551233188/job/142352595261)

两份 PR 进入评审。部署接线时先准备 RecordService 002 兼容迁移和产品运行角色，再启用反馈路由和本机 H5。关闭 H5 的产品绑定可收回体验入口。正式保存和 Outbox 的回执可独立核对。本次验收使用回环 FakeVendor。

## 正式结案

2026-11-30，需求方在本会话批准按已登记的 Agent CI 超时例外合并两仓 PR 并结案。先合入 RecordService，再合入使用该路由的 Agent H5。两份 PR 均以 squash 方式合入各自的 `main`，先后回查 PR 状态、远端分支、父提交及文件树。

| 顺序 | PR | 合入时间（PST） | 远端 `main` 提交 |
| --- | --- | --- | --- |
| 1 | [Memory #4](https://github.com/zhgqwx-del/mem-you-service/pull/4) | 2026-11-30 18:41:38 | [`59b8b9634f4f1ef0f6b240b3e4859f1971ec816a`](https://github.com/zhgqwx-del/mem-you-service/commit/59b8b9634f4f1ef0f6b240b3e4859f1971ec816a) |
| 2 | [Agent #3](https://github.com/zhgqwx-del/agent-service/pull/3) | 2026-11-30 18:41:49 | [`07e280a58eb70934ec94e9ea6af79e5a02bfad5d`](https://github.com/zhgqwx-del/agent-service/commit/07e280a58eb70934ec94e9ea6af79e5a02bfad5d) |

两仓合入提交的文件树与各自 PR 候选完全一致。AC01–AC06 的本地回执仍匹配两个候选和当前规格，人工验收通过。Agent PR 的原始 CI 结论为 `failure`。需求方批准的例外仅覆盖本次 PR 的两项既有 MySQL 测试超时及其下游门禁失败。 [功能验收](verification.json) · [PR 原始 CI](https://github.com/zhgqwx-del/agent-service/actions/runs/46551233188/attempts/1)

合入自动触发的 Memory `main` 检查已通过，`record-service-ac08` 的必跑规则仍生效。Agent `main` 自动运行在结案回查时仍进行中。结案依据为两仓合入树、人工与本地自动验收，以及已批准的 PR CI 例外。 [Memory 主干 AC08](https://github.com/zhgqwx-del/mem-you-service/actions/runs/46563006270) · [Agent 主干 CI](https://github.com/zhgqwx-del/agent-service/actions/runs/46563029131)

### 交接与复盘

- 正式保存、按需反馈和刷新恢复均已由需求方在本机试用确认。所有验收模型请求均走 FakeVendor，独立试用和测试中间件已关闭。
- Agent PR 一次 CI 用时约 86 分钟。保留失败原件和本次例外依据，避免同一候选重复触发全量 CI。人工工时未单独计量。
- 使用合入版本启用 H5 时，先准备 RecordService 002 兼容迁移与运行角色，再配置产品路由和 H5 私有绑定。后续独立推进跨仓 CI、真实模型和 D2 历史召回。本次受测工作树及仓内记录保留供复跑。 [启用与复跑](plan.md#复跑)
