#!/usr/bin/env python3
"""Forced SSH command. Accept one daily snapshot and only return an acknowledgement."""
import base64
import datetime
import json
import re
import subprocess
import sys

LIMIT = 220 * 1024 * 1024
MIMES = {"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
         "image/png", "image/jpeg", "image/gif", "image/webp", "video/mp4"}

def receive(raw):
    if len(raw) > LIMIT:
        raise ValueError("size")
    doc = json.loads(raw)
    datetime.date.fromisoformat(doc["day"])
    files = {f["digest"]: f["mime"] for f in doc["files"]}
    if (files.get(doc["original"]) != "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            or any(m not in MIMES or not re.fullmatch("[0-9a-f]{64}", h) for h, m in files.items())):
        raise ValueError("file")
    blocks = doc["blocks"]
    if len(blocks) > 20000 or len({b["id"] for b in blocks}) != len(blocks):
        raise ValueError("blocks")
    for b in blocks:
        if not re.fullmatch("[A-Za-z0-9_.-]{1,100}",b["id"]) or b["kind"] not in ("text","heading","image","video"):
            raise ValueError("block")
        if b["kind"] in ("image","video") and not files.get(b["file"], "").startswith(b["kind"] + "/"):
            raise ValueError("media")
    encoded = base64.b64encode(raw)
    sql = (b"begin;\nset local role service_role;\nselect public.ingest_personal_journal("
           b"convert_from(decode('" + encoded + b"','base64'),'UTF8')::jsonb);\ncommit;\n")
    result = subprocess.run(["sudo","-n","docker","exec","-i","context-reader-postgres-1","psql",
                             "-XqAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","postgres"],
                            input=sql, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=180)
    if result.returncode or result.stdout.strip() not in (b"t",b"f"):
        raise RuntimeError("storage")
    print("journal-ok",flush=True)

if __name__=="__main__":
    try:
        while raw := sys.stdin.buffer.readline(LIMIT + 1):
            receive(raw)
    except Exception:
        sys.exit("Journal import failed.")
