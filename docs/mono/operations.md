# 联调与发布

## 基线和核验

2026-11-24 从两个原仓的本地 `main` 固定快照。两个工作区都干净，与本地缓存的 `origin/main` 一致，前后差异均为 0/0。此次未向 GitHub 刷新远端。

| 原仓目录（相对于 diandi） | Mono 检出 | 固定 SHA | STDD |
| --- | --- | --- | --- |
| `../agent-service` | `repos/agent-service` | `f98896a065ba22df077d62a7969444e7ec660b8e` | v1.5.0 |
| `../mem-you-service` | `repos/mem-you-service` | `496dac7183f15ab4858b1a94db091dafd27868d1` | v1.5.0 |
| `../record_client` | `repos/record_client` | `4ea173355a1ce4135113c5c7070f3ca6191ee722` | 尚未配置 |

2026-12-15 从 `record_client` 的本地 `main` 接入，登记提交与缓存的 `origin/main` 一致，并在 GitHub 核实了该提交。后续任务默认以远端 `main` 为目标。临时工作区使用本地副本验证了 `bootstrap` 恢复固定基线、`new --worktrees` 创建客户端工作树以及 `status` 识别该工作树和提交。

在 Mono 根目录运行 `python3 -B scripts/mono.py repos` 核对登记，用 `git -C repos/<项目> rev-parse HEAD` 核对当前检出。各独立检出使用分离 HEAD，`origin` 指向各自 GitHub 仓库。临时副本验证了 Agent 和 Memory 的任务工作树创建、Agent 仓内变更脚手架、记忆仓已有变更关联，以及 `status` 对两仓 STDD 入口的发现。

## agent-service 启动

- **已登记的本机体验环境**。在该环境所属的原 checkout 执行 `pnpm experience:up`，沿用其 launch 配置与 OWNER，详见 [H5 操作说明](../../repos/agent-service/docs/operations/chat-h5.md) 和 [当前运行证据](../../repos/agent-service/docs/PROGRESS.md)。Mono 检出是独立源码副本，本机私有配置和运行数据留在原环境。
- **新建独占本地环境**。在 `repos/agent-service` 使用 Node.js 24、pnpm 12.5.1，执行 `pnpm install --frozen-lockfile`。准备 MySQL 8、已验证的 Redis、持久 Blob 目录和受保护的角色配置。按 [schema、metadata、权限与 first-admin](../../repos/agent-service/docs/operations/schema-bootstrap.md) 准备运行身份。普通启动校验 schema。两个角色的显式配置及全新 state 目录按 [开发运行手册](../../repos/agent-service/docs/operations/development-and-ci-guide.md) 准备。

已完成独占环境初始化后，可在 Agent 仓内用前台模式启动。以下路径均为占位符。

```sh
scripts/local-service.sh --external-infra run \
  --runner-env /ABS/private/runner.env.json \
  --router-env /ABS/private/router.env.json \
  --state-dir /ABS/private/new-runtime-state
```

分别检查 router 和 runner 的 `/readyz`，业务接口通过 router 验证鉴权和读写。外部基础设施模式使用前台日志和本次 state。已登记环境根据实际 OWNER 与原仓私有 `.local-run` 核对状态和日志。

## RecordService 和 Memory 候选入口

以下命令位于 DIANDI-001 的 `mem-you-service` 任务工作树。固定基线检出用于对比。使用 Node.js 24、pnpm 12.5.1 和专用 PostgreSQL 17。RecordService 和 Memory 分库、分运行角色，合成账号经本地签名发行器验证。

| 组件 | 候选入口 |
| --- | --- |
| Memory | `pnpm run db:migrate` 后用 `pnpm run start` 启动。迁移和服务各自设置 `MEMORY_DATABASE_URL` 与 `MEMORY_DB_SCHEMA`。 |
| 产品 RecordService | `pnpm run record:db:migrate`，用对应运行角色执行 `pnpm run record:start` 和 `pnpm run record:outbox`。配置包括产品签名验证、注册流及受限 importer。 |
| RecordService 门禁 | `pnpm run typecheck`、`pnpm run test:record:unit` 和 `pnpm run test:record:contract`。契约套件从 `RECORD_TEST_DATABASE_URL` 取得专用 PostgreSQL 17 管理连接，自建并清理可丢弃数据库和角色。 |

