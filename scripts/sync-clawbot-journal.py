"""Synchronize daily ClawBot Word documents with the owner's private site. Standard library only."""
import argparse
from contextlib import contextmanager, nullcontext
import base64
from collections import Counter
from copy import copy
from datetime import date
import hashlib
import io
import json
import os
from pathlib import Path
import posixpath
import re
import subprocess
import tempfile
from xml.dom import minidom
from urllib.parse import unquote, urlsplit
import xml.etree.ElementTree as ET
from zipfile import BadZipFile, ZipFile, ZipInfo, ZIP_DEFLATED

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
TYPES = {".jpeg":"image/jpeg",".jpg":"image/jpeg",".png":"image/png",".gif":"image/gif",".webp":"image/webp"}
def digest(data):
    return hashlib.sha256(data).hexdigest()

def snapshot(path, root, raw, *, experiment=False):
    day = "experiment" if experiment else date.fromisoformat(path.stem).isoformat()
    files, blocks, counts = {}, [], Counter()
    def add(data,mime):
        key = digest(data)
        if key not in files:
            files[key] = {"digest":key,"mime":mime,"data":base64.b64encode(data).decode("ascii")}
        return key
    original = add(raw,DOCX)
    with ZipFile(io.BytesIO(raw)) as z:
        rels_path = "word/_rels/document.xml.rels"
        rels = {r.get("Id"):r for r in ET.fromstring(z.read(rels_path))} if rels_path in z.namelist() else {}
        doc = ET.fromstring(z.read("word/document.xml"))
        body = doc.find(W + "body")
        paragraphs = body.iter(W + "p") if experiment else body.findall(W + "p")
        for index,p in enumerate(paragraphs):
            style = p.find(f"./{W}pPr/{W}pStyle")
            if style is not None and style.get(W+"val")=="Title":
                continue
            parts = []
            for el in p.iter():
                if el.tag==W+"t": parts.append(el.text or "")
                elif el.tag in (W+"br",W+"cr"): parts.append("\n")
                elif el.tag==W+"tab": parts.append("\t")
            text = "".join(parts)
            media = []
            for link in ([] if experiment else p.iter(W+"hyperlink")):
                rel = rels.get(link.get(R+"id"))
                if rel is None: continue
                url = urlsplit(rel.get("Target",""))
                if url.scheme != "file" or url.netloc or not url.path.lower().endswith(".mp4"): continue
                value = unquote(url.path)
                if re.match(r"^/[A-Za-z]:/",value): value=value[1:]
                target=Path(value).resolve()
                if target.parent == (root/"assets"/day).resolve() and target.is_file():
                    media.append(("video",add(target.read_bytes(),"video/mp4")))
                    text=text.replace("播放本地视频","").strip()
            for im in p.iter(A+"blip"):
                rel=rels.get(im.get(R+"embed"))
                if rel is None or rel.get("TargetMode")=="External": continue
                name=posixpath.normpath(posixpath.join("word",rel.get("Target","")))
                mime=TYPES.get(posixpath.splitext(name)[1].lower())
                if mime and name.startswith("word/media/"):
                    media.append(("image",add(z.read(name),mime)))
            def block(kind, value):
                key=digest((kind+"\0"+value).encode())[:32]
                counts[key]+=1
                data={"id":f"{key}-{counts[key]}","kind":kind,"p":index}
                data["file" if kind in ("image","video") else "text"]=value
                blocks.append(data)
            if text.strip(): block("heading" if style is not None and (style.get(W+"val") or "").startswith("Heading") else "text", text)
            for kind,key in media: block(kind,key)
    return {"day":day,"original":original,"files":list(files.values()),"blocks":blocks}

