#!/usr/bin/env python3
"""Plan, start, and inspect a site-owner dictionary refresh on the mainland host."""

import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from datetime import datetime, timezone

ROOT = Path("/var/lib/context-reader/dictionary-batches")
WORKER = Path(__file__).with_name("regenerate-study-dictionary.mjs")
CONTAINER = "context-reader-app-1"
PREFIX = "context-reader-dictionary-"
RELEASE_PATTERN = re.compile(r"\d{8}T\d{6}")
JOB_PATTERN = re.compile(r"\d{8}T\d{12}Z")


def worker_command(mode: str, release: str, count: int = 0, selection: str = "") -> list[str]:
    return ["docker", "exec", "-i", CONTAINER, "node", "--input-type=module", "-",
            mode, release, str(count), selection]


def plan(release: str) -> dict:
    command = subprocess.run(worker_command("plan", release), input=WORKER.read_bytes(),
                             check=True, stdout=subprocess.PIPE)
    return json.loads(command.stdout)


def require_idle() -> None:
    active = subprocess.check_output(
        ["systemctl", "list-units", "--type=service", "--state=active,activating",
         "--no-legend", PREFIX + "*"], text=True
    ).strip()
    if active:
        raise SystemExit("A dictionary batch is already running.")


def start(release: str, expected_count: int) -> None:
    require_idle()
    preview = plan(release)
    if preview["queries"] != expected_count:
        raise SystemExit(f"Expected {expected_count} queries, found {preview['queries']}.")

    job_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    directory = ROOT / job_id
    directory.mkdir(parents=True, mode=0o700)
    worker = directory / WORKER.name
    worker.write_bytes(WORKER.read_bytes())
    backup = directory / "before.json"
    with tempfile.NamedTemporaryFile(dir=directory, delete=False) as staged:
        pending = Path(staged.name)
        try:
            subprocess.run(worker_command("backup", release, expected_count, preview["selection"]),
                           input=worker.read_bytes(), stdout=staged, check=True)
            staged.flush()
            archive = json.loads(pending.read_bytes())
            if len(archive["vocabulary"]) != preview["cards"]:
                raise SystemExit("The vocabulary changed during backup.")
            os.replace(pending, backup)
        finally:
            pending.unlink(missing_ok=True)

    config = {**preview, "checkpoint": archive["capturedAt"]}
    (directory / "plan.json").write_text(json.dumps(config))
    launch(directory, config)


def launch(directory: Path, config: dict) -> None:
    # systemd owns the worker lifetime. The lock also prevents overlapping
    # starts if operators run the same command at nearly the same time.
    job_script = (
        'exec flock -n /var/lock/context-reader-dictionary-refresh.lock '
        'docker exec -i context-reader-app-1 node --input-type=module - run "$1" "$2" "$3" "$4" '
        '< regenerate-study-dictionary.mjs >> progress.ndjson 2>&1'
    )
    unit = PREFIX + directory.name
    subprocess.run(["systemctl", "reset-failed", unit], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    subprocess.run(["systemd-run", "--collect", "--unit", unit, "--property", f"WorkingDirectory={directory}",
                    "--property", "UMask=0077", "/bin/sh", "-c", job_script, "dictionary-batch",
                    config["release"], str(config["queries"]), config["selection"], config["checkpoint"]], check=True)
    print(json.dumps({"job": directory.name, **config}))


def resume(job_id: str) -> None:
    require_idle()
    directory = ROOT / job_id
    config = json.loads((directory / "plan.json").read_text())
    if plan(config["release"])["selection"] != config["selection"]:
        raise SystemExit("The input vocabulary changed. Review the previous job and plan a new batch.")
    launch(directory, config)


def status(job_id: str) -> None:
    progress = ROOT / job_id / "progress.ndjson"
    if not progress.parent.is_dir():
        raise SystemExit("Batch job not found.")
    subprocess.run(["systemctl", "show", PREFIX + job_id, "-p", "ActiveState", "-p", "Result"], check=True)
    if progress.is_file():
        lines = progress.read_text().splitlines()
        for line in reversed(lines):
            if line.startswith(('{"event":"finished"', '{"event":"progress"', '{"event":"started"')):
                print(line)
                return
        print("Waiting for the first progress record.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    actions.add_parser("plan").add_argument("release")
    run = actions.add_parser("start")
    run.add_argument("release")
    run.add_argument("--expect-count", type=int, required=True)
    actions.add_parser("status").add_argument("job")
    actions.add_parser("resume").add_argument("job")
    args = parser.parse_args()

    if os.geteuid() != 0:
        parser.error("Run on the production host with sudo.")
    os.umask(0o077)
    if args.action in {"status", "resume"}:
        if not JOB_PATTERN.fullmatch(args.job):
            parser.error("Use the job ID printed by start.")
        (status if args.action == "status" else resume)(args.job)
        return
    if not RELEASE_PATTERN.fullmatch(args.release):
        parser.error("Use the accepted production release ID.")
    if args.action == "plan":
        print(json.dumps(plan(args.release)))
    else:
        if args.expect_count < 1:
            parser.error("--expect-count must be positive.")
        start(args.release, args.expect_count)


if __name__ == "__main__":
    main()
