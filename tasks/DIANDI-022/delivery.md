# DIANDI-022 本机首版交付

交付使用 DIANDI-021 已验收的 `agent-service@2956d6dc16161e474e402ceeda39bf56efceea67` 和 `mem-you-service@68760ec9b7288a3aead6632a8ca8456531bb8dba`。适用 macOS ARM64。归档含源码、编译后的 Agent、仓内迁移、锁定 Node 依赖、独立运行入口和 FakeVendor。运行凭据和数据由 `init` 生成在私有实例目录。 [项目锁定记录](projects.json) · [一页启动、日志和恢复手册](manual.md)

| 制品 | 大小 | 校验 |
| --- | ---: | --- |
| `diandi-022-darwin-arm64.tar.gz` | 73,578,885 字节 | [SHA-256 校验文件](artifacts/diandi-022-darwin-arm64.tar.gz.sha256) |

原始签收归档保留在本机 `tasks/DIANDI-022/artifacts/`。仓库保存同名校验文件，供持有归档的验收人员按手册复核。归档的 SHA-256 为 `ad767518c94e152adedcd582ecfd077767e88664154a3aaee3c9e3c2bf388c58`。解包校验覆盖 24,713 个文件和链接。目标机器需已有 Python 3.12、Node.js 24、PostgreSQL 17、MySQL 8 和 Redis。解包后的启动使用已打包的依赖，不运行包安装命令。

## 部署与恢复使用方式

按手册执行校验、初始化和前台启动。`up` 持有一个独占实例锁，并运行专用三库、实际 Memory API 和有序导入进程、Agent Router/Runner、RecordService、Outbox、两个 H5 入口及 FakeVendor。命令退出时逆序关闭本轮进程，状态与组件日志保存在实例内。完整停启沿用同一份本机数据和控制日志。 [手册](manual.md) · [运行和验收计划](plan.md)

最终归档首次启动时宿主进入空闲休眠，H5 验收超时。该次执行用于诊断，原始电源日志保留在本机。完整复跑使用同一归档和全新目录，仅在复跑期间临时防止空闲休眠。 [首次回执](evidence/run-9ec4f68b25f5.json)

## 提交版实跑结果

| 判据 | 结果 |
| --- | --- |
| AC01 空环境部署 | 同一归档从两个独立路径解包。两个 PostgreSQL、MySQL 和 Redis 的实例身份分别不同，均启动实际服务。实际执行 Memory 001–011、RecordService 001–004、Agent MySQL 迁移和运行权限初始化。 |
| AC02 产品接口 | 两账号 H5 仅保存、回执幂等及本人历史反馈通过，跨账号读为 404。体重由 v1 更正到 v2，确切回顾只使用 v2。仅保存零模型派发，两次历史反馈和一次体重回顾经 FakeVendor。第二份新实例的 Chrome／Vite／Playwright 保存返回 200，页面错误为零。 |
| AC03 持久失效 | 删除和撤权执行后宿主分别完成 2 和 1 个清理确认，原回执保留。全栈停启后 PostgreSQL 与 MySQL 维持原实例身份，Redis 从 AOF 重新加载。两条受控原生旧消息零新增发送尝试，一条无关待投消息恢复投递。原生更正 v2 仍可取证，v1 返回 409。 |
| AC04 手册和退出 | 实跑校验、初始化、启动、状态、日志和恢复命令。篡改的独立解包文件校验被拒，复原后通过。两个测试实例已正常退出，20 个监听端口均关闭。 |

本轮完整复跑耗时 66.25 秒，宿主零休眠事件。Mono 已核对全部判据和对应的提交。 [正式回执](evidence/run-d17a75aece19.json) · [制品与停启校验](evidence/final-package-check.json) · [H5 截图](evidence/fresh-install-h5.png)

## 人工签收

2026-12-10（太平洋时间），需求方在本机体验并确认签收 `2956d6d` 与 `68760ec` 对应的交付归档。用户复跑确认回执可读、失效正文零返回、两条受控原生旧消息零新增发送尝试，以及一条无关待投消息恢复投递。人工签收状态已登记为 `approved`。 [人工回执](evidence/human-signoff.json) · [Mono 验收记录](verification.json)

## 各仓合入状态

2026-12-14（太平洋时间），DIANDI-023 在整合 Agent 主线后，重新验证了两仓候选的空库迁移、H5/API、删除、撤权、更正和重启零补投。两个受测候选依次通过标准 PR 合入各自的 `main`。本页人工签收仍绑定原归档与上节的签收提交。 [复验与合入交接](../DIANDI-023/delivery.md#各仓合入状态)

本次签收使用 macOS ARM64 和 FakeVendor。真实身份、真实模型及物理故障域留待上线验收。
