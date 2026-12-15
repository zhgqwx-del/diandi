"""Reuse Agent's verification commands on the disposable DIANDI-021 loopback stack."""

import argparse
from contextlib import ExitStack
import json
import os
from pathlib import Path
import re
import runpy
import secrets
import shutil
import subprocess
import tempfile
import time
from urllib.parse import urlsplit, urlunsplit
from urllib.request import urlopen


TASK = Path(__file__).resolve().parent
ROOT = TASK.parents[1]
REPO = ROOT / "work/DIANDI-023/agent-service"


def checked_environment(group):
    expected = json.loads((TASK / "candidates.json").read_text())["agent-service"]["candidate"]
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=REPO, text=True).strip()
    if head != expected or subprocess.check_output(["git", "status", "--porcelain"], cwd=REPO):
        raise ValueError("Use the locked, clean Agent worktree")

    mysql = urlsplit(os.environ["MYSQL_TEST_URL"])
    redis = urlsplit(os.environ["REDIS_TEST_URL"])
    if (mysql.hostname != "127.0.0.1" or mysql.username != "root" or mysql.password is not None
            or mysql.path != "/local_test" or mysql.query or not mysql.port
            or redis.hostname != "127.0.0.1" or redis.username or redis.password or not redis.port):
        raise ValueError("Use run-local-infra.py for private loopback fixtures")

    mysql_command = ["mysql", "--no-defaults", "--protocol=TCP", "-h127.0.0.1",
                     "-P", str(mysql.port), "-uroot", "-BN"]
    identity = subprocess.check_output(
        [*mysql_command, "-e", "SELECT @@datadir, @@server_uuid, @@version"], text=True,
    ).strip().split("\t")
    datadir, uuid, version = identity
    directory = Path(datadir).resolve()
    if (directory.name != "mysql" or directory.parent.parent != Path("/private/tmp")
            or not directory.parent.name.startswith("diandi021-local-")
            or not re.fullmatch(r"[a-f0-9-]{36}", uuid)):
        raise ValueError("MySQL must be owned by the disposable loopback runner")

    test_db = {"coverage": "agent_service_test_main", "history": "agent_service_test_history"}.get(
        group, "agent_service_test",
    )
    cluster_db = "agent_service_cluster"
    subprocess.run([*mysql_command, "-e", f"CREATE DATABASE {test_db} CHARACTER SET utf8mb4;"
                    f"CREATE DATABASE {cluster_db} CHARACTER SET utf8mb4"], check=True)
    test_url = urlunsplit(mysql._replace(path=f"/{test_db}"))
    env = {key: os.environ[key] for key in ("PATH", "HOME", "TMPDIR", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY")
           if key in os.environ}
    env.update(
        MYSQL_TEST_URL=test_url,
        MYSQL_TEST_AUTHORITY_ACK="dedicated-disposable-server-v1", MYSQL_TEST_OWNED_SERVER_UUID=uuid,
        REDIS_TEST_URL=urlunsplit(redis._replace(path="/1")),
        CLUSTER_MYSQL_URL=urlunsplit(mysql._replace(path=f"/{cluster_db}")),
        CLUSTER_REDIS_URL=urlunsplit(redis._replace(path="/3")),
        SECRETS_MASTER_KEY="11" * 32, npm_config_verify_deps_before_run="false",
    )
    print(f"Locked Agent {head}, dedicated MySQL {version}", flush=True)
    return env


def run(env, *command):
    print("Running " + " ".join(command), flush=True)
    subprocess.run(command, cwd=REPO, env=env, check=True)


def verify_runtime(env):
    cluster = {key: value for key, value in env.items() if key not in ("MYSQL_TEST_URL", "REDIS_TEST_URL")}
    run({**cluster, "AGENT_SERVICE_CLUSTER": "1"}, "pnpm", "exec", "vitest", "run", "test/cluster")
    run(cluster, "pnpm", "run", "test:tenant-redis-purge-cluster")
    run(env, "pnpm", "run", "build:check")
    run(env, "pnpm", "run", "check:vm-release")


def verify_s3(env, minio):
    infra = runpy.run_path(str(TASK.parent / "DIANDI-021/run-local-infra.py"))
    port, console_port = infra["local_port"](), infra["local_port"]()
    if port == console_port:
        raise RuntimeError("MinIO fixture ports collided")
    endpoint = f"http://127.0.0.1:{port}"
    user, password = "diandi-local-fixture", secrets.token_hex(24)
    with tempfile.TemporaryDirectory(prefix="diandi023-minio-", dir="/private/tmp") as temporary, ExitStack() as resources:
        root = Path(temporary)
        # Both credentials are scoped to this one disposable MinIO process and its tests.
        os.environ.update(MINIO_ROOT_USER=user, MINIO_ROOT_PASSWORD=password)
        infra["start"](resources, root, "minio", [minio, "--quiet", "--anonymous", "server", root / "data",
            "--certs-dir", root / "certs", "--address", f"127.0.0.1:{port}",
            "--console-address", f"127.0.0.1:{console_port}"], port)
        until = time.monotonic() + 15
        while time.monotonic() < until:
            try:
                with urlopen(endpoint + "/minio/health/ready", timeout=1) as response:
                    if response.status == 200:
                        break
            except OSError:
                pass
            time.sleep(0.2)
        else:
            raise RuntimeError("Private MinIO did not become ready")

        buckets = {
            "S3_TEST_BUCKET": "diandi-fixture-blob",
            "S3_RESTORE_JOURNAL_TEST_BUCKET": "diandi-fixture-restore-journal",
            "S3_BACKUP_CATALOG_TEST_BUCKET": "diandi-fixture-backup-catalog",
            "S3_TENANT_TELEMETRY_TEST_BUCKET": "diandi-fixture-tenant-telemetry",
            "S3_TELEMETRY_DISPOSITION_TEST_BUCKET": "diandi-fixture-telemetry-disposition",
        }
        mysql_binary, mysqldump_binary = shutil.which("mysql"), shutil.which("mysqldump")
        if not mysql_binary or not mysqldump_binary:
            raise RuntimeError("MySQL 8 backup clients are required")
        env.update(buckets, S3_TEST_ENDPOINT=endpoint, S3_TEST_REGION="us-east-1", S3_TEST_FORCE_PATH_STYLE="1",
                   S3_TEST_ACCESS_KEY_ID=user, S3_TEST_SECRET_ACCESS_KEY=password,
                   BACKUP_MYSQL_BINARY=mysql_binary, BACKUP_MYSQLDUMP_BINARY=mysqldump_binary)
        for bucket in buckets.values():
            run({**env, "S3_TEST_BUCKET": bucket}, "node", "packages/store/scripts/bootstrap-s3.mjs")
        for script in ("test:blob-s3", "test:skills-s3", "test:restore-journal-s3", "test:backup-catalog-s3",
                       "test:backup-catalog-reconcile-mysql-s3", "test:backup-catalog-restore-roundtrip-mysql-s3",
                       "test:mysql-backup-artifact-mysql-s3", "test:tenant-telemetry-writer-s3",
                       "test:telemetry-capture-mysql-s3", "test:telemetry-capture-restore-mysql-s3",
                       "test:tenant-telemetry-disposition-s3", "test:tenant-telemetry-disposition-journal-v3-s3",
                       "test:tenant-telemetry-disposition-journal-v3-observer-s3", "test:tenant-telemetry-artifact-observer-s3",
                       "test:blob-storage-migration-mysql-s3"):
            run(env, "pnpm", "run", script)
        smoke = {**env, "MYSQL_APP_SMOKE_URL": env["MYSQL_TEST_URL"]}
        run({**smoke, "AGENT_SERVICE_APP_SMOKE_MODE": "source"}, "pnpm", "run", "test:app-s3-smoke")
        run(env, "pnpm", "run", "build")
        run({**smoke, "AGENT_SERVICE_APP_SMOKE_MODE": "dist"}, "pnpm", "run", "test:app-s3-smoke")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("group", choices=("coverage", "history", "runtime", "s3"))
    parser.add_argument("--minio", type=Path)
    args = parser.parse_args()
    env = checked_environment(args.group)
    if args.group == "coverage":
        run(env, "pnpm", "run", "test:coverage")
    elif args.group == "history":
        run({**env, "MYSQL_MIGRATION_TEST_URL": env["MYSQL_TEST_URL"]}, "pnpm", "run", "test:migrations")
    elif args.group == "runtime":
        verify_runtime(env)
    else:
        if not args.minio or not args.minio.is_absolute() or not os.access(args.minio, os.X_OK):
            parser.error("--minio must be an absolute path to the installed private executable")
        verify_s3(env, args.minio)


if __name__ == "__main__":
    main()
