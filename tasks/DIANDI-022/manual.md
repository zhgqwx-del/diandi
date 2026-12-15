# 点滴本机首版启动、日志和恢复

交付包固定 Agent `2956d6d`、Memory `68760ec`，含编译后的 Agent、两仓迁移、锁定的 Node 依赖和本机 FakeVendor。适用 macOS ARM64，已用 Python 3.12、Node.js 24、PostgreSQL 17、MySQL 8 和 Redis 验证。需要本机安装这些工具。使用包内生成的合成账号和测试数据，服务监听回环地址。

## 启动

在下载目录核对归档摘要后解包。`state` 选一个尚不存在的路径，父目录需已存在。

```sh
shasum -a 256 -c diandi-022-darwin-arm64.tar.gz.sha256
tar -xzf diandi-022-darwin-arm64.tar.gz
cd diandi-022
python3 diandi-local.py check
state="$HOME/diandi-022-demo"
python3 diandi-local.py --state "$state" init --pg-bin /path/to/postgresql-17/bin
python3 diandi-local.py --state "$state" up
```

如工具不在默认位置，`init` 支持 `--mysql-bin` 和 `--redis-bin`。`init` 创建实例数据目录和两套 PostgreSQL 逻辑库，按固定版本执行迁移。`up` 打印两个 H5 地址与 API 端点。在 H5 打开「点滴记录」即可保存饮水或请求历史反馈。体重的正式保存、更正和回顾经 RecordService API，原生声明及精确取证经 Agent API。

## 状态和日志

在另一个终端进入同一解包目录并使用同一个 `state`。

```sh
python3 diandi-local.py --state "$state" status
python3 diandi-local.py --state "$state" logs runner
python3 diandi-local.py --state "$state" logs memory
python3 diandi-local.py --state "$state" logs outbox
```

日志组件还包括 `router`、`record`、`h5`、`postgres`、`mysql`、`redis`。详细日志保存在 `state/logs/`。把运行配置、签名材料和数据库目录保存在该私有实例下。

## 停启和恢复

在 `up` 的终端按 Ctrl+C，确认 `status` 为 `stopped`。使用相同的包、相同 `state` 再执行 `up`。它会重新签发本机 H5 身份并打开原数据库和控制日志。端口占用或启动失败时先查看对应日志，保留整个 `state`。需要备份时，在全栈停止状态下复制完整私有实例目录，包含三个数据库、控制日志、原生恢复日志、Agent 数据和配置。将完整冷备放回原状态路径后，用同一版包恢复。

以下命令用于新建的合成验收实例。前两条会提交业务变更，运行后按上面的方式完整停启，再执行后两条。

```sh
python3 diandi-local.py --state "$state" verify-product
python3 diandi-local.py --state "$state" verify-native before
# 完整停启同一实例
python3 diandi-local.py --state "$state" verify-native after
python3 diandi-local.py --state "$state" verify-product --after-restart
```