[角色配置与启动](../../work/DIANDI-001/mem-you-service/changes/001-first-slice/record-service-design.md#启动和运行身份) · [AC08 复跑条件](../../work/DIANDI-001/mem-you-service/changes/001-first-slice/test-plan.md#ac08-产品侧验收与-ci)

## DIANDI-002 本机试用和联调

在独立配置和数据库上准备 RecordService 002 兼容迁移、合成账号、本机 FakeVendor 与真实 router/runner。H5 用独立的私有 `--record-config` 配置产品账号。两仓候选相邻时，从 Agent 候选执行 `pnpm run test:diandi-002`，使用专用回环 MySQL、Redis 和 PostgreSQL。该命令覆盖 H5 与真实三服务。 [启用说明](../../work/DIANDI-002/agent-service/docs/operations/chat-h5.md#点滴记录本机合成账号) · [复跑条件](../../tasks/DIANDI-002/plan.md#复跑)

## 测试入口与数据

| 仓库 | 执行入口 | 范围和前提 |
| --- | --- | --- |
| `agent-service` | `pnpm test:record-assistant-reference` | SDK 内存参考集成，面向记录助手 |
| `agent-service` | `pnpm test:record-assistant-reference-mysql` | runner/MySQL 参考集成，需要仓内规定的隔离测试资源 |
| `agent-service` | `pnpm typecheck`、`pnpm test:<专项>` | 按实际变更选取检查。完整门禁及所需资源见 [开发与 CI](../../repos/agent-service/docs/operations/development-and-ci-guide.md)，入口包括 `scripts/local-service.sh verify` 和相关 `verify-s3` |
| `mem-you-service` | `python3 -B scripts/check_traceability.py` | STDD 脚手架静态检查。本次执行退出码 0，报告 0 specs、0 requirements、0 scenarios。现行业务合同维护在 `docs/spec-v1/` |
| `mem-you-service` | `pnpm run test:contract`（DIANDI-001 工作树） | Memory D1 HTTP 回归需隔离 PostgreSQL 17 和 Agent 假 RecordService。同工单工作树默认相邻，独立检出可用 `MEMORY_RECORD_FIXTURE` 指向匹配夹具。 [首段验收](../../work/DIANDI-001/mem-you-service/changes/001-first-slice/verification.md) |
| `record_client` | 当前基线只有方案文档，暂无启动或测试命令 | iOS 技术试跑计划使用 Xcode、签名、合成测试账号和真机可访问的受控 RecordService 入口。 [iOS 验收用例](../../repos/record_client/docs/ios-interaction.md#可验收用例) |

用合成记录、测试账号和确定性 fixture 验证含隐私的数据流。Agent 参考示例的定向测试可从仓内测试文件复查。需要无费用的 HTTP/SSE 体验时，使用 [HTTP 使用手册](../../repos/agent-service/docs/operations/http-experience.md) 的本地 fixture。联调回执仅保留版本、断言和脱敏结果。

联合验收绑定两仓实际候选及合同场景。已实测的产品回执、Agent 纵向反馈和 Memory 应用见 DIANDI-001。宿主清理和最终产品身份另按后续接入验收。 [当前交接](../../tasks/DIANDI-001/delivery.md)

## 发布和恢复

各仓沿用自己的评审与 Git 流程，记录候选版本、真实合入目标和各自测试。DIANDI-001 两个 PR 可并行校验，推荐先合入 Agent 夹具，便于 Memory 的旧回归从已合入版本取依赖。新的产品授权 CI 自包含。 [远端 CI 与合入门禁](../../tasks/DIANDI-001/delivery.md#远端-ci-与合入门禁)

Agent 已登记实例由其 OWNER 管理。独占前台实例由本次运行的操作员通过 Ctrl-C 或 TERM 请求退出，并确认进程实际结清，外部数据继续保留。升级、迁移和恢复从 [Agent 运维手册](../../repos/agent-service/docs/operations/local-and-deployment.md) 进入。MemoryService 的设计恢复约束见 [验收合同第 8 节](../../repos/mem-you-service/docs/spec-v1/04-evaluation-and-acceptance.md)。
