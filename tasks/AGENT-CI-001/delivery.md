# Agent 主干 CI 修复交付

## 复现与定向验收

最新 Agent `origin/main` 基线为 `771c0b8f1ad329e6b98e504bf87f478ec33b6b9e`，单仓工作树用于 `codex/agent-ci-001`。原版真实进程场景本地通过。用确定性屏障阻塞早期审批事件发布，让已持久化的子审批从同一 Host 提交决定，复现 `session_lease_conflict` 及 HTTP 409。原 CI 在同一请求阶段失败。 [确定性复现](evidence/run-3b62c97f2d3f.json) · [原失败](https://github.com/zhgqwx-del/agent-service/actions/runs/45850360279/job/140243535454)

修复先注册等待器，审批入口先核对持久记录再接受决定。等待器在取消、截止或错误路径中清理。修复提交 `f0ec9df59a4adc09c6b9f2c874583ad62513cbcf` 已推送。提交后复跑子 Agent 定向套件 153 项、真实进程接管 1 项、MySQL 子 Agent 13 项，全部通过。提交前另通过 Host 和擦除 96 项、类型检查及凭据扫描。 [定向复验](evidence/run-d75619b67eee.json) · [真实进程接管](evidence/run-96378c3deeeb.json) · [MySQL 回执](evidence/run-0127190a9b6c.json)

## 远端验收与收尾

修复进入 Agent PR #2，目标 `main`。PR 全量 CI 受测测试合并提交为 `ff4fc4de51195567f551a71dca19a70147140c49`。核对当轮整体验收、合入后的主干 SHA 和 Memory AC08 后再回填 DIANDI-001。 [Agent PR #2](https://github.com/zhgqwx-del/agent-service/pull/2) · [PR CI](https://github.com/zhgqwx-del/agent-service/actions/runs/45928842657)

PR 第一次 CI 的完整运行时作业通过。远端 `test/cluster/subagents-takeover.test.ts` 实际执行一项并通过，耗时 43.951 秒，恢复终态为 `completed/end_turn`，三次 FakeVendor 请求及一次工具副作用符合断言。 [真实进程日志](https://github.com/zhgqwx-del/agent-service/actions/runs/45928842657/job/140276492327)

PR 第一次总门禁失败。主测试分片 3 的墓碑补偿并发、遥测捕获检查点和还原维护三个既有 MySQL 用例均触发 30 秒超时。该分片的 DIANDI-001 真实 router/runner 三项及反馈十二项通过。三项超时用例所在文件及 CI 配置在修复分支无差异。已在同一 PR 合并测试 SHA 完整发起 attempt 2。 [第一次失败分片](https://github.com/zhgqwx-del/agent-service/actions/runs/45928842657/job/140276492735) · [PR 重跑](https://github.com/zhgqwx-del/agent-service/actions/runs/45928842657/attempts/2)

Attempt 2 的接管实际执行一项并通过，耗时 39.211 秒，三次模型请求和一次工具副作用。此轮分片产物绑定同一 PR 测试合并 SHA，确认新增审批竞态回归所在套件 12 项、DIANDI-001 纵向 3 项及反馈 12 项通过。总门禁仍失败，分片 3 中三个既有 MySQL 用例触发 30 秒超时，涉及会话权限两条、租户遥测一条。两轮失败用例不同，已在原候选上启动 attempt 3。 [第二次真实接管](https://github.com/zhgqwx-del/agent-service/actions/runs/45928842657/job/140305042612) · [第二次失败分片](https://github.com/zhgqwx-del/agent-service/actions/runs/45928842657/job/140305041923) · [第三次 CI](https://github.com/zhgqwx-del/agent-service/actions/runs/45928842657/attempts/3)

对两轮报告中的六条超时用例按原预算做定向复验，本地独立 MySQL 8.0.46 上六项均通过，单项耗时 9.15 至 11.07 秒。证据绑定修复提交；Linux CI 仍需完整远端证据。 [六条超时用例本地复验](evidence/run-a5e08107a938.json)

Attempt 3 的镜像、历史迁移、完整运行时和主测试分片 2 通过。主测试分片 1 的既有 `erasure-worker.mysql.test.ts` 在 `afterAll` 关闭 MySQL 夹具时发现应用库仍有一个元数据锁，归属清理检查报 `MysqlRuntimeFixtureError`。该分片报告 2,783 项通过与 19 项跳过。 [第三次分片 1 失败](https://github.com/zhgqwx-del/agent-service/actions/runs/45928842657/job/140332273129)

Attempt 3 真实接管实际执行一项并通过，耗时 38.5 秒，工具副作用一次。本地独立 MySQL 8.0.46 对照复跑完整用户擦除套件，七项通过并正常结束。 [第三次真实接管](https://github.com/zhgqwx-del/agent-service/actions/runs/45928842657/job/140332273115) · [用户擦除本地诊断](evidence/run-2e3dd3dc75b6.json)

Attempt 3 于 2026-11-26 22:45 PST 结束。主测试分片 2、3 通过。下载的三个原始报告均绑定 `ff4fc4de51195567f551a71dca19a70147140c49`，合计 8,800 项断言通过、88 项跳过。新增审批回归所在套件 12 项、DIANDI-001 的纵向 3 项及反馈 12 项全部通过。分片 1 中用户擦除的七条断言通过，套件退出失败来自 `afterAll` 的 MySQL 元数据锁清理检查。覆盖率聚合和总门禁随之失败。 [第三次分片 3](https://github.com/zhgqwx-del/agent-service/actions/runs/45928842657/job/140332273091) · [第三次总门禁](https://github.com/zhgqwx-del/agent-service/actions/runs/45928842657/job/140355633276)

修复 PR #2 保持开放，Agent `main` 仍为 `771c0b8`。剩余合入门禁是受测候选完整 CI 通过，当前最后阻塞是用户擦除套件的 MySQL 夹具清理。Memory `main` 为 `be6acd0`，AC08 及必需规则已复核。DIANDI-001 的既有 9 条验收证据仍有效，其正式收尾及回填等待 Agent 主干完整 CI。 [修复 PR](https://github.com/zhgqwx-del/agent-service/pull/2) · [Memory 主干 AC08](https://github.com/zhgqwx-del/mem-you-service/actions/runs/45850404774)

## MySQL 夹具清理复现与修复

隔离 MySQL 8.0.26（macOS arm64）上控制一致性快照释放时机，重现应用连接与事务计数为 0、元数据锁计数为 1 的收尾失败。锁是 `thread/innodb/srv_worker_thread` 在异步清理旧行版本时持有的 `TABLE / SHARED / EXPLICIT / GRANTED` 锁，无 `PROCESSLIST_ID`，随后自行归零。旧版拒绝清理，七项擦除断言仍全部通过。远端历史日志只有锁计数，未记录其持有者。 [原远端失败](https://github.com/zhgqwx-del/agent-service/actions/runs/45928842657/job/140332273129) · [仓内复现记录](../../work/AGENT-CI-001/agent-service/changes/004-subagent-takeover-ci/verification.md#用户擦除套件的-mysql-元数据锁)

另一次受控采样只保留七个擦除用例自身产生的旧行版本。12 轮均完成清理，10 轮在关闭阶段捕获同类锁。实际表包括 `erasure_requests`、`sessions`、`subject_lifecycle` 和 `lifecycle_outbox`，持有者分别出现 `thread/innodb/srv_purge_thread` 与 `thread/innodb/srv_worker_thread`。

三项新增回归先失败后通过。修复只在纯 InnoDB purge 锁仍存在时短时复查，要求所有锁归零才继续清理，对混合锁、未知锁或到期未清空仍保留资源。真实复播采到锁数 `1 → 1 → 2 → 0` 后通过。准确提交 `df153c1a27b665e75b4529199fb8ff92c0d9803f` 上，Host 与夹具单元套件 62 项、隔离 MySQL 擦除和真实进程接管共 8 项通过。额外通过夹具规定套件、类型检查及凭据扫描。 [单元回执](evidence/run-caca10e172b2.json) · [定向实跑回执](evidence/run-03a5e2a2f552.json)

修复已推送至 PR #2，测试合并 SHA 为 `a0f2569bf39dce2ec2295f29ce8588e606057b88`，该测试提交的父提交和文件树已核对。完整远端 CI `45956642213` 的 attempt 1 在 2026-11-27 00:35 PST 结束。真实运行时、历史迁移和主测试分片 1、2 通过，原失败的用户擦除套件七项及清理通过。 [擦除分片](https://github.com/zhgqwx-del/agent-service/actions/runs/45956642213/job/140364540712)

分片 3 的会话权限第二连接池复核和租户遥测末叶回滚两条既有用例触发 30 秒超时，分片 2,654 项通过、9 项跳过。原始产物绑定上述测试合并 SHA、同一 run 和 attempt 1。两条超时按原时限在隔离 MySQL 8.0.26 上定向通过，耗时 8.174 秒和 9.782 秒。总门禁失败，已在同 SHA 上完整重跑 attempt 2。之前的成功分片与超时均保留为诊断证据。 [失败分片](https://github.com/zhgqwx-del/agent-service/actions/runs/45956642213/job/140364540722) · [总门禁](https://github.com/zhgqwx-del/agent-service/actions/runs/45956642213/job/140397274339) · [本地复跑回执](evidence/run-7593b9c089a7.json) · [完整重跑](https://github.com/zhgqwx-del/agent-service/actions/runs/45956642213/attempts/2)

Attempt 2 的分片 1 报告绑定同一测试合并 SHA。擦除七项及清理再次通过，另有会话删除一项、遥测应用捕获四项达到 30 秒。遥测阶段日志显示两项只记录到夹具创建，两项分别在约 25 秒和 29 秒进入测试主体，最终完成时间超过 31 秒。尚无网络故障证据。隔离 MySQL 8.0.26 按原时限定向复跑五项，耗时 8.152 至 9.198 秒，全部通过。 [第二轮失败分片](https://github.com/zhgqwx-del/agent-service/actions/runs/45956642213/job/140398575903) · [五项定向回执](evidence/run-6afe5ebbf92d.json)

Attempt 2 在 2026-11-27 02:06 PST 结束。分片 3 又有两项达到 30 秒，分别是前一轮也失败的会话权限第二连接池复核，以及租户遥测并发准入。该分片的 DIANDI-001 纵向三项与反馈十二项通过。总门禁失败，原候选进入 attempt 3 完整重跑。 [第二轮分片 3](https://github.com/zhgqwx-del/agent-service/actions/runs/45956642213/job/140398576055) · [第二轮总门禁](https://github.com/zhgqwx-del/agent-service/actions/runs/45956642213/job/140438371310) · [第三轮完整重跑](https://github.com/zhgqwx-del/agent-service/actions/runs/45956642213/attempts/3)

对重复超时的第二连接池用例，在同一隔离 MySQL 上交替使用修复前后的关闭实现，各跑两次。四次均通过。夹具准备耗时 6.9 至 7.6 秒，`runtime.close` 为 7 至 8 毫秒。该本地对照未复现远端超时。租户遥测并发准入同环境定向通过，耗时 8.485 秒。 [并发准入复跑回执](evidence/run-b8c3b1ea8f18.json)

Attempt 3 分片 1 的原始报告再次确认擦除七项及清理通过。一条不同的遥测用例达到 30 秒。阶段日志记录准备到 `fixture_connect_apply` 时已耗时 24.326 秒，26.357 秒进入主体，全部清理到 30.421 秒完成。本地按原时限定向通过，耗时 9.390 秒。 [第三轮分片 1](https://github.com/zhgqwx-del/agent-service/actions/runs/45956642213/job/140439400533) · [定向回执](evidence/run-0b3f20afdead.json)

Attempt 3 于 2026-11-27 03:16 PST 结束。分片 2、3、完整运行时、历史迁移和镜像均通过。分片 3 的 2,656 项断言均通过，含 DIANDI-001 纵向三项和反馈十二项。总门禁失败来自分片 1 的单条 30 秒超时。三轮中用户擦除清理均通过。PR #2 仍开放，Agent `main` 仍为 `771c0b8`，未启动主干验收或回填 DIANDI-001 的正式结论。 [第三轮分片 3](https://github.com/zhgqwx-del/agent-service/actions/runs/45956642213/job/140439400461) · [第三轮总门禁](https://github.com/zhgqwx-del/agent-service/actions/runs/45956642213/job/140471877596) · [PR #2](https://github.com/zhgqwx-del/agent-service/pull/2)

三份同 run、attempt、SHA 的原始报告共有 460 个互不重叠的套件。按报告套件时间累计，三个分片约为 42、28、63 分钟。用同一批耗时离线模拟重新平衡三个分片，最重分片约 44 分钟，未计运行器、制品和聚合开销。此次完整运行时作业约 52 分钟，仍属于总门禁关键路径。超时仍是失败，网络故障按失败或未取证核查，其他轮次的通过仅作诊断。流程和时限未调整。

## 遥测单项时限和三分片平衡

按需求方确认，只对日志中 30.421 秒完成的遥测 `a03` 使用 45 秒。用户擦除的清理检查和现有门禁继续执行。Vitest 在完整发现集合上按 78 个耗时至少五秒的样本排序，其余文件以一秒估算。完整发现仍为 460 个文件，三个分片分别为 154、151、155 个文件。回放实测耗时分别为 44.14、44.22、44.32 分钟。收集和聚合同时核对每个分片的精确文件集合。

最终提交 `bc6883a721571f755f2915b9e4802a32b4078e6d` 上，分片证明、审批接管和夹具单元 127 项通过，隔离 MySQL 遥测 12 项和用户擦除 7 项通过。`a03` 耗时 9.478 秒。原生分片冒烟运行并合并六个定向套件、486 个断言。仓内五个规定 CI 套件共 472 项通过。修复已推送至 PR #2，等待完整候选及主干 CI。 [单元回执](evidence/run-1cda5692af5d.json) · [MySQL 回执](evidence/run-2113509155d7.json) · [PR #2](https://github.com/zhgqwx-del/agent-service/pull/2)

PR 的测试合并 SHA 为 `2062d3681095704cf93ea00428ce3bd7ec62f846`，父提交分别是原主干与最终提交，文件树与最终提交一致。新 CI attempt 1 的运行时集群用例「新 runner 接管并标记遗留活动 turn」在迁移准备阶段触发已有 25 秒本地准备计时器，日志为 `schema-migrate-rejected`，用例主体尚未进入。按原时限在隔离 MySQL 8.0.26 和 Redis 定向运行，通过，耗时 16.268 秒。 [运行时作业](https://github.com/zhgqwx-del/agent-service/actions/runs/45991974507/job/140481774528) · [定向复跑回执](evidence/run-972919bc5b5e.json)

Attempt 1 于 2026-11-27 04:49 PST 完成，总门禁失败。从三份原始报告核对候选 SHA、run、attempt 和逐片精确文件归属，三片实际测试文件为 154、151、155 个。套件时间累计为 51.59、63.65、56.92 分钟。`a03` 在分片 1 以 26.54 秒通过，遥测应用捕获 12 项和擦除 7 项均通过。分片 1 的另一条遥测检查点超时，分片 2 的会话权限与租户遥测共 20 项触发已有时限，分片 3 的 H5 恢复因临时目录清理 `ENOTEMPTY` 失败。分片 3 的 DIANDI-001 纵向三项和反馈十二项通过。定向复跑的遥测检查点和 H5 恢复分别以 8.782 秒和 31.096 秒通过。原候选已进入 attempt 2 完整重跑。 [首次运行](https://github.com/zhgqwx-del/agent-service/actions/runs/45991974507/attempts/1) · [检查点回执](evidence/run-77d116e1a250.json) · [H5 回执](evidence/run-3d9be09f04e9.json) · [完整重跑](https://github.com/zhgqwx-del/agent-service/actions/runs/45991974507/attempts/2)

Attempt 2 真实子 Agent 接管通过，运行时中两条其他接管用例在 `authority-activate-rejected` 阶段碰到已有 25 秒 MySQL 准备限时，尚未进入各自的故障注入场景。按原限时使用隔离数据库定向验证，完整接管套件七项通过。另对第一轮分片 2 的三个 MySQL 套件开启原生覆盖率定向复跑，32 项通过。 [重跑运行时作业](https://github.com/zhgqwx-del/agent-service/actions/runs/45991974507/job/140515957414) · [接管回执](evidence/run-652e06420ba3.json) · [三套件回执](evidence/run-37af59191cd0.json)

Attempt 2 于 2026-11-27 05:58 PST 完成。三片原始报告再次精确匹配 154、151、155 个文件，同一候选上共有 8,801 项通过、88 项跳过、4 项失败。`a03` 以 23.85 秒通过，擦除七项及清理通过。失败为遥测 `a01`、另一条遥测生命周期用例、DIANDI-001 的首次 POST 对账用例触发原有 30 秒时限，以及还原命令收到 SIGTERM 后的进程组退出断言。`a01` 阶段日志记录 26.839 秒进入主体、30.418 秒完成清理。首次 POST 对账在本地实际 router/runner 上定向通过，耗时 7.695 秒，其所在套件三项全部通过。还原命令信号套件两项定向通过。 [分片 1](https://github.com/zhgqwx-del/agent-service/actions/runs/45991974507/job/140515958010) · [分片 2](https://github.com/zhgqwx-del/agent-service/actions/runs/45991974507/job/140515958009) · [分片 3](https://github.com/zhgqwx-del/agent-service/actions/runs/45991974507/job/140515957948) · [对账回执](evidence/run-be2d7c25319e.json) · [信号回执](evidence/run-186a1bffa188.json)

历史迁移分片 2、3 共五项出现已有用例时限或清理查询超时。按原有历史迁移配置和时限定向复跑，五项均通过。完整 PR 门禁连续两轮失败，PR #2 仍开放，Agent `main` 仍为 `771c0b8`。此次授权范围的具名时限和三个分片改动已提交推送，其余门禁失败仍需单独定位。 [第二轮总门禁](https://github.com/zhgqwx-del/agent-service/actions/runs/45991974507/job/140548659057) · [历史迁移分片 2 回执](evidence/run-a52b0b0d2898.json) · [历史迁移分片 3 回执](evidence/run-582b68c9b0af.json)

## 独立跟踪与当前状态

2026-11-27，需求方批准 DIANDI-001 按一次性 CI 例外结案，Agent 主干 CI 的失败结果照实保留。PR #2 维持开放，候选为 `bc6883a721571f755f2915b9e4802a32b4078e6d`。AGENT-CI-001 继续独立跟踪 PR 候选和 Agent 主干完整 CI，AC03 与 AC04 仍待最终通过证据。按需求方指示，当前暂停全量 CI 重跑。 [DIANDI-001 结案记录](../DIANDI-001/delivery.md#按-ci-例外正式收尾) · [PR #2](https://github.com/zhgqwx-del/agent-service/pull/2) · [最后一轮完整 CI](https://github.com/zhgqwx-del/agent-service/actions/runs/45991974507/attempts/2)
