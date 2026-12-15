# 仓库清单

此页由 mono.json 生成。系统约定和决定见 system.md 与 decisions.md。

## agent-service

- 职责为 通用 Agent Harness。提供 router/runner、会话与 turn、模型及工具执行、持久结果和 HTTP/SSE。，负责人为 待分配。
- 入口为 repos/agent-service，模式为 clone。
- 登记时的基线为 f98896a065ba22df077d62a7969444e7ec660b8e，引用为 f98896a065ba22df077d62a7969444e7ec660b8e。
- STDD 项目入口为 docs/stdd/project.md，在对应业务仓库内读取。
- 启动命令为 已登记的原 checkout 用 `pnpm experience:up`；新独立环境见联调手册。
- 仓内测试命令为 记录助手示例 `pnpm test:record-assistant-reference`；完整门禁见联调手册。

## mem-you-service

- 职责为 独立记忆服务（设计阶段）。规划授权来源镜像、带来源和版本的记忆、召回取证及失效生命周期。，负责人为 待分配。
- 入口为 repos/mem-you-service，模式为 clone。
- 登记时的基线为 496dac7183f15ab4858b1a94db091dafd27868d1，引用为 496dac7183f15ab4858b1a94db091dafd27868d1。
- STDD 项目入口为 docs/stdd/project.md，在对应业务仓库内读取。
- 启动命令为 独立服务尚无可运行工程或启动命令。
- 仓内测试命令为 `python3 -B scripts/check_traceability.py`（STDD 脚手架静态检查）；运行合同测试待实现。

## record_client

- 职责为 点滴客户端（设计阶段），维护产品方案和 iOS 交互设计，负责人为 待分配。
- 入口为 repos/record_client，模式为 clone。
- 登记时的基线为 4ea173355a1ce4135113c5c7070f3ca6191ee722，引用为 4ea173355a1ce4135113c5c7070f3ca6191ee722。
- 新任务目标分支为 main。
