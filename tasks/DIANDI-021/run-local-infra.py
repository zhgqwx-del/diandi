"""Run a command against fresh loopback MySQL, Redis, and optional PostgreSQL."""

import argparse
from contextlib import ExitStack
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time


def local_port():
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]


def stop(process):
    if process.poll() is not None:
        return
    process.terminate()
    try:
        process.wait(15)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()
        raise RuntimeError(f"Fixture process {process.pid} missed its stop deadline")


def start(resources, root, name, command, port, ready=None):
    log = resources.enter_context((root / (name + ".log")).open("wb"))
    process = subprocess.Popen([str(value) for value in command], stdout=log, stderr=subprocess.STDOUT)
    resources.callback(stop, process)
    until = time.monotonic() + 25
    while time.monotonic() < until and process.poll() is None:
        try:
            with socket.create_connection(("127.0.0.1", port), 0.4):
                if not ready or subprocess.run([str(value) for value in ready], capture_output=True, timeout=2).returncode == 0:
                    return
        except (ConnectionError, TimeoutError, subprocess.TimeoutExpired):
            pass
        time.sleep(0.12)
    log.flush()
    diagnostic = Path(log.name).read_text(errors="replace")[-3000:]
    raise RuntimeError(f"Disposable {name} was not ready\n{diagnostic}")


def postgres_bin():
    configured = os.environ.get("D4_POSTGRES_BIN")
    if configured:
        return Path(configured)
    prior = Path("/private/tmp/diandi-003-infra-path")
    if prior.is_file():
        return Path(prior.read_text().strip()) / "pg-bin/package/native/bin"
    raise RuntimeError("Set D4_POSTGRES_BIN to the local PostgreSQL 17 bin directory")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bridge", action="store_true", help="PostgreSQL is supplied by the Linux guest")
    parser.add_argument("command", nargs=argparse.REMAINDER)
    options = parser.parse_args()
    command = options.command[1:] if options.command and options.command[0] == "--" else options.command
    if not command:
        parser.error("missing verification command")

    mysql = Path(os.environ.get("DIANDI021_MYSQL_BIN", "/opt/homebrew/opt/mysql@8.0/bin"))
    redis = Path(os.environ.get("DIANDI021_REDIS_BIN", "/opt/homebrew/opt/redis/bin"))
    with tempfile.TemporaryDirectory(prefix="diandi021-local-", dir="/private/tmp") as directory, ExitStack() as resources:
        root = Path(directory)
        mysql_port, redis_port = local_port(), local_port()
        assert mysql_port != redis_port
        mysql_data, mysql_socket = root / "mysql", root / "m.sock"
        subprocess.run([mysql / "mysqld", "--no-defaults", "--initialize-insecure", f"--datadir={mysql_data}"],
                       capture_output=True, check=True, timeout=60)
        start(resources, root, "mysql", [mysql / "mysqld", "--no-defaults", f"--datadir={mysql_data}",
              "--bind-address=127.0.0.1", f"--port={mysql_port}", f"--socket={mysql_socket}", "--mysqlx=OFF",
              f"--pid-file={root / 'mysql.pid'}"], mysql_port,
              [mysql / "mysqladmin", "--protocol=TCP", "-h", "127.0.0.1", "-P", mysql_port, "-u", "root", "ping"])
        start(resources, root, "redis", [redis / "redis-server", "--bind", "127.0.0.1", "--port", redis_port,
              "--save", "", "--appendonly", "no", "--dir", root], redis_port)
        env = {**os.environ, "MYSQL_TEST_URL": f"mysql://root@127.0.0.1:{mysql_port}/local_test",
               "REDIS_TEST_URL": f"redis://127.0.0.1:{redis_port}/15", "npm_config_verify_deps_before_run": "false",
               "PATH": os.pathsep.join((str(mysql), str(redis), os.environ["PATH"]))}
        if not options.bridge:
            postgres = postgres_bin()
            pg_data = root / "postgres"
            pg_port = local_port()
            assert pg_port not in (mysql_port, redis_port)
            subprocess.run([postgres / "initdb", "-D", pg_data, "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8"],
                           capture_output=True, check=True, timeout=35)
            start(resources, root, "postgres", [postgres / "postgres", "-D", pg_data, "-h", "127.0.0.1", "-p", pg_port,
                  "-k", root], pg_port)
            address = f"postgresql://postgres@127.0.0.1:{pg_port}/postgres"
            env.update(D4_POSTGRES_BIN=str(postgres), RECORD_TEST_DATABASE_URL=address, MEMORY_TEST_DATABASE_URL=address)
        print("Disposable loopback database fixtures are ready.", flush=True)
        return subprocess.run(command, env=env).returncode


if __name__ == "__main__":
    raise SystemExit(main())
