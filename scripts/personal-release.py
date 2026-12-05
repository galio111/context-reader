#!/usr/bin/env python3
"""Review or deploy a clean release from either macOS or Windows. Requires SSH and Git."""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "https://context-reader.com"
def output(args):
    return subprocess.check_output(args, text=True, encoding="utf-8").strip()

def git(*args):
    return output(["git", "-C", str(ROOT), *args])

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default=os.environ.get("CR_DEPLOY_HOST", "context-reader-prod"))
    parser.add_argument("--identity", type=Path)
    parser.add_argument("--deploy", metavar="REVIEWED_SHA", help="Deploy exactly the previously reviewed HEAD.")
    parser.add_argument("--expect-parent", help="Required for deploy; must match the live release ID.")
    args = parser.parse_args()
    if not re.fullmatch(r"(?:[A-Za-z0-9._-]+@)?[A-Za-z0-9][A-Za-z0-9.-]*",args.host) or args.host.startswith("-"):
        parser.error("invalid SSH destination")
    opts = ["-o","BatchMode=yes","-o","ConnectTimeout=12"]
    if args.identity:
        opts += ["-i", str(args.identity.expanduser())]
    ssh = ["ssh", *opts, args.host]
    manifest = json.loads(output([*ssh,"sudo -n cat /opt/context-reader-current/ops/mainland/release-manifest.json"]))
    parent, previous = manifest["releaseId"], manifest["sourceRevision"]
    if not re.fullmatch(r"[0-9]{8}T[0-9]{6}",parent) or not re.fullmatch("[0-9a-f]{40}",previous):
        raise SystemExit("invalid live manifest")
    with urllib.request.urlopen(ORIGIN + "/api/connectivity", timeout=20) as res:
        live = json.load(res)
    if live.get("releaseId") != parent or live.get("backendMode") != "mainland_internal":
        raise SystemExit("public site and server disagree")
    revision = git("rev-parse", "HEAD")
    subprocess.run(["git","-C",str(ROOT),"merge-base","--is-ancestor",previous,revision],check=True)
    paths = sorted(p for p in git("-c","core.quotepath=false","diff","--no-renames","--name-only",previous,revision).splitlines() if p and not p.startswith(".codex/"))
    print(f"Parent {parent} ({previous})\nCandidate {revision}\n" + "\n".join(paths),flush=True)
    if not args.deploy:
        return
    if args.deploy != revision or args.expect_parent != parent or git("status","--porcelain") or not paths:
        raise SystemExit("require clean, nonempty reviewed candidate and matching --expect-parent")
    release = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime("%Y%m%dT%H%M%S")
    with tempfile.TemporaryDirectory(prefix="cr-release-") as tmp:
        temp = Path(tmp)
        trees = []
        try:
            for folder, ref in [("parent",previous),("source",revision)]:
                target = temp/folder
                subprocess.run(["git","-C",str(ROOT),"-c","core.autocrlf=false","worktree","add","--quiet","--detach",str(target),ref],check=True)
                trees.append(target)
            delta = temp/"changes.json"
            delta.write_text(json.dumps(paths),encoding="utf8")
            archive = temp/(release+".tar.gz")
            subprocess.run([sys.executable,str(trees[1]/"ops/mainland/package-release.py"),"--source",str(trees[1]),"--parent",str(trees[0]),"--release-id",release,"--parent-release-id",parent,"--source-revision",revision,"--changed-files",str(delta),"--output",str(archive)],check=True)
            digest = hashlib.sha256(archive.read_bytes()).hexdigest()
            remote = "/tmp/context-reader-"+release+"-"+digest[:12]+".tar.gz"
            subprocess.run(["scp",*opts,str(archive),args.host+":"+remote],check=True)
            subprocess.run([*ssh, f"echo '{digest}  {remote}' | sha256sum -c - && sudo -n /opt/context-reader/bin/deploy-release {release} {remote}"],check=True)
            with urllib.request.urlopen(ORIGIN+"/api/connectivity",timeout=30) as res:
                accepted=json.load(res)
            if (accepted.get("releaseId"),accepted.get("parentReleaseId"),accepted.get("backendMode"))!=(release,parent,"mainland_internal"):
                raise SystemExit("public release identity is unverified")
            print("Public release verified:",release,flush=True)
        finally:
            for tree in reversed(trees):
                subprocess.run(["git","-C",str(ROOT),"worktree","remove",str(tree)],check=True)

if __name__ == "__main__":
    main()