def render_word(change):
    """Keep the original package and namespace declarations, including drawings and embedded objects."""
    ns = W[1:-1]
    source = base64.b64decode(change["source"]) if change["source"] is not None else None
    if (digest(source) if source is not None else None) != change["original"]:
        raise ValueError("original checksum")
    document = "word/document.xml"
    out = io.BytesIO()
    with ZipFile(out, "w", compression=ZIP_DEFLATED) as target:
        def part(name, data):
            info = ZipInfo(name)  # Stable bytes, including on retries days apart.
            info.compress_type = ZIP_DEFLATED
            target.writestr(info, data)

        video_links = set()
        if source is None:
            relns = "http://schemas.openxmlformats.org/package/2006/relationships"
            part("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
            part("_rels/.rels", f'<Relationships xmlns="{relns}"><Relationship Id="rId1" Type="{R[1:-1]}/officeDocument" Target="word/document.xml"/></Relationships>')
            xml = minidom.parseString(f'<w:document xmlns:w="{ns}"><w:body><w:sectPr/></w:body></w:document>')
        else:
            with ZipFile(io.BytesIO(source)) as original:
                xml = minidom.parseString(original.read(document))
                for item in original.infolist():
                    if item.filename != document:
                        target.writestr(copy(item), original.read(item))
                if "word/_rels/document.xml.rels" in original.namelist():
                    for rel in ET.fromstring(original.read("word/_rels/document.xml.rels")):
                        url = urlsplit(rel.get("Target", ""))
                        if url.scheme == "file" and url.path.lower().endswith(".mp4"):
                            video_links.add(rel.get("Id"))
        body = xml.getElementsByTagNameNS(ns, "body")[0]
        xml.documentElement.setAttribute("xmlns:w", ns)
        paragraphs = [p for p in body.childNodes if p.namespaceURI == ns and p.localName == "p"]
        if change["day"] == "experiment":
            paragraphs = list(body.getElementsByTagNameNS(ns, "p"))
        section = next((p for p in body.childNodes if p.namespaceURI == ns and p.localName == "sectPr"), None)

        def element(name):
            return xml.createElementNS(ns, "w:" + name)

        def insert_text(parent, value, before=None):
            for token in re.split(r"(\n|\t)", value):
                if token in ("\n", "\t"):
                    node = element("br" if token == "\n" else "tab")
                else:
                    node = element("t")
                    node.setAttribute("xml:space", "preserve")
                    node.appendChild(xml.createTextNode(token))
                parent.insertBefore(node, before)

        def append(value, title=False):
            p = element("p")
            if title:
                props, style = element("pPr"), element("pStyle")
                style.setAttribute("w:val", "Title")
                props.appendChild(style)
                p.appendChild(props)
            run = element("r")
            p.appendChild(run)
            insert_text(run, value)
            body.insertBefore(p, section)

        if source is None:
            append("实验日志" if change["day"] == "experiment" else change["day"] + " 日记", title=True)
        edits = dict(change["edits"])
        for block in change["blocks"]:
            if block["id"] not in edits or block["kind"] not in ("text", "heading"):
                continue
            value = edits.pop(block["id"])
            p = paragraphs[block["p"]]
            keep = set()
            for link in p.getElementsByTagNameNS(ns, "hyperlink"):
                if link.getAttributeNS(R[1:-1], "id") in video_links:
                    keep.update(link.getElementsByTagName("*"))
            old = [n for n in p.getElementsByTagName("*") if n.namespaceURI == ns
                   and n.localName in ("t", "br", "cr", "tab") and n not in keep]
            if old:
                insert_text(old[0].parentNode, value, old[0])
                for node in old:
                    node.parentNode.removeChild(node)
            else:
                run = element("r")
                p.appendChild(run)
                insert_text(run, value)
        for value in edits.values():
            if value:
                append(value)
        if change["note"]:
            append(change["note"])
        part(document, xml.toxml(encoding="utf-8"))
    return out.getvalue()


def atomic_write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
        try:
            f.write(value)
            f.flush()
            os.fsync(f.fileno())
        except BaseException:
            f.close()
            tmp.unlink(missing_ok=True)
            raise
    try:
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def stamp(path):
    info = path.stat()
    return [info.st_size, info.st_mtime_ns]


def word_open(path):
    return any(path.with_name("~$" + name).exists() for name in (path.name, path.name[2:]))


def daily_path(root, day):
    if date.fromisoformat(day).isoformat() != day:
        raise ValueError("invalid date")
    path = root / day[:4] / day[5:7] / (day + ".docx")
    if not path.resolve().is_relative_to(root.resolve()):
        raise ValueError("outside journal directory")
    return path


@contextmanager
def experiment_lock(path):
    # Same directory lock as ClawBot's experiment-store.js.
    lock = path.parent / ".experiment-log" / ".state" / "diary-all.lock"
    lock.parent.mkdir(parents=True, exist_ok=True)
    lock.mkdir()
    try:
        yield
    finally:
        lock.rmdir()


def append_proposal(path, raw, change, root=None):
    """Rebase only append-only changes with a byte-verified common Word document."""
    if not change or not change["base"] or not change["note"]:
        return None
    experiment = root is None
    def read(data):
        return snapshot(path, path.parent if experiment else root, data, experiment=experiment)
    local = read(raw)
    blocks = local["blocks"]
    tail_key = None
    if change["base"] == change["original"] and not change["edits"]:
        common = read(base64.b64decode(change["source"]))["blocks"]
    else:
        # The previous writer put the complete web continuation in one Word paragraph.
        # Rebuild the receipt before incorporating either side's subsequent additions.
        previous = ""
        index = len(change["blocks"])
        if index < len(blocks) and blocks[index]["kind"] == "text" and change["note"].startswith(blocks[index]["text"]):
            previous = blocks[index]["text"]
        for prefix in dict.fromkeys((previous, "")):
            base = render_word(dict(change, note=prefix))
            if digest(base) == change["base"]:
                common = read(base)["blocks"]
                if prefix:
                    tail_key = common[-1]["id"]
                break
        else:
            return None
    if len(blocks) <= len(common) or blocks[:len(common)] != common:
        return None
    return dict(local, op="push", appendRevision=change["revision"], base=change["base"], tailKey=tail_key)


def sync(root, state_path, exchange, experiment=None):
    def locate(key):
        if experiment is None:
            return daily_path(root, key)
        if key != "experiment":
            raise ValueError("unexpected experiment key")
        return experiment

    state = json.loads(state_path.read_text("utf8")) if state_path.exists() else {}
    receipts = state_path.parent / ("experiment-receipts" if experiment else "word-receipts")
    receipts.mkdir(parents=True, exist_ok=True)
    errors = 0

    def checkpoint():
        atomic_write(state_path, json.dumps(state).encode())

    def deliver(day, receipt_path):
        path = locate(day)
        if word_open(path):
            return
        stage = path.with_suffix(".context-reader-tmp")
        def stage_change(change):
            if change["day"] != day:
                raise ValueError("wrong delivery date")
            data = render_word(change)
            receipt = {"op": "ack", "day": day, "revision": change["revision"],
                       "base": change["base"], "digest": digest(data)}
            atomic_write(stage, data)
            atomic_write(receipt_path, json.dumps(receipt).encode())
            return receipt

        if receipt_path.exists():
            receipt = json.loads(receipt_path.read_text("utf8"))
        else:
            change = exchange({"op": "pull", "day": day})
            if change is None:
                return
            receipt = stage_change(change)

        if stage.exists() and path.exists():
            raw = path.read_bytes()
            local_hash = digest(raw)
            if local_hash not in (receipt["base"], receipt["digest"]):
                latest = exchange({"op": "pull", "day": day})
                if latest and latest["day"] != day:
                    raise ValueError("wrong delivery date")
                if latest and latest["base"] != local_hash:
                    proposal = append_proposal(path, raw, latest, None if experiment else root)
                    if proposal and exchange(proposal) == "rebased":
                        latest = exchange({"op": "pull", "day": day})
                # Also recovers a successful rebase whose network reply was lost.
                if latest and latest["base"] == local_hash:
                    receipt = stage_change(latest)

        # Moving the staged file also records that installation happened, even if power
        # fails before the acknowledgement. A later Word edit must still be uploaded.
        if stage.exists():
            with experiment_lock(path) if experiment else nullcontext():
                current = digest(path.read_bytes()) if path.exists() else None
                if current not in (None, receipt["base"], receipt["digest"]):
                    conflict = path.with_name(path.stem + ".网站修订-" + receipt["digest"][:12] + ".docx")
                    if not conflict.exists():
                        atomic_write(conflict, stage.read_bytes())
                    raise ValueError("both copies changed: web copy saved beside Word")
                if word_open(path):
                    return
                if digest(stage.read_bytes()) != receipt["digest"]:
                    raise ValueError("staged checksum")
                os.replace(stage, path)
        if not path.exists():
            raise ValueError("delivery file missing")
        if exchange(receipt) != "ok":
            raise ValueError("receipt conflict")
        before = stamp(path)
        if digest(path.read_bytes()) == receipt["digest"]:
            state[day] = before
        else:
            state.pop(day, None)
        checkpoint()
        receipt_path.unlink()

    pending = set(exchange({"op": "pending"}))
    pending.update(p.stem for p in receipts.glob("*.json"))
    for day in sorted(pending):
        try:
            locate(day)
            deliver(day, receipts / (day + ".json"))
        except (OSError, ValueError, BadZipFile, ET.ParseError) as exc:
            print("Delivery pending:", day, str(exc), flush=True)
            errors += 1
    if experiment:
        paths = [experiment] if experiment.is_file() else []
    else:
        paths = sorted(root.glob("[0-9][0-9][0-9][0-9]/[0-9][0-9]/[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9].docx"))
    for path in paths:
        day = "experiment" if experiment else path.stem
        try:
            if path != locate(day) or word_open(path) or (receipts / (day + ".json")).exists():
                continue
            before = stamp(path)
            if state.get(day) == before:
                continue
            payload = snapshot(path, root, path.read_bytes(), experiment=experiment is not None)
            if stamp(path) != before or word_open(path):
                continue
            reply = exchange(dict(payload, op="push"))
            if reply == "ok":
                state[day] = before
                checkpoint()
            elif reply != "pending":
                raise ValueError("unexpected upload response")
        except (OSError, ValueError, BadZipFile, ET.ParseError) as exc:
            print("Upload pending:", day, type(exc).__name__, flush=True)
            errors += 1
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("root", "identity", "state"):
        parser.add_argument("--" + arg, required=True, type=Path)
    parser.add_argument("--experiment", type=Path)
    parser.add_argument("--host", default="ubuntu@context-reader.com")
    args = parser.parse_args()
    root = args.root.resolve(strict=True)
    if not re.fullmatch(r"[a-zA-Z0-9_.]+@[a-zA-Z0-9.-]+", args.host):
        parser.error("invalid host")
    with subprocess.Popen(["ssh", "-T", "-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes",
            "-o", "StrictHostKeyChecking=yes", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=3",
            "-o", "ConnectTimeout=15", "-i", str(args.identity), args.host], stdin=subprocess.PIPE,
            stdout=subprocess.PIPE, creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0) as conn:
        def exchange(msg):
            if args.experiment:
                msg = dict(msg, scope="experiment")
            conn.stdin.write(json.dumps(msg, ensure_ascii=False).encode() + b"\n")
            conn.stdin.flush()
            line = conn.stdout.readline(220 * 1024 * 1024 + 1)
            if not line.endswith(b"\n"):
                raise ConnectionError("incomplete journal response")
            return json.loads(line)
        try:
            return int(sync(root, args.state, exchange, args.experiment.resolve() if args.experiment else None) > 0)
        finally:
            conn.stdin.close()
            try:
                conn.wait(timeout=15)
            except subprocess.TimeoutExpired:
                conn.kill()

if __name__ == "__main__":
    raise SystemExit(main())
