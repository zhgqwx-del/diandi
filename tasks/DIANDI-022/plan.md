# 本机交付实施计划

## 影响范围

沿用已验收 Agent `2956d6dc16161e474e402ceeda39bf56efceea67` 和 Memory `68760ec9b7288a3aead6632a8ca8456531bb8dba`。打包从提交对象导出，业务工作树不需要新分支。 [项目锁定记录](projects.json)

## 实施与验证

- AC01 `package-release.py` 从两个提交导出源码，用锁定依赖离线构建 Agent 制品。归档附文件清单及 SHA-256。`diandi-local.py init` 创建专用三库目录并用实际仓内迁移初始化，启动后分别观察两个 PostgreSQL 逻辑库和 Agent MySQL 权限。
- AC02 `verify-product` 经真实 H5 代理、RecordService、Agent、Memory 和 Outbox 检查两账号与当前来源，覆盖幂等、确切更正、清理 ACK 和厂商派发边界。第二个全新实例用 Chrome、Vite 和 Playwright 验证真实 H5 保存操作。
- AC03 验收代理只在明确选中的合成请求上模拟送达失败，记录来源标识及转发状态。关闭完整栈并用同一目录启动后，比对两个受控条目的发送次数、无关对照、原生精确取证及产品回执。核对 MySQL 和 PostgreSQL 为原实例，Redis 为重新启动且有本机持久文件。
- AC04 使用交付包自带的 `check`、`init`、`up`、`status`、`logs`、`verify-product` 和 `verify-native`，按手册从两个路径解包。所有验收回执留在当前 Mono 任务。 [一页手册](manual.md)
