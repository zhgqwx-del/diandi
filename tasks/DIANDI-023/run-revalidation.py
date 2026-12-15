"""Rebuild and exercise the mainline candidates with a private copy of the DIANDI-022 harness."""

import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


TASK = Path(__file__).resolve().parent
ROOT = TASK.parents[1]
SIGNED = TASK.parent / "DIANDI-022"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pg-bin", required=True)
    args = parser.parse_args()

    candidates = json.loads((TASK / "candidates.json").read_text())
    projects = json.loads((TASK / "projects.json").read_text())
    for name, project in projects.items():
        worktree = ROOT / project["path"]
        git = ["git", "-C", str(worktree)]
        sha = subprocess.check_output([*git, "rev-parse", "HEAD"], text=True).strip()
        if sha != candidates[name]["candidate"] or subprocess.check_output([*git, "status", "--porcelain"]):
            raise ValueError(f"{name}: expected the pinned, clean candidate")
        subprocess.run([*git, "merge-base", "--is-ancestor", candidates[name]["main"], sha], check=True)
        project.update(path=str(worktree), base_sha=sha)

    with tempfile.TemporaryDirectory(prefix="diandi023-revalidation-", dir="/private/tmp") as directory:
        harness = Path(directory) / "tasks" / TASK.name
        harness.mkdir(parents=True)
        for name in ("package-release.py", "test-release.py", "check-browser.mjs", "diandi-local.py"):
            shutil.copy2(SIGNED / name, harness / name)
        shutil.copytree(SIGNED / "kit", harness / "kit")
        signed_projects = json.loads((SIGNED / "projects.json").read_text())
        manual = (SIGNED / "manual.md").read_text().replace("diandi-022-darwin-arm64", "diandi-023-revalidation")
        for name, project in signed_projects.items():
            manual = manual.replace(project["base_sha"][:7], projects[name]["base_sha"][:7])
        (harness / "manual.md").write_text(manual)
        (harness / "projects.json").write_text(json.dumps(projects))
        (harness / "evidence").mkdir()
        archive = harness / "diandi-023-revalidation.tar.gz"
        subprocess.run([sys.executable, "-B", str(harness / "package-release.py"), str(archive)], check=True)
        subprocess.run([sys.executable, "-B", str(harness / "test-release.py"), str(archive),
                        "--pg-bin", args.pg_bin, "--browser"], check=True)
        evidence = TASK / "evidence" / Path(directory).name
        shutil.copytree(harness / "evidence", evidence)
        print(f"Revalidation evidence {evidence.relative_to(TASK)}", flush=True)


if __name__ == "__main__":
    main()
