"""Import daily ClawBot Word documents to the owner's private site. Standard library only."""
import argparse
import base64
from collections import Counter
from datetime import date
import hashlib
import io
import json
import os
from pathlib import Path
import posixpath
import re
import subprocess
from urllib.parse import unquote, urlsplit
import xml.etree.ElementTree as ET
from zipfile import ZipFile

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
TYPES = {".jpeg":"image/jpeg",".jpg":"image/jpeg",".png":"image/png",".gif":"image/gif",".webp":"image/webp"}
def digest(data):
    return hashlib.sha256(data).hexdigest()

def snapshot(path, root, raw):
    day = date.fromisoformat(path.stem).isoformat()
    files, blocks, counts = {}, [], Counter()
    def add(data,mime):
        key = digest(data)
        if key not in files:
            files[key] = {"digest":key,"mime":mime,"data":base64.b64encode(data).decode("ascii")}
        return key
    original = add(raw,DOCX)
    with ZipFile(io.BytesIO(raw)) as z:
        rels = {r.get("Id"):r for r in ET.fromstring(z.read("word/_rels/document.xml.rels"))}
        doc = ET.fromstring(z.read("word/document.xml"))
        for index,p in enumerate(doc.findall(f"./{W}body/{W}p")):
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
            for link in p.iter(W+"hyperlink"):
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

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for arg in ("root","identity","state"): parser.add_argument("--"+arg,required=True,type=Path)
    parser.add_argument("--host",default="ubuntu@context-reader.com")
    args=parser.parse_args()
    root=args.root.resolve(strict=True)
    if not re.fullmatch(r"[a-zA-Z0-9_.]+@[a-zA-Z0-9.-]+",args.host): parser.error("invalid host")
    state=json.loads(args.state.read_text("utf8")) if args.state.exists() else {}
    count=errors=0
    conn=None
    for path in sorted(root.glob("[0-9][0-9][0-9][0-9]/[0-9][0-9]/????-??-??.docx")):
        try:
            if path.parent != root/path.stem[:4]/path.stem[5:7] or path.with_name("~$"+path.name).exists(): continue
            stat=path.stat()
            stamp=[stat.st_size,stat.st_mtime_ns]
            if state.get(path.stem)==stamp: continue
            raw=path.read_bytes()
            payload=snapshot(path,root,raw)
            if conn is None:
                conn=subprocess.Popen(["ssh","-T","-o","BatchMode=yes","-o","IdentitiesOnly=yes","-o","StrictHostKeyChecking=yes",
                    "-o","ServerAliveInterval=15","-o","ServerAliveCountMax=3","-o","ConnectTimeout=15",
                    "-i",str(args.identity),args.host], stdin=subprocess.PIPE,stdout=subprocess.PIPE)
            conn.stdin.write(json.dumps(payload,ensure_ascii=False).encode()+b"\n")
            conn.stdin.flush()
            if conn.stdout.readline().strip()!=b"journal-ok": raise ConnectionError("upload")
            state[path.stem]=stamp
            args.state.parent.mkdir(parents=True,exist_ok=True)
            temp=args.state.with_suffix(".tmp")
            temp.write_text(json.dumps(state),"utf8");os.replace(temp,args.state)
            count+=1
        except Exception as exc:
            print("Retry pending:",path.stem,type(exc).__name__,flush=True)
            errors+=1
            if isinstance(exc,(ConnectionError,OSError)) and conn is not None:
                break
    if conn is not None:
        try: conn.stdin.close()
        except OSError: pass
        try: conn.wait(timeout=15)
        except subprocess.TimeoutExpired: conn.kill();conn.wait()
    print(f"Imported {count}; tracked {len(state)}; pending {errors}.")
    return int(errors>0)
if __name__=="__main__":
    raise SystemExit(main())
