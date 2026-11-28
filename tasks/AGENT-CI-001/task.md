# AGENT-CI-001 修复子 Agent 接管 CI 失败

从 agent-service 最新 origin/main 建立独立工作树，复现子 Agent 接管测试出现的 HTTP 409，定位并修复原因。完整主干 CI 通过后回填 DIANDI-001 交付。

负责人为 待分配。

## 共享契约

在独占 MySQL、Redis 和真实 router/runner 进程上复现 root owner 失联后的接管。保持子执行写入、原租约边界和重放断言，使用 FakeVendor。

## 验收判据

以 task.json 中的 acceptance 为结构化记录。每条包含初始状态、动作和预期，未确定的规则在此补全并同步该记录。

## 待决问题

核对接口兼容、错误处理、数据权限、测试数据和成功判定。
