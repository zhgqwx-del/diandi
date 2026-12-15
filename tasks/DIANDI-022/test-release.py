"""Accept an extracted local release using two fresh database installations."""

import argparse
from contextlib import contextmanager
import hashlib
import json
from pathlib import Path
import signal
import socket
import subprocess
import sys
import tarfile
import tempfile
import time


TASK = Path(__file__).resolve().parent


def command(package, state, *arguments, timeout=155):
    args = [sys.executable, "-B", "diandi-local.py"]
    if state is not None:
        args += ["--state", str(state)]
    subprocess.run([*args, *arguments], cwd=package, check=True, timeout=timeout)


def read(path):
    return json.loads(path.read_text())


@contextmanager
def live(package, state, old_boot=None):
    command_line = [sys.executable, "-B", "diandi-local.py", "--state", str(state), "up"]
    with (state / "supervisor.log").open("ab") as log:
        process = subprocess.Popen(command_line, cwd=package, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
        try:
            deadline = time.monotonic() + 55
            while time.monotonic() < deadline and process.poll() is None:
                path = state / "status.json"
                if path.exists():
                    status = read(path)
                    if status["phase"] == "ready" and status["boot"] != old_boot and status["pid"] == process.pid:
                        command(package, state, "status", timeout=15)
                        yield status
                        return
                time.sleep(0.12)
            raise RuntimeError(f"Package did not start. Inspect {state / 'supervisor.log'} and its component log")
        finally:
            if process.poll() is None:
                process.send_signal(signal.SIGINT)
            if process.wait(60):
                raise RuntimeError(f"Package did not stop cleanly. Inspect {state / 'supervisor.log'}")
            assert read(state / "status.json")["phase"] == "stopped"


def cluster_ids(package, state):
    config = read(state / "config.json")
    port = config["ports"]["postgres"]
    pg = ('const pg=require("pg");'
          'const c=new pg.Client({host:"127.0.0.1",port:+process.argv[1],user:"postgres",database:"postgres"});'
          'c.connect().then(()=>c.query("SELECT system_identifier::text AS id FROM pg_control_system()")).then(r=>console.log(r.rows[0].id)).finally(()=>c.end())')
    identity = subprocess.check_output([config["tools"]["node"], "-e", pg, str(port)], cwd=package / "mem-you-service", text=True, timeout=8).strip()
    with socket.create_connection(("127.0.0.1", config["ports"]["redis"]), timeout=2) as peer:
        peer.sendall(b"*2\r\n$4\r\nINFO\r\n$6\r\nserver\r\n")
        with peer.makefile("rb") as response:
            length = int(response.readline()[1:])
            redis = next(line.split(":", 1)[1] for line in response.read(length).decode().splitlines() if line.startswith("run_id:"))
    return {"postgres": identity, "mysql": read(state / "agent-runtime.json")["serverUuid"], "redis": redis}


def fresh(archive, directory, pg_bin):
    directory.mkdir()
    with tarfile.open(archive, "r:gz") as source:
        source.extractall(directory, filter="data")
    package, state = directory / "diandi-022", directory / "state"
    assert not state.exists()
    command(package, None, "check", timeout=35)
    command(package, state, "init", "--pg-bin", pg_bin, timeout=240)
    assert read(state / "initialized.json")["freshDatabaseDirectories"] == ["postgres", "mysql", "redis"]
    for component in ("agent", "memory"):
        output = (state / "logs" / f"{component}-init.log").read_text()
        marker = ("DIANDI-022 Agent initialized" if component == "agent" else "Memory and RecordService migrations ")
        print(next(line for line in output.splitlines() if line.startswith(marker)), flush=True)
    return package, state


def integrity_negative_probe(package):
    manual = package / "README.md"
    original = manual.read_bytes()
    try:
        manual.write_bytes(original + b"\ncorrupted local verification copy\n")
        result = subprocess.run([sys.executable, "-B", "diandi-local.py", "check"], cwd=package, capture_output=True, text=True, timeout=35)
        assert result.returncode != 0 and "Package integrity check failed for README.md" in result.stderr
    finally:
        manual.write_bytes(original)
    command(package, None, "check", timeout=35)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--pg-bin", required=True)
    parser.add_argument("--browser", action="store_true")
    args = parser.parse_args()
    archive = args.archive.resolve()
    with archive.open("rb") as source:
        actual = hashlib.file_digest(source, "sha256").hexdigest()
    assert archive.with_name(archive.name + ".sha256").read_text().split()[0] == actual
    scratch = Path(tempfile.mkdtemp(prefix="diandi022-accept-", dir="/private/tmp")).resolve()
    print(f"DIANDI-022 isolated verification root {scratch}", flush=True)
    package, state = fresh(archive, scratch / "first", args.pg_bin)
    with live(package, state) as first:
        original = cluster_ids(package, state)
        command(package, state, "verify-product")
        command(package, state, "verify-native", "before")
        command(package, state, "logs", "outbox", timeout=15)
    command(package, state, "status", timeout=15)
    assert read(state / "status.json")["phase"] == "stopped"
    with live(package, state, first["boot"]) as recovered:
        after = cluster_ids(package, state)
        assert all(after[key] == original[key] for key in ("postgres", "mysql"))
        assert after["redis"] != original["redis"]
        assert any(path.stat().st_size for path in (state / "redis/appendonlydir").glob("*.aof"))
        command(package, state, "verify-native", "after")
        command(package, state, "verify-product", "--after-restart")
    package2, state2 = fresh(archive, scratch / "second", args.pg_bin)
    integrity_negative_probe(package2)
    with live(package2, state2) as second:
        isolated = cluster_ids(package2, state2)
        assert all(isolated[key] != original[key] for key in original)
        assert second["boot"] != recovered["boot"]
        if args.browser:
            subprocess.run(["node", str(TASK / "check-browser.mjs"), str(package2 / "agent-service"), second["h5"],
                            str(TASK / "evidence")], check=True, timeout=60)
    proof = {"archive_sha256": actual, "distinct_empty_installs": 2, "distinct_database_instances": True,
             "full_restart": True, "persisted_postgres_mysql_identity": True, "redis_process_replaced_with_aof": True,
             "isolated_paths": True, "tamperedFileRejected": True, "browserSecondInstall": args.browser,
             "product": read(state / "product-proof.json")}
    (TASK / "evidence" / "local-release-proof.json").write_text(json.dumps(proof, ensure_ascii=False, indent=2) + "\n")
    print("DIANDI-022 delivery proof " + json.dumps(proof, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
