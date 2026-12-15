# DIANDI-023 首版双仓主线整合交接

## 本机复验

2026-12-14（太平洋时间）在 macOS ARM64 锁定 Agent `cb4d22528c42f8dbcf95f11e44adeb1e06672fde` 与 Memory `68760ec9b7288a3aead6632a8ca8456531bb8dba` 完成复验。复验归档的 SHA-256 为 `9e855361194641cdf47a9382e509ef3aa9fe3826eace1ebf3d087be5461f6f89`。DIANDI-022 的原签收包已重新通过摘要校验，人工签收仍绑定原归档与原两仓提交。 [锁定候选](candidates.json) · [原包签收](../DIANDI-022/delivery.md#人工签收)

两套独立空库分别以 PostgreSQL 17.12、MySQL 8.0.46 和 Redis 8.10.3 完成初始化、迁移和服务启动。真实 H5、产品 API 及 Chrome、Vite、Playwright 验证了保存、幂等回执、本人授权回顾、体重更正取证和跨账号拒绝。仅保存零模型调用，两次授权回顾和一次当前体重回顾由 FakeVendor 完成。原生删除、撤权和更正通过。完整停启后，两条受控旧消息零补投，旧正文零交付，一条无关待投消息正常送达，当前体重版本仍为 2。 [Mono 验收](verification.json) · [执行回执](evidence/run-504cfd887106.json) · [结构化证据](evidence/diandi023-revalidation-4sxsl5o9/local-release-proof.json) · [H5 截图](evidence/diandi023-revalidation-4sxsl5o9/fresh-install-h5.png)

| 仓内复验 | 结果 | 证据 |
| --- | --- | --- |
| Agent 主测试 | 446 个文件、8,858 项通过。仓内 profile 配置跳过 88 项。语句、分支、函数、行覆盖率分别为 82.45%、79.05%、89.67%、85.63%，原阈值与必跑分组均通过。 | [主测试回执](evidence/run-46d3d5c07a3c.json) |
| Agent 历史迁移 | 新 MySQL 实例内 58 个文件、360 项全部通过，零跳过。 | [历史迁移回执](evidence/run-f63ad62f815c.json) |
| Agent 运行时与产物 | 真实进程集群 41 项与单列 T3g 滚动升级 4 项通过。SDK、应用 bundle、四个 one-shot 入口及两个 Darwin ARM64 VM 包的传输、解包、启动和契约校验通过。 | [运行时回执](evidence/run-aa6574f1aeca.json) |
| Agent S3 与备份 | 16 个文件、86 项通过，覆盖真实 MinIO、加密备份恢复、遥测与 Blob 迁移。源码及重建的 `dist` 两套 Runner/Router 装配冒烟均通过。 | [S3 复跑回执](evidence/run-71c8230745c2.json) |
| Memory | 签收提交 `68760ec` 的 DIANDI-021 本机仓内验证共 44 项通过，重新配对后的 Memory 工作树摘要与签收时一致。 | [Memory 本机回执](../DIANDI-021/evidence/run-b7a87ff48d60.json) |

首轮主测试有 8,833 项通过，`0054` 只读 JSON 诊断套件的初始化拒绝包装器给出的库名。改用与 GitHub 主测试及历史迁移一致的私有库名后，诊断用例 25/25 通过，并在同一业务提交上完成表中的整轮复跑。首轮 S3 的 10 项 Blob 断言均通过，收尾 hook 在主机空闲休眠时段超时。保持主机唤醒后，使用全新的私有 MySQL、Redis 和 MinIO，按原时限完成整轮 S3 复跑。 [首轮主测试](evidence/run-d9fe39b4611b.json) · [诊断复跑](evidence/run-38647c0c2cb7.json) · [首轮 S3](evidence/run-824f4497f983.json)

## MySQL 夹具清理

合入准备期间，旧候选的 GitHub 测试先后发现本机取证路由在默认 Runner 中注册、环境恢复夹具过早删除临时目录，以及共享 MySQL 冷库准备超时。Agent 将路由注册置于本机适配器开关下，在删除目录前等待进程台账写入，并按实际耗时重分配测试文件。旧候选的最后一次 GitHub 运行中，旧墓碑补偿用例结束时检测到一条应用库元数据锁，原夹具停止清理并保留测试库。该记录只有锁计数。 [OpenAPI 作业](https://github.com/zhgqwx-del/agent-service/actions/runs/48708075660/job/149724180839) · [环境恢复作业](https://github.com/zhgqwx-del/agent-service/actions/runs/48721216756/job/149804315448) · [元数据锁失败作业](https://github.com/zhgqwx-del/agent-service/actions/runs/49268260332/job/151579533331)

在本机 Oracle MySQL 8.0.26 Darwin ARM64 的私有回环实例中，第 12 个旧墓碑用例复现清理失败。通过 Performance Schema 的 `OWNER_THREAD_ID` 定位到 InnoDB purge 后台线程 `thread/innodb/srv_worker_thread`。该样本线程 ID 为 42、类型为 `BACKGROUND`、客户端连接为空，持有 `legacy_tombstone_compensation_jobs` 表上的 `SHARED / EXPLICIT / GRANTED` 锁。 [同版本复现](evidence/run-7ac8bbfca9cb.json)

修复后的夹具仅在应用库所有锁都匹配上述后台模式时最多等待 250 毫秒。每次复核重新验证资源身份、两个库的连接、事务、元数据锁以及夹具账号连接。检查全部为零且仍在期限内才清理。未知或混合锁、非零连接、逾期归零及取消均保留数据库。提交前，修复文件通过旧墓碑补偿套件 13/13，持有元数据锁的真实前台事务也成功阻止清理。两份回执的工作树内容摘要均与最终 `cb4d225` 一致。 [旧墓碑补偿复跑](evidence/run-a53142482ab0.json) · [前台锁对照](evidence/run-754eff6d12cd.json)

## 各仓合入状态

| 业务仓 | 受测候选 | 目标基线 | PR 与状态 | 实际合入提交 |
| --- | --- | --- | --- | --- |
| `agent-service` | `cb4d225` | `main@b4d0a13` | [PR #4 已合入](https://github.com/zhgqwx-del/agent-service/pull/4) | `d4a56717a98672ab9c19f9fb5bfbc3175c99825f` |
| `mem-you-service` | `68760ec` | `main@59b8b96` | [PR #5 已合入](https://github.com/zhgqwx-del/mem-you-service/pull/5)，[必检 AC08](https://github.com/zhgqwx-del/mem-you-service/actions/runs/48708085136/attempts/1) 通过 | `24fd259e9c177b93eaacb92129165a04018a8d53` |

Agent 的 GitHub 预演为 `5653d7780007172f655c6ba2a25eb44dd2c1959d`，父提交为 `b4d0a13` 与 `cb4d225`，源码树为 `ba7ab43e11f7d21158916a26d63f8d838d64d70b`。Memory 的预演为 `def1c8eaf20eb3e5b6e84977cc0d5f79ca87183f`，父提交为 `59b8b96` 与 `68760ec`，源码树为 `ec91a4f200a72e1ebe13898e109fa3408b8b3c6d`。两仓各自的本机受测树、预演树及实际合入树均一致，实际合入提交的父提交与预演一致。

按需求方确认，以本机完整验收为 Agent 合入依据，2026-12-14 通过标准 PR 先合入 Agent，再合入 Memory。Memory 使用已通过的 `record-service-ac08`，耗时 41 秒。两个合并提交均未触发新的 GitHub CI。Memory `main` 保留 AC08 必检，Agent 的 PR 快检与按需全量 CI 在 AGENT-CI-002 单独完成。 [AC08 规则集](https://github.com/zhgqwx-del/mem-you-service/rules/28157562) · [Agent CI 交接](../AGENT-CI-002/delivery.md)

## 部署顺序与验收范围

运行环境先部署能消费 `source_revised` 的 Agent，再启用 Memory 011 迁移，随后核对启动门禁、宿主持久清理和 ACK。首版记录覆盖 macOS ARM64、本机合成身份和 FakeVendor。Linux x86_64、镜像与目标部署可为对应候选手动运行完整 CI。真实生产身份、模型和独立物理故障域需要在目标环境验证。 [签收包操作手册](../DIANDI-022/manual.md)
