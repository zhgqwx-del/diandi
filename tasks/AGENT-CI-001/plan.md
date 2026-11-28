# 实施与验收

- 从刷新后的 Agent `origin/main` 提交 `771c0b8f1ad329e6b98e504bf87f478ec33b6b9e` 创建 `codex/agent-ci-001`，合入目标为 `main`。仓内 STDD 变更为 `004-subagent-takeover-ci`。
- 核对 cluster 失败阶段。现有断言在 root 进程故障注入前的首次子审批 POST 报 409。用阻塞事件发布的确定性 Host 用例控制数据库记录已提交、发布尚未完成的顺序。
- 若旧实现复现相同 HTTP 错误语义，修复审批等待器与记录可见性的顺序。保留租约、审批期限和只派发一次的断言。运行回归、仓内定向套件和真实进程接管。
- 以最终候选运行完整 GitHub Actions CI。合入后核对真实主干提交的完整 CI 与 Memory 门禁，再回填 DIANDI-001。
