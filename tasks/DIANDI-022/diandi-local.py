"""Install and run the pinned, loopback-only DIANDI local release."""

import argparse
from contextlib import ExitStack, contextmanager
from datetime import datetime, timezone
import fcntl
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from urllib.parse import urlsplit
import uuid


PACKAGE = Path(__file__).resolve().parent
AGENT = PACKAGE / "agent-service"
MEMORY = PACKAGE / "mem-you-service"
KIT = PACKAGE / "kit"
SERVICES = ("postgres", "mysql", "redis", "memory", "native-relay", "vendor", "runner", "router", "record", "outbox", "h5", "h5-other")
PORT_NAMES = ("postgres", "mysql", "redis", "memory", "nativeRelay", "runner", "router", "record", "h5", "h5Other")
HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def stamp():
    return datetime.now(timezone.utc).isoformat()


def digest(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def load(path):
    return json.loads(path.read_text())


def save(path, value):
    with tempfile.NamedTemporaryFile("w", dir=path.parent, prefix=".state-", delete=False) as handle:
        json.dump(value, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(handle.name, path)


def url(port, path=""):
    return f"http://127.0.0.1:{port}{path}"


def check_package():
    manifest = load(PACKAGE / "manifest.json")
    if [platform.system(), platform.machine()] != manifest["platform"]:
        raise RuntimeError("The release archive targets a different operating system or architecture")
    for name, recorded in manifest["files"].items():
        path = PACKAGE / name
        if path.is_symlink():
            actual = {"link": os.readlink(path)}
        elif path.is_file():
            actual = {"sha256": digest(path)}
        else:
            actual = None
        if actual != recorded:
            raise RuntimeError(f"Package integrity check failed for {name}")
    print(json.dumps({"package": manifest["release"], "projects": manifest["projects"], "verified_files": len(manifest["files"])}), flush=True)


def env_for(state, tools=None):
    env = {name: os.environ[name] for name in ("PATH", "LANG", "LC_ALL", "TZ") if name in os.environ}
    env.update(DIANDI022_STATE=str(state), NODE_ENV="test", TMPDIR="/private/tmp")
    if tools:
        env["PATH"] = os.pathsep.join([str(Path(tools["mysql"]).parent), str(Path(tools["postgres"]).parent), env.get("PATH", os.defpath)])
    return env


def executable(name, directory=None):
    resolved = (Path(directory) / name if directory else Path(shutil.which(name) or ("/invalid/" + name))).resolve()
    if not resolved.is_file() or not os.access(resolved, os.X_OK):
        raise RuntimeError(f"Install {name} or pass its binary directory to init")
    return str(resolved)


def tool_versions(args):
    pg_bin = args.pg_bin or os.environ.get("D4_POSTGRES_BIN")
    pg = pg_bin or ("/opt/homebrew/opt/postgresql@17/bin" if Path("/opt/homebrew/opt/postgresql@17/bin/postgres").is_file() else None)
    mysql = args.mysql_bin or ("/opt/homebrew/opt/mysql@8.0/bin" if Path("/opt/homebrew/opt/mysql@8.0/bin/mysqld").is_file() else None)
    redis = args.redis_bin
    tools = {"postgres": executable("postgres", pg), "initdb": executable("initdb", pg), "mysql": executable("mysqld", mysql),
             "mysqladmin": executable("mysqladmin", mysql), "redis": executable("redis-server", redis), "node": executable("node")}
    rules = {"postgres": r"PostgreSQL\) 17\.", "mysql": r"\bVer 8\.", "redis": r"\bv=[0-9]+\.", "node": r"^v24\."}
    versions = {}
    for tool, pattern in rules.items():
        value = subprocess.check_output([tools[tool], "--version"], text=True, stderr=subprocess.STDOUT, timeout=10).strip()
        if not re.search(pattern, value):
            raise RuntimeError(f"Unsupported {tool} version")
        versions[tool] = value
    return tools, versions


def reserve_ports():
    with ExitStack() as stack:
        sockets = {name: stack.enter_context(socket.socket()) for name in PORT_NAMES}
        for listener in sockets.values():
            listener.bind(("127.0.0.1", 0))
        return {name: listener.getsockname()[1] for name, listener in sockets.items()}


def new_config(socket_path, tools, versions):
    token = lambda: secrets.token_hex(32)
    accounts = {key: {"owner": f"owner-{key}", "entity": f"person-{key}", "subject": f"login-{key}", "stream": f"records-{key}",
                      **{name: token() for name in ("importer", "reader", "cleanup", "erase", "access")}} for key in ("a", "b")}
    # Agent uses canonical UUIDv7 resource identifiers. Each deployment gets a distinct local namespace.
    agent = uuid.UUID(int=(int(time.time() * 1000) << 80) | (7 << 76) | (secrets.randbits(12) << 64) | (2 << 62) | secrets.randbits(62))
    return {"release_manifest_sha256": digest(PACKAGE / "manifest.json"), "ports": reserve_ports(), "tenantId": "fixture-tenant",
            "agentId": f"agt_{agent}", "keys": {name: token() for name in ("service", "internal", "master", "provider", "history")},
            "accounts": accounts, "native": {"system": "diandi-local-022", **{name: token() for name in ("token", "reader", "control")}},
            "mysql": {"database": "diandi_delivery_test", "socket": str(socket_path)}, "tools": tools, "versions": versions,
            "initialized_at": stamp()}


@contextmanager
def owner_lock(state):
    with (state / "owner.lock").open("a+") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise RuntimeError("This instance already has an active owner") from None
        yield


def port_up(port):
    try:
        with socket.create_connection(("127.0.0.1", port), 0.4):
            return True
    except OSError:
        return False


def http_up(port, route):
    try:
        with HTTP.open(url(port, route), timeout=0.5) as response:
            return response.status == 200
    except OSError:
        return False


def stop_process(process, name):
    if process.poll() is not None:
        return
    process.terminate()
    try:
        process.wait(12)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()
        raise RuntimeError(f"Owned {name} process needed a forced stop; check its log") from None


class Runtime:
    def __init__(self, stack, state, config):
        self.stack, self.state, self.config = stack, state, config
        self.env = env_for(state, config["tools"])
        self.ports = config["ports"]
        self.tools = config["tools"]
        self.processes = {}

    def log(self, name):
        return self.state / "logs" / (name + ".log")

    def run(self, name, command, cwd=PACKAGE, timeout=180):
        with self.log(name).open("ab") as log:
            process = subprocess.Popen(command, cwd=cwd, env=self.env, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
            try:
                exit_code = process.wait(timeout)
            finally:
                stop_process(process, name)
        if exit_code:
            raise RuntimeError(f"{name} failed; inspect {self.log(name)}")

    def service(self, name, command, *, listen=None, ready=None, cwd=PACKAGE, env=None):
        if listen is not None and port_up(listen):
            raise RuntimeError(f"The reserved local port for {name} is already in use")
        log = self.stack.enter_context(self.log(name).open("ab"))
        log_offset = log.tell()
        process = subprocess.Popen(command, cwd=cwd, env={**self.env, **(env or {})}, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
        self.stack.callback(stop_process, process, name)
        self.processes[name] = process
        until = time.monotonic() + 35
        while time.monotonic() < until and process.poll() is None:
            if (listen is None or port_up(listen)) and (ready is None or ready(log_offset)):
                return
            time.sleep(0.1)
        raise RuntimeError(f"{name} did not start; inspect {self.log(name)}")

    def text_ready(self, name, marker):
        def ready(offset):
            with self.log(name).open("rb") as handle:
                handle.seek(offset)
                return marker.encode() in handle.read()
        return ready

    def databases(self, socket_path):
        p, t, s = self.ports, self.tools, self.state
        self.service("postgres", [t["postgres"], "-D", str(s / "postgres"), "-h", "127.0.0.1", "-p", str(p["postgres"]), "-k", ""],
                     listen=p["postgres"], ready=self.text_ready("postgres", "database system is ready to accept connections"))
        def mysql_ready(_):
            return subprocess.run([t["mysqladmin"], "--no-defaults", "--socket", str(socket_path), "--user=root", "ping"],
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=2).returncode == 0
        self.service("mysql", [t["mysql"], "--no-defaults", f"--datadir={s / 'mysql'}", "--bind-address=127.0.0.1",
                     f"--port={p['mysql']}", f"--socket={socket_path}", "--mysqlx=OFF", f"--pid-file={s / 'mysql.pid'}"],
                     listen=p["mysql"], ready=mysql_ready)
        self.service("redis", [t["redis"], "--bind", "127.0.0.1", "--port", str(p["redis"]), "--save", "", "--appendonly", "yes",
                     "--appendfsync", "everysec", "--dir", str(s / "redis")], listen=p["redis"],
                     ready=self.text_ready("redis", "Ready to accept connections"))

    def agent(self, action):
        return [self.tools["node"], "--import", "tsx", str(KIT / "agent.mjs"), action]

    def applications(self):
        s, p, node = self.state, self.ports, self.tools["node"]
        memory = load(s / "memory-runtime.json")
        self.run("credentials", [node, str(KIT / "memory.mjs"), "mint"])
        self.service("memory", [node, str(MEMORY / "src/main.ts")], listen=p["memory"],
                     ready=self.text_ready("memory", "Memory D1 listening"), cwd=MEMORY, env=memory["memory"])
        self.service("native-relay", [node, str(KIT / "native-relay.mjs")], listen=p["nativeRelay"])
        prior_vendor = s / "vendor-url"
        if prior_vendor.exists():
            previous = urlsplit(prior_vendor.read_text().strip())
            if (previous.scheme, previous.hostname, previous.path) != ("http", "127.0.0.1", "/v1") or not previous.port or port_up(previous.port):
                raise RuntimeError("Cannot prove the previous FakeVendor is offline; inspect its boot log")
            prior_vendor.unlink()
        self.service("vendor", self.agent("vendor"), ready=self.text_ready("vendor", "FakeVendor listening"), cwd=AGENT)
        self.service("runner", self.agent("runner"), listen=p["runner"], ready=lambda _: http_up(p["runner"], "/readyz"), cwd=AGENT)
        self.service("router", self.agent("router"), listen=p["router"], ready=lambda _: http_up(p["router"], "/readyz"), cwd=AGENT)
        record = MEMORY / "apps/record-service/src"
        self.service("record", [node, str(record / "main.ts")], listen=p["record"],
                     ready=self.text_ready("record", "RecordService listening"), cwd=MEMORY, env=memory["record"])
        self.service("outbox", [node, str(record / "worker.ts")], ready=self.text_ready("outbox", "RecordService Outbox ready"),
                     cwd=MEMORY, env=memory["outbox"])
        for name, account, port in [("h5", "a", p["h5"]), ("h5-other", "b", p["h5Other"])]:
            self.service(name, [node, str(AGENT / "scripts/ops/chat-h5.mjs"), "--config", str(s / f"chat-{account}.json"),
                         "--record-config", str(s / f"record-{account}.json"), "--port", str(port)], listen=port,
                         ready=lambda _, target=port: http_up(target, "/api/config"), cwd=AGENT)


def init(args, state):
    check_package()
    tools, versions = tool_versions(args)
    state.mkdir(mode=0o700)
    (state / "logs").mkdir()
    (state / "redis").mkdir()
    with owner_lock(state), tempfile.TemporaryDirectory(dir="/private/tmp", prefix="diandi022-socket-") as socket_dir, ExitStack() as stack:
        socket_path = Path(socket_dir) / "mysql.sock"
        config = new_config(socket_path, tools, versions)
        save(state / "config.json", config)
        runtime = Runtime(stack, state, config)
        runtime.run("postgres-init", [tools["initdb"], "-D", str(state / "postgres"), "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8"])
        runtime.run("mysql-init", [tools["mysql"], "--no-defaults", "--initialize-insecure", f"--datadir={state / 'mysql'}"])
        runtime.databases(socket_path)
        runtime.run("memory-init", [tools["node"], str(KIT / "memory.mjs"), "init"], cwd=MEMORY)
        runtime.run("agent-init", runtime.agent("init"), cwd=AGENT, timeout=200)
    proof = {"status": "initialized", "completed_at": stamp(), "freshDatabaseDirectories": list(SERVICES[:3]),
             "versions": versions, "manifest_sha256": config["release_manifest_sha256"]}
    save(state / "initialized.json", proof)
    print(json.dumps(proof, ensure_ascii=False), flush=True)


def valid_config(state):
    if (state.stat().st_mode & 0o077) != 0 or state.stat().st_uid != os.getuid():
        raise RuntimeError("Use a private instance directory owned by the current user")
    config = load(state / "config.json")
    marker = load(state / "initialized.json")
    if marker["manifest_sha256"] != digest(PACKAGE / "manifest.json") or config["release_manifest_sha256"] != marker["manifest_sha256"]:
        raise RuntimeError("Instance and release manifest differ")
    if len(set(config["ports"].values())) != len(PORT_NAMES):
        raise RuntimeError("The instance local port map is invalid")
    return config


def up(state, config):
    with owner_lock(state), tempfile.TemporaryDirectory(dir="/private/tmp", prefix="diandi022-socket-") as socket_dir:
        info = {"phase": "starting", "boot": str(uuid.uuid4()), "started_at": stamp(), "pid": os.getpid()}
        save(state / "status.json", info)
        try:
            with ExitStack() as stack:
                runtime = Runtime(stack, state, config)
                runtime.databases(Path(socket_dir) / "mysql.sock")
                runtime.applications()
                info.update(phase="ready", h5=url(config["ports"]["h5"]), h5Other=url(config["ports"]["h5Other"]),
                            router=url(config["ports"]["router"]), record=url(config["ports"]["record"]), memory=url(config["ports"]["memory"]))
                save(state / "status.json", info)
                print(json.dumps(info), flush=True)
                while True:
                    for name, process in runtime.processes.items():
                        if process.poll() is not None:
                            raise RuntimeError(f"{name} exited; inspect {runtime.log(name)}")
                    time.sleep(0.2)
        except KeyboardInterrupt:
            info.update(phase="stopped", stopped_at=stamp())
        except Exception:
            info.update(phase="failed", stopped_at=stamp())
            raise
        finally:
            save(state / "status.json", info)


def status(state, config):
    state_file = state / "status.json"
    info = load(state_file) if state_file.is_file() else {"phase": "initialized"}
    try:
        with owner_lock(state):
            if info["phase"] in ("ready", "starting"):
                info["phase"] = "owner-exited"
    except RuntimeError:
        pass
    if info["phase"] == "ready":
        info["live"] = {name: http_up(config["ports"][name], route) for name, route in [("h5", "/api/config"), ("runner", "/readyz"), ("router", "/readyz")]}
    print(json.dumps(info), flush=True)


def main():
    os.umask(0o077)
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state", type=Path)
    commands = parser.add_subparsers(dest="command", required=True)
    installer = commands.add_parser("init")
    for name in ("pg", "mysql", "redis"):
        installer.add_argument(f"--{name}-bin")
    for action in ("up", "status", "check"):
        commands.add_parser(action)
    product = commands.add_parser("verify-product")
    product.add_argument("--after-restart", action="store_true")
    logs = commands.add_parser("logs")
    logs.add_argument("component", choices=(*SERVICES, "postgres-init", "mysql-init", "memory-init", "agent-init"))
    native = commands.add_parser("verify-native")
    native.add_argument("phase", choices=("before", "after"))
    args = parser.parse_args()
    if args.command == "check":
        return check_package()
    if args.state is None:
        parser.error("pass --state /absolute/path before the command")
    state = args.state.resolve()
    if state.is_relative_to(PACKAGE):
        parser.error("keep instance data outside the extracted package")
    if args.command == "init":
        return init(args, state)
    if args.command == "logs":
        file = (state / "logs" / (args.component + ".log"))
        if not file.is_file():
            raise RuntimeError("No local log for this component")
        return print("\n".join(file.read_text(errors="replace").splitlines()[-80:]))
    config = valid_config(state)
    if args.command == "up":
        check_package()
        return up(state, config)
    if args.command == "status":
        return status(state, config)
    action = [config["tools"]["node"], str(KIT / (args.command + ".mjs"))]
    if args.command == "verify-native":
        action.append(args.phase)
    if args.command == "verify-product" and args.after_restart:
        action.append("--after-restart")
    return subprocess.run(action, cwd=PACKAGE, env=env_for(state, config["tools"])).returncode


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        raise SystemExit(130) from None
    except (OSError, ValueError, RuntimeError) as error:
        print(f"DIANDI-022: {error}", file=sys.stderr)
        raise SystemExit(1) from None
