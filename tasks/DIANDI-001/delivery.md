# DIANDI-001 保存、反馈与 Memory 首段交接

**交付状态**　2026-11-27 功能验收完成，需求方批准按 CI 例外正式结案。 [结案记录](#按-ci-例外正式收尾)

## 本次产出

已建立跨仓工单、两仓任务工作树及各自 `001-first-slice` 的 STDD 关联。Agent 保存、待补输入和反馈夹具已验收，实际 router/runner 已验证反馈和丢响应对账。Memory D1 首段已通过 HTTP 契约验收。独立产品 RecordService 使用本地签名发行器和实际 Memory 通过 AC08。

用户已确认本人饮水为首个场景，默认仅保存。用户明确要求，或 Agent 判断有值得补充的内容时，可以反馈。真实产品后端待定，先用假 RecordService。首批锁定 AC01 保存回执、AC04 幂等重试、AC09 Outbox 原子性和 AC05 Memory 离线恢复，并补齐初始输入、故障点和可观察证据。Agent 的主动反馈判断策略在后续反馈切片确认。 [规格](task.md) · [首批夹具验收](plan.md#首批夹具验收)

| 项目 | 工作树 | 本地分支及基线 | 当前关联 |
| --- | --- | --- | --- |
| `agent-service` | [工作树](../../work/DIANDI-001/agent-service) | `mono/DIANDI-001`，`f98896a065ba22df077d62a7969444e7ec660b8e` | [首个产品变更草案](../../work/DIANDI-001/agent-service/changes/001-first-slice/change.md) |
| `mem-you-service` | [工作树](../../work/DIANDI-001/mem-you-service) | `mono/DIANDI-001`，`496dac7183f15ab4858b1a94db091dafd27868d1` | [首个实施切片](../../work/DIANDI-001/mem-you-service/changes/001-first-slice/change.md) |
| 产品侧 RecordService | [独立应用](../../work/DIANDI-001/mem-you-service/apps/record-service) | 与 `mem-you-service` 共用任务工作树 | [产品入口及角色配置](../../work/DIANDI-001/mem-you-service/changes/001-first-slice/record-service-design.md#启动和运行身份) |

两仓使用 Mono 固定的本地 SHA，开工时与本地缓存的 `origin/main` 一致。本次未刷新远端。真实合入目标和同步按两仓 STDD 的 Git 流程在实施交付时记录。

## 实际核对

- 在 `agent-service` 的记录助手示例下实现假 RecordService 和 Memory 接收夹具。两个夹具分别使用 Node 24 内置 SQLite 存储，测试使用独立临时文件。 [夹具代码](../../work/DIANDI-001/agent-service/examples/record-assistant/fixtures/record-fixtures.ts)
- 先编写测试并运行，夹具模块缺失时退出 1。实现后同命令退出 0，四条验收共 8 项通过，含子用例。定向 TypeScript 严格检查及仓内 diff 检查通过。 [实现前回执](evidence/run-22f40457b5ee.json) · [通过回执](evidence/run-2609698363a8.json) · [仓内 STDD 验收](../../work/DIANDI-001/agent-service/changes/001-first-slice/verification.md)
- 已验证提交前后强制终止子进程、共享数据库的并发提交、同一事件接收后丢响应、重启后查询原 Memory operation、接收与应用分开确认。Memory 业务仓保留该阶段的基线。本次代码留在 `mono/DIANDI-001` 工作树，待提交。

在 `agent-service` 工作树根目录复跑。

```sh
node --test examples/record-assistant/fixtures/record-fixtures.test.ts
```

## 按需反馈实测

- 先写反馈测试。实现前运行因反馈模块缺失退出 1。实现后反馈专项退出 0，12 项通过。首批保存回归退出 0，8 项通过。全仓无输出文件的 TypeScript 类型检查退出 0。 [实现前回执](evidence/run-a0971cd8bdf7.json) · [反馈回执](evidence/run-9aa7f2b74d98.json) · [保存回归回执](evidence/run-1efefe297d28.json)
- 默认保存的三种输入未新建反馈会话、turn 或模型请求。明确要求和 Agent 的比例规则各触发一轮，条件重叠和重复提交保持一次。模型失败、观察断开、发布失败、步数上限、保留响应丢失及绑定失败均能查回同一保存回执。
- 使用进程内 Harness 和本机回环的 FakeVendor。保存及反馈状态由两个 SQLite 文件持久化。工作树包含未提交的夹具和测试，`mem-you-service` 仍在当前基线。 [反馈实现](../../work/DIANDI-001/agent-service/examples/record-assistant/fixtures/feedback.ts) · [按需反馈方案与测试](feedback.md)

## Memory D1 首段实测

- 使用 `stdd-start` 定方案，用户确认 Node.js 24、TypeScript、PostgreSQL 17 后，通过 `stdd-delivery` 先写七个 HTTP 契约场景。实现前因服务模块缺失退出 1。实现后隔离 PostgreSQL 17.12 上七个场景及九个子用例全部通过。类型检查、重复迁移和启动冒烟通过。 [实现前回执](evidence/run-e1377b2e4fc3.json) · [HTTP 通过回执](evidence/run-5580b71a5202.json) · [仓内验收记录](../../work/DIANDI-001/mem-you-service/changes/001-first-slice/verification.md)
- 复用假 RecordService 的原 Outbox，确认接收 seq 12 并重启时应用水位保持在 10。缺口读返回新鲜度错误，补齐 seq 11 后应用至 12，内容冲突隔离流。五个子进程强制终止用例验证同库恢复、回执复用和单次逻辑应用。临时 PostgreSQL 实例已停止。 [启动与测试入口](../../work/DIANDI-001/mem-you-service/changes/001-first-slice/test-plan.md)
- 最终候选绑定同一套两仓工作树。重新运行保存夹具 8 项、FakeVendor 反馈 12 项，均通过。Mono AC05 补充真实 Memory HTTP 证据，AC06 通过。AC03 待补输入及 AC08 的产品授权仍待验证，AC08 的 Memory 授权子项已经验证。 [保存回归](evidence/run-a236705e21d8.json) · [反馈回归](evidence/run-6423091690b4.json) · [Mono 验收](verification.json)

代码留在 `mono/DIANDI-001` 工作树待提交。真实产品后端接入、宿主原生历史来源以及完整 D1 的其它合同场景分阶段验收。

## 按需反馈 HTTP 与 SSE 纵向联调

- 在 `agent-service` 任务工作树用真实 router/runner 的 HTTP 监听、独占 MySQL 8.0.46 与 Redis 8.10.3，沿用假 RecordService、SQLite 反馈状态和本机 FakeVendor。`pnpm run test:record-assistant-reference-mysql` 两项通过，包含原有记录助手 SDK 回归。 [最终纵向回执](evidence/run-c609d6f3203c.json) · [仓内 STDD 验收](../../work/DIANDI-001/agent-service/changes/001-first-slice/verification.md)
- AC01 重开读取原回执，实际 router 显示零新会话，turn POST 和模型请求都是零。AC02 的明确请求和 300/500 价值判断各一笔，实际 POST 前均能从独立 SQLite 连接查询已提交回执，各派发一次，精确重放复用结果。MySQL 冷读证实原 turn 自然完成且原最终 item 已持久化。 [逐项验收](verification.json)
- AC07 在 FakeVendor 响应前主动断开 SSE。重开后查回原回执和待核 turn，用 `Last-Event-ID: 2` 续接到原 turn 的序号 8 自然终态，HTTP 和 MySQL 冷读核对原最终 item。另通过 FakeVendor HTTP 400 和 SQLite 发布故障场景，两类故障均保留原保存回执，恢复期间没有额外模型派发。主动取消会让服务记录 `AbortError: Response observation closed`。现有进程内回归继续覆盖 max_steps、保留响应丢失与绑定失败。 [反馈回归](evidence/run-19ce2eb92b8b.json)
- 最终两仓候选上，原保存 8 项、进程内反馈 12 项、Memory HTTP 16 项全通过。临时 MySQL、Redis 和 PostgreSQL 均已关闭。Mono 校验仅 AC03、AC08 待验，人工确认待登记。纵向 SSE 续接使用已确认的 turn ID，首次 turn POST 响应丢失后的远端对账待验。 [保存回归](evidence/run-ae0904f123fc.json) · [Memory 回归](evidence/run-1bd3ef1192ec.json) · [复跑条件](../../work/DIANDI-001/agent-service/changes/001-first-slice/test-plan.md#routerrunner-http-与-sse-联调)

## 待补输入和双用户夹具

- 按 `stdd-delivery` 先写 AC03 和 AC08 夹具子项。实现前两条均因可信身份绑定入口缺失失败。实现后，假 RecordService 的独立写入进程退出，重开库用原键查回同一操作、原文“喝了水”和缺用量的待补状态。正式条目、成功回执和 Outbox 均为零，首个后续正式操作取得序号 11。 [实现前回执](evidence/run-661b0f5b3ffd.json) · [保存及 AC03 回执](evidence/run-042e8a8af1e8.json)
- AC08 双用户夹具子项通过。同租户的另一用户查询待补、回执和条目时得到与不存在等价的结果，冒带 owner、tenant、目标条目 ID、grant 或正式来源声明时拒绝且无写入。AC08 保持待验，剩余证据来自真实产品登录、身份映射和业务授权。 [双用户夹具回执](evidence/run-22095f9edf03.json)
- 最终候选上，假 RecordService 套件 10 项、HTTP/SSE 纵向套件 2 项、进程内反馈 12 项、Memory HTTP 16 项全部通过。类型检查通过。临时 MySQL、Redis 和 PostgreSQL 已关闭。Mono 当前仅 AC08 待验。首次 turn POST 丢响应后的对账是下一段。 [Agent STDD 验收](../../work/DIANDI-001/agent-service/changes/001-first-slice/verification.md) · [纵向回归](evidence/run-1995a0ff34ef.json) · [反馈回归](evidence/run-48a4feff92e8.json) · [Memory 回归](evidence/run-2a569be8cc97.json)

## 首次 turn POST 丢响应后的对账

- AC07 实现前在真实 router/runner 复现。测试在 202 到达后、调用方解析前丢弃正文。当时 MySQL 已有原 turn，假 RecordService 的回执仍可查，但调用方重开后 turn ID 仍为空。 [实现前回执](evidence/run-5d18b8713d8d.json)
- 实现后，两个新 Node 调用进程仅用原操作键发 GET，先恢复待核中的原 turn，再查回同一保存回执和最终 item。停服后用 MySQL 冷读确认。查询不可用、查无、标记不匹配、候选歧义或分页不完整均保留待核。该场景的 turn POST、FakeVendor 请求、正式条目、保存回执和 Outbox 均各一。旧 turn 若缺少匹配标记，仍保持待核。 [最终纵向回执](evidence/run-fc8881a73b4e.json) · [对账方案](feedback.md#首次-turn-post-丢响应后的对账)
- 最终工作树上纵向套件 3 项、保存夹具 10 项、进程内反馈 12 项、Memory HTTP 16 项均通过，TypeScript 和 diff 检查通过。专用 MySQL、Redis 和 PostgreSQL 已关闭。Mono 只有 AC08 整体验收待补，当前证据仍以假 RecordService 为产品侧入口。 [Mono 验收](verification.json) · [保存回归](evidence/run-38e7ab390eda.json) · [反馈回归](evidence/run-835ba53ec72a.json) · [Memory 回归](evidence/run-7f5e55cf7ddd.json)

## AC08 独立 RecordService

- 按 `stdd-delivery` 先写身份授权单元和双用户契约测试。实现前因模块缺失失败。最终候选测试使用 Node 24.21.0、PostgreSQL 17.12、本地签名发行器、独立产品 API 与投递进程及实际 Memory。两个库和运行角色独立，产品 API 角色连 Memory 库被拒绝。 [实现前回执](evidence/run-dbf44444dd18.json) · [单元回执](evidence/run-9351b4f7bdf5.json) · [AC08 HTTP 回执](evidence/run-c349576b7f17.json)
- AC08 通过。两个账号本人操作可查，他人记录、待补原文、回执以及 Memory 来源对调用者不可见。伪造账号和权威字段、把产品令牌用于 Memory、模型声称已提交来源及导入者跨流均被拒绝。无越权的版本、记录、Outbox 或 Memory inbox 变更。正例验证重启回读、幂等、事务回滚和 Memory 停机后应用原事件。 [详细验收](../../work/DIANDI-001/mem-you-service/changes/001-first-slice/verification.md#ac08-recordservice-交付验收)
- `record-service-ac08` 工作流已加入工作树，覆盖类型检查、4 项单元测试和 4 项 HTTP 契约。缺数据库配置确认为失败。现有回归 41 项通过，Mono 证据匹配全部 9 条验收。代码待提交，人工确认、远端工作流实跑和分支必需检查设置仍待交付。最终产品身份提供方接入后复验。 [工作流](../../work/DIANDI-001/mem-you-service/.github/workflows/record-service-ac08.yml) · [门禁负例](evidence/run-244143be3422.json) · [Mono 验收](verification.json)

## 收尾核对与合入顺序

已按 Mono 和两仓 STDD 核对工作树、暂存区、GitHub 目标、验收及 PR 模板。GitHub 只读查询显示两仓的 `main` 与本地候选 HEAD 和缓存 `origin/main` 一致。两仓都还没有远端任务分支或对应 PR。候选内容在工作树中，暂存区为空。当前没有需要从远端同步的目标差异。

| 仓 | 任务分支及远端 `main` | 拟提交范围 |
| --- | --- | --- |
| `agent-service` | `mono/DIANDI-001` · `f98896a065ba22df077d62a7969444e7ec660b8e` | 12 个文件。包括假 RecordService、按需反馈和 POST 丢响应对账、真实 router/runner 纵向用例与 STDD 记录。 |
| `mem-you-service` | `mono/DIANDI-001` · `496dac7183f15ab4858b1a94db091dafd27868d1` | 40 个文件。包括 Memory D1 HTTP/迁移和契约、独立产品应用和授权测试、`record-service-ac08` 工作流与 STDD 记录。 |

两份 PR 可并行评审和跑 CI。建议先合入 Agent，再合入 Memory。旧 Memory D1 回归默认读取 Agent 的假 RecordService，先合入能为联合复验提供已提交的依赖。新 `record-service-ac08` 用本仓的真实产品入口生成事件，Agent PR 对它没有运行依赖。两仓对应的 `changes/001-first-slice` 保留到最终候选 CI 和人工确认后归档。合并目标均为 `main`，当前两个仓库均允许 squash，实际方式由各仓维护者确认。

### PR 草稿范围

**agent-service · DIANDI-001 记录助手按需反馈与失败恢复**

加入假 RecordService、待补原文、保存回执与 Outbox 夹具，以及仅保存、按需反馈和首次 POST 未收到 turn ID 时的只读对账。按已有 `CI` 验证 router/runner 纵向、必跑覆盖率和其他仓库门禁。Mono 另外保留 `node --test` 的 SQLite 保存与 AC03 结果。临时环境只使用 FakeVendor。 [仓内验收](../../work/DIANDI-001/agent-service/changes/001-first-slice/verification.md)

**mem-you-service · DIANDI-001 Memory D1 与独立 RecordService**

加入 Memory 有序导入、操作回执和精确取证，以及独立产品 API 和 Outbox 进程。产品授权经本地签名发行器、真实 PostgreSQL 与 Memory CLI 双侧检验。首次远端运行收集 `record-service-ac08` 证据，启用必需检查后再合入。最终产品身份提供方和生产发布另行跟踪。 [仓内验收](../../work/DIANDI-001/mem-you-service/changes/001-first-slice/verification.md)

## 远端 CI 与合入门禁

1. 后续获准提交、推送及开 PR 后，从两仓分别用任务分支向 `main` 开 PR。Agent 远端已有启用的 `CI`。Memory Actions 已启用，工作流随 PR 首次提交。两个候选的工作流都由 `pull_request` 自动触发，更新 PR head 也会触发。这两个入口使用 PR 检查，Memory 工作流当前无手动派发配置。 [GitHub Actions 触发和 PR merge SHA](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request)
2. 以 PR Checks 或 `gh pr checks <PR编号> --watch` 查结果。核对 head SHA、实际受测的 PR merge SHA、run ID 和 attempt。Memory 的 `record-service-ac08` artifact 将保存 `commit.txt`、类型、单元与 HTTP 测试输出。源码变化后以新候选的运行结果为准。 [GitHub CLI 检查命令](https://cli.github.com/manual/gh_pr_checks)
3. Memory 首次同名 job 显示 `success` 后，在该仓 `Settings → Rules → Rulesets` 为 `main` 建启用的分支规则，选择 `Require status checks to pass`，添加精确检查名 `record-service-ac08`，来源选 GitHub Actions。GitHub 要求该检查过去七天内在本仓成功。当前两仓 `main` 无生效分支规则，API 显示当前凭据有管理权。本轮只读核对，规则待出现首个成功检查后设置。 [规则与检查来源](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets#require-status-checks-to-pass-before-merging) · [首次登记条件](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)
4. 用 Memory PR 的 `gh pr checks <PR编号> --required` 和规则只读回查确认精确检查已适用。确认失败或缺失时阻止合入，最新候选通过并获人工评审后再合入。若后续启用合并队列，先让该工作流处理 `merge_group`。 [GitHub 必需检查与合并队列](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks#status-checks-with-github-actions-and-a-merge-queue)

### 交接边界

收尾回归共 49 项通过，两仓工作树的内容摘要与上一轮相同。更新系统手册后刷新了回执，`mono.py check DIANDI-001` 通过，人工确认仍待登记。专用测试数据库均已关闭。 [当前 Mono 验收](verification.json) · [最新 AC08 本地回执](evidence/run-711928cf95d9.json) · [最新 Agent 纵向回执](evidence/run-16831e2b08c1.json)

验收采用合成资料，测试模型调用只到 FakeVendor。历次回执覆盖 2026-11-24 至 11-25（America/Los_Angeles），保存了测试先行的预期失败、授权拒绝和故障恢复证据。人工工时、等待时间和助手成本未采集。接手角色为两仓 PR 维护者及 Memory 仓库规则管理员，具体评审人待登记。完成最终候选和远端确认前保留两个工作树。最终产品身份提供方维持后续独立验证。

## 2026-11-26 提交、远端 CI 和合入

用户确认提交和推送两仓任务分支、分别开 PR、等待远端 CI，并在 Memory 确认必需检查后按 Agent、Memory 的顺序合入。再次核对时两仓 `main` 保持收尾基线。仅提交已核对的 12 个和 40 个应用仓文件。两仓敏感信息扫描通过，收尾工作树文件字节与提交后的候选一致。

| 仓 | PR 与 head SHA | 远端验证 |
| --- | --- | --- |
| `agent-service` | [PR #1](https://github.com/zhgqwx-del/agent-service/pull/1) · `1d9d4a390aed34c11251c59bd8ac087c7bdc3271` | [CI 45805036742 attempt 1](https://github.com/zhgqwx-del/agent-service/actions/runs/45805036742)，PR 测试合并 SHA `0b20ddfc8a01e95c5deef6f91d2ecef0b66d55e0`。 |
| `mem-you-service` | [PR #1](https://github.com/zhgqwx-del/mem-you-service/pull/1) · `b2d4308af51bbdff604caf74b70670ffd7594e39` | [AC08 45805053879 attempt 1](https://github.com/zhgqwx-del/mem-you-service/actions/runs/45805053879) 已通过。下载的产物确认受测 SHA 为 `3239ccb84080029ee05208207c5dd44383858e15`，单元和契约各执行 4 条必跑场景。 |

[Memory 规则 28157562](https://github.com/zhgqwx-del/mem-you-service/rules/28157562) 已启用。作用域为精确的 `refs/heads/main`，必需检查为 `record-service-ac08`，来源为 GitHub Actions。规则没有 bypass actor，未追加要求分支必须最新的选项。已分别读取有效分支规则和 PR 的 `--required` 检查确认生效，PR 中该检查为 `SUCCESS`。

提交后本地联合复验 49 项通过。两仓回执现按已提交 head 绑定，Mono 9 条证据与候选匹配。最终产品身份提供方保留在后续切片。 [Mono 验收](verification.json) · [AC08 本地回执](evidence/run-de8d9d41ead2.json) · [Agent 纵向回执](evidence/run-39f0c7a55118.json)

Agent 第一次 CI 的历史迁移分片 2 中，`0029 → 0030` 迁移的中间 `CREATE TABLE` 自动提交恢复用例触发 30 秒测试超时。该分片其余 113 项通过。候选没有改动迁移代码或工作流。历史迁移与主测试覆盖率的聚合均要求所有分片产物来自同一次运行尝试。在历史迁移聚合确认失败后停止首次尝试，于 11:23 UTC 以原提交启动 attempt 2，重新执行完整工作流。 [失败分片日志](https://github.com/zhgqwx-del/agent-service/actions/runs/45805036742/job/139857912353) · [CI attempt 2](https://github.com/zhgqwx-del/agent-service/actions/runs/45805036742/attempts/2)

Agent attempt 2 原超时用例以 9.166 秒通过。历史迁移聚合产物绑定同一 PR 测试合并 SHA `0b20ddfc8a01e95c5deef6f91d2ecef0b66d55e0`，三个独立分片共 58 个文件、358 项通过，失败和跳过均为零。 [历史迁移聚合](https://github.com/zhgqwx-del/agent-service/actions/runs/45805036742/job/139887324694)

Agent attempt 2 的镜像和运行时作业通过，主测试分片 2 中 `packages/store/test/session-authority-retirement.mysql.test.ts` 的旧 MySQL 会话权限回收用例触发 30 秒超时。同分片 3,359 项通过、60 项跳过、1 项失败。该分片未运行 DIANDI-001 新增套件，候选没有改动该 MySQL 测试、Vitest 配置或工作流。收集本轮剩余分片结果，等待完整远端门禁通过后再合入。 [主测试分片 2](https://github.com/zhgqwx-del/agent-service/actions/runs/45805036742/job/139875659904)

Agent attempt 2 于 12:54 UTC 结束，完整门禁失败。主测试分片 1 有 2,783 项通过，分片 3 有 2,641 项通过，其中包含实际 router/runner 套件 3 项和 FakeVendor 反馈 12 项。分片 3 的 14 项超时和一个备份中止顺序断言均来自已有套件，实际运行时间早于两段 DIANDI-001 测试。核对 `main`、任务 head 和 PR 测试合并 SHA 未变后，以原候选发起 attempt 3。 [主测试分片 3](https://github.com/zhgqwx-del/agent-service/actions/runs/45805036742/job/139875660600) · [完整门禁失败](https://github.com/zhgqwx-del/agent-service/actions/runs/45805036742/job/139922722084) · [CI attempt 3](https://github.com/zhgqwx-del/agent-service/actions/runs/45805036742/attempts/3)

Agent attempt 3 于 14:28 UTC 结束，历史迁移、运行时、镜像和主测试分片 1、2 通过。分片 3 有 2,652 项通过、4 项失败。三项既有 MySQL 用例分别涉及待处理墓碑、会话权限回滚和还原维护，均在 30 秒超时。新增 `DIANDI-001 AC01 AC02 AC07 save, dispatch once and recover through real HTTP/SSE` 已输出全部业务和 MySQL 冷读验收数据，随后在夹具收尾触及同一个 30 秒用例上限。按 Agent 仓具名用例预算规则，将该用例的测试期限设为 45 秒，包含独立 MySQL 准备、四次 turn、冷读和资源清理。 [第三次失败分片](https://github.com/zhgqwx-del/agent-service/actions/runs/45805036742/job/139924250103) · [第三次完整门禁](https://github.com/zhgqwx-del/agent-service/actions/runs/45805036742/job/139976375320)

Agent PR #1 推进到 `ab53e6b849dadda1c46eb6694d43440cda79b2a4`，范围为具名用例预算和仓内 STDD 证据。提交前 `pnpm typecheck`、真实 router/runner 三项、敏感信息扫描和 `git diff --check` 均通过。新完整 CI `45840366468` attempt 1 的 PR 测试合并 SHA 为 `cb807934b02184250e4116017bf1e5ee027aba07`。Memory PR 及 `record-service-ac08` 必需检查已重新核对，仍是原受测候选与通过的结果。 [Agent 修正提交](https://github.com/zhgqwx-del/agent-service/commit/ab53e6b849dadda1c46eb6694d43440cda79b2a4) · [新 Agent CI](https://github.com/zhgqwx-del/agent-service/actions/runs/45840366468)

最新提交组合上重新执行了 49 项本地回归。真实 router/runner 3 项、进程内反馈 12 项、保存夹具 10 项、Memory 契约 16 项、AC08 契约及单元各 4 项通过。本地专用 MySQL、Redis 和 PostgreSQL 已关闭。Mono 验收状态更新到新回执，9 条验收均匹配当前工作树。 [Mono 验收](verification.json) · [Agent 纵向回执](evidence/run-e5b2399fdf1c.json) · [AC08 契约回执](evidence/run-1d73361a7e8a.json) · [AC08 单元回执](evidence/run-63db68b7e929.json)

### 合入完成

Agent CI `45840366468` attempt 1 的 13 个作业全部通过。下载的覆盖率证明和历史迁移聚合证明都绑定 PR 测试合并 SHA `cb807934b02184250e4116017bf1e5ee027aba07`。三分片原生覆盖率聚合通过，主测试 8,799 项通过、88 项跳过，DIANDI-001 的 router/runner 三项和按需反馈十二项全部执行并通过。历史迁移 58 个文件、358 项通过，无失败或跳过。 [CI 总门禁](https://github.com/zhgqwx-del/agent-service/actions/runs/45840366468/job/140014185581) · [覆盖率聚合](https://github.com/zhgqwx-del/agent-service/actions/runs/45840366468/job/140013066740) · [历史迁移聚合](https://github.com/zhgqwx-del/agent-service/actions/runs/45840366468/job/139991086215)

确认 Memory PR 的 `record-service-ac08` 必需检查通过后，按顺序 squash 合入。回查两个 `main` 提交的父提交与收尾基线一致，文件树与各自受测 PR 快照一致。

| 顺序 | 已合入 PR | 时间（PST） | `main` 提交 |
| --- | --- | --- | --- |
| 1 | [Agent PR #1](https://github.com/zhgqwx-del/agent-service/pull/1) | 07:33:57 | [`771c0b8`](https://github.com/zhgqwx-del/agent-service/commit/771c0b8f1ad329e6b98e504bf87f478ec33b6b9e) |
| 2 | [Memory PR #1](https://github.com/zhgqwx-del/mem-you-service/pull/1) | 07:34:13 | [`be6acd0`](https://github.com/zhgqwx-del/mem-you-service/commit/be6acd0d981ce805101269e6ca2983b071f1e4a0) |

合入后再次通过 GitHub 的 `rules/branches/main` 核实 `record-service-ac08` 是 Memory `main` 的生效必需检查，来源仍为 GitHub Actions。Memory 主干 push CI 在 `be6acd0d981ce805101269e6ca2983b071f1e4a0` 通过。AC08 的产品身份验收使用本地签名发行器，最终产品身份提供方由后续切片接入并复验。 [生效规则](https://github.com/zhgqwx-del/mem-you-service/rules/28157562) · [Memory 主干 CI](https://github.com/zhgqwx-del/mem-you-service/actions/runs/45850404774)

### Agent 主干 CI 与正式收尾

`main` 的 push 运行 `45850360279` attempt 1 测试实际合入提交 `771c0b8f1ad329e6b98e504bf87f478ec33b6b9e`，于 2026-11-26 08:30:58 PST 结束，总门禁失败。镜像、历史迁移聚合和主测试分片 1、3 通过。分片 3 的产物绑定该主干提交，确认 DIANDI-001 的 router/runner 纵向 3 项及按需反馈 12 项全部执行并通过。 [主干 CI 第一次运行](https://github.com/zhgqwx-del/agent-service/actions/runs/45850360279/attempts/1) · [主测试分片 3](https://github.com/zhgqwx-del/agent-service/actions/runs/45850360279/job/140014812499)

- `test-runtime` 的真实进程 cluster 步骤中，用户擦除、接管及租户 drain 各有一条既有用例在 MySQL 夹具准备阶段报 `MysqlRuntimeFixtureError`，该步骤 38 项通过、3 项失败。 [运行时失败](https://github.com/zhgqwx-del/agent-service/actions/runs/45850360279/job/140014811592)
- 主测试分片 2 的既有 `session-authority-retirement.mysql.test.ts` 会话权限回收用例在 30 秒超时，分片 3,359 项通过、60 项跳过、1 项失败。后续覆盖率和总门禁因依赖失败而失败。 [分片 2 失败](https://github.com/zhgqwx-del/agent-service/actions/runs/45850360279/job/140014812269)

复核两仓 `main` 仍分别指向已合入的 `771c0b8` 和 `be6acd0`，Memory 主干 AC08 保持通过且必需检查有效。Agent 历史迁移与主测试聚合均要求分片产物来自同一个 run、attempt 和 SHA。2026-11-26 16:45 PST 对原合入提交完整发起 attempt 2，于 17:53 PST 结束，总门禁仍失败。 [Agent 主干重跑](https://github.com/zhgqwx-del/agent-service/actions/runs/45850360279/attempts/2) · [重跑总门禁](https://github.com/zhgqwx-del/agent-service/actions/runs/45850360279/job/140264469803)

Attempt 2 的镜像和历史迁移聚合通过。聚合产物绑定 `771c0b8`，58 个迁移文件中的 358 项通过。`test-runtime` 的真实进程 cluster 步骤再次失败，37 项通过、4 项失败。三个既有租户 Redis purge 用例的 MySQL 夹具准备报 `MysqlRuntimeFixtureError`。另一个子 Agent 接管用例实际返回 HTTP 409，预期为 200。本需求的 Agent 提交未涉及这些 cluster 用例、MySQL 夹具实现或 CI 配置。 [重跑历史迁移聚合](https://github.com/zhgqwx-del/agent-service/actions/runs/45850360279/job/140249526816) · [重跑运行时失败](https://github.com/zhgqwx-del/agent-service/actions/runs/45850360279/job/140243535454)

Attempt 2 主测试分片 1、2 通过，分片 2 的原会话权限回收套件三项均通过。分片 3 为 2,654 项通过、9 项跳过、2 项失败。两项失败分别是既有 H5 环境恢复用例在临时目录清理时报 `ENOTEMPTY`，以及既有租户遥测捕获用例未能证明 MySQL 夹具归属。分片 3 的原生测试报告绑定合入提交，确认 router/runner 纵向 3 项和按需反馈 12 项在重跑中也全部通过。覆盖率聚合及总门禁因依赖失败未通过。 [重跑主测试分片 2](https://github.com/zhgqwx-del/agent-service/actions/runs/45850360279/job/140243535493) · [重跑主测试分片 3](https://github.com/zhgqwx-del/agent-service/actions/runs/45850360279/job/140243535723)

2026-11-26 主干重跑结束时暂缓收尾，原收尾条件为 Agent 主干完整 CI 通过。随后按下方需求方批准的单次例外结案。

### 按 CI 例外正式收尾

2026-11-27，需求方在本会话批准 DIANDI-001 按 CI 例外正式结案。两仓功能已分别通过 PR #1 合入。Mono AC01–AC09 全部通过，复核显示证据与当前需求和两仓任务工作树匹配。Memory `main` 的 `record-service-ac08` 通过，GitHub Actions 必需规则 `28157562` 仍生效。 [功能验收](verification.json) · [Memory 主干 AC08](https://github.com/zhgqwx-del/mem-you-service/actions/runs/45850404774) · [Memory 生效规则](https://github.com/zhgqwx-del/mem-you-service/rules/28157562)

Agent `main` 的实际合入提交为 `771c0b8f1ad329e6b98e504bf87f478ec33b6b9e`。该提交的 push CI `45850360279` 两轮完整门禁均为失败，原始结果和失败说明保留。此次例外适用于 DIANDI-001 结案。 [主干第 1 轮](https://github.com/zhgqwx-del/agent-service/actions/runs/45850360279/attempts/1) · [主干第 2 轮](https://github.com/zhgqwx-del/agent-service/actions/runs/45850360279/attempts/2)

Agent PR #2 仍开放，候选 `bc6883a721571f755f2915b9e4802a32b4078e6d` 的最新完整 CI `45991974507` attempt 2 为失败。主干门禁、PR #2 和后续复验由 `AGENT-CI-001` 独立跟踪，全量 CI 重跑暂停。最终产品身份提供方的接入和复验仍由后续切片跟踪。 [PR #2](https://github.com/zhgqwx-del/agent-service/pull/2) · [候选 CI](https://github.com/zhgqwx-del/agent-service/actions/runs/45991974507/attempts/2) · [CI 修复交接](../AGENT-CI-001/delivery.md#独立跟踪与当前状态)
