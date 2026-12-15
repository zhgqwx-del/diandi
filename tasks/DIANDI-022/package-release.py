"""Build the local ARM64 release from the two pinned Git commits and a locked pnpm cache."""

import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import tarfile
import tempfile


TASK = Path(__file__).resolve().parent
ROOT = TASK.parents[1]


def digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def inventory(directory):
    files = {}
    for path in sorted(directory.rglob("*")):
        name = path.relative_to(directory).as_posix()
        if path.is_symlink():
            link = os.readlink(path)
            target = path.resolve()
            if not target.is_relative_to(directory.resolve()) or not target.exists():
                raise RuntimeError(f"Nonportable package link: {name}")
            if os.path.isabs(link):
                link = os.path.relpath(target, path.parent)
                path.unlink()
                path.symlink_to(link, target_is_directory=target.is_dir())
            files[name] = {"link": link}
        elif path.is_file():
            files[name] = {"sha256": digest(path)}
    return files


def export_candidate(working, project, sha, destination):
    observed = subprocess.check_output(["git", "-C", str(working), "rev-parse", "HEAD"], text=True).strip()
    if observed != sha:
        raise RuntimeError(f"{project} working tree does not point to the pinned candidate")
    destination.mkdir()
    with tempfile.TemporaryFile() as content:
        subprocess.run(["git", "-C", str(working), "archive", "--format=tar", sha], stdout=content, check=True)
        content.seek(0)
        with tarfile.open(fileobj=content, mode="r:") as archive:
            archive.extractall(destination, filter="data")


def run(command, project, env):
    subprocess.run(command, cwd=project, env=env, check=True, timeout=220)


def metadata(info):
    info.uid = info.gid = 0
    info.uname = info.gname = ""
    info.mtime = 0
    return info


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    output = args.archive.resolve()
    if output.exists() or [platform.system(), platform.machine()] != ["Darwin", "arm64"]:
        parser.error("select a new archive path and build on macOS ARM64")
    version = subprocess.check_output(["node", "--version"], text=True).strip()
    pnpm = subprocess.check_output(["pnpm", "--version"], text=True).strip()
    if not version.startswith("v24.") or pnpm != "12.5.1":
        parser.error("build requires Node 24 and pnpm 12.5.1")
    state = json.loads((TASK / "projects.json").read_text())
    sha = {name: row["base_sha"] for name, row in state.items()}
    offline = {**os.environ, "CI": "1", "npm_config_verify_deps_before_run": "false"}
    with tempfile.TemporaryDirectory(prefix="diandi022-package-", dir="/private/tmp") as stage:
        release = Path(stage).resolve() / "diandi-022"
        release.mkdir()
        for name, commit in sha.items():
            project = release / name
            export_candidate(ROOT / state[name]["path"], name, commit, project)
        source_files = inventory(release)
        for name in sha:
            run(["pnpm", "install", "--offline", "--frozen-lockfile"], release / name, offline)
        run(["pnpm", "build"], release / "agent-service", offline)
        shutil.copytree(TASK / "kit", release / "kit", ignore=shutil.ignore_patterns("__pycache__", ".DS_Store"))
        shutil.copy2(TASK / "diandi-local.py", release / "diandi-local.py")
        shutil.copy2(TASK / "manual.md", release / "README.md")
        deployed = inventory(release)
        for path, value in source_files.items():
            if deployed[path] != value:
                raise RuntimeError(f"Build modified pinned Git bytes: {path}")
        manifest = {"release": "DIANDI-022", "platform": [platform.system(), platform.machine()], "projects": sha,
                    "node_build": version, "pnpm": pnpm, "git_file_count": len(source_files), "files": deployed}
        (release / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
        output.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=output.parent, prefix=".archive-", delete=False) as stream:
            partial = Path(stream.name)
            try:
                with gzip.GzipFile(fileobj=stream, mode="wb", filename="", mtime=0, compresslevel=5) as compression:
                    with tarfile.open(fileobj=compression, mode="w|") as archive:
                        archive.add(release, arcname="diandi-022", filter=metadata)
                stream.flush()
                os.fsync(stream.fileno())
                os.rename(partial, output)
            finally:
                partial.unlink(missing_ok=True)
    sha256 = digest(output)
    output.with_name(output.name + ".sha256").write_text(f"{sha256}  {output.name}\n")
    print(json.dumps({"archive": str(output), "bytes": output.stat().st_size, "sha256": sha256, "projects": sha, "files": len(deployed)}))


if __name__ == "__main__":
    main()
