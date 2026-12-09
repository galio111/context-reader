#!/usr/bin/env python3
"""Forced SSH command. Accept daily imports and deliver pending web changes to the paired Word computer."""
import base64
import datetime
import json
import re
import subprocess
import sys

LIMIT = 220 * 1024 * 1024
MIMES = {"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
         "image/png", "image/jpeg", "image/gif", "image/webp", "video/mp4"}

def validate_snapshot(doc):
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

def exchange(raw):
    if len(raw) > LIMIT:
        raise ValueError("size")
    doc = json.loads(raw)
    op = doc.get("op")
    if op not in (None, "pending", "pull", "ack", "push"):
        raise ValueError("operation")
    experiment = doc.get("scope") == "experiment"
    if experiment and (op is None or (op != "pending" and doc.get("day") != "experiment")):
        raise ValueError("experiment operation")
    if not experiment and op != "pending":
        day = doc["day"]
        if datetime.date.fromisoformat(day).isoformat() != day:
            raise ValueError("day")
    if op in (None, "push"):
        validate_snapshot(doc)
    if op == "ack":
        if not (isinstance(doc["revision"], int) and doc["revision"] > 0 and
                re.fullmatch("[0-9a-f]{64}", doc["digest"]) and
                (doc["base"] is None or re.fullmatch("[0-9a-f]{64}", doc["base"]))):
            raise ValueError("receipt")

    message = raw if op else json.dumps(dict(doc, op="legacy"), ensure_ascii=False).encode()
    function = b"sync_personal_experiment_word" if experiment else b"sync_personal_journal_word"
    sql = (b"begin;\nset local role service_role;\nselect public." + function + b"(" +
           b"convert_from(decode('" + base64.b64encode(message) + b"','base64'),'UTF8')::jsonb);\ncommit;\n")
    result = subprocess.run(["sudo","-n","docker","exec","-i","context-reader-postgres-1","psql",
                             "-XqAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","postgres"],
                            input=sql, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=180, check=True)
    answer = result.stdout.strip()
    if op:
        if not answer or len(answer) > LIMIT or b"\n" in answer:
            raise ValueError("reply")
        return answer
    if answer != b'"ok"':
        raise RuntimeError("storage")
    return b"journal-ok"

if __name__=="__main__":
    try:
        while raw := sys.stdin.buffer.readline(LIMIT + 1):
            sys.stdout.buffer.write(exchange(raw) + b"\n")
            sys.stdout.buffer.flush()
    except Exception:
        sys.exit("Journal sync failed.")
