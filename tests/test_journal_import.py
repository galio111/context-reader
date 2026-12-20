"""Private fixture-free checks for the daily Word importer."""
import importlib.util
import io
import base64
import json
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

spec = importlib.util.spec_from_file_location("journal_sync", Path(__file__).resolve().parents[1]/"scripts/sync-clawbot-journal.py")
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)

spec = importlib.util.spec_from_file_location("journal_receiver", Path(__file__).resolve().parents[1]/"ops/mainland/receive-journal.py")
receiver = importlib.util.module_from_spec(spec)
spec.loader.exec_module(receiver)

class JournalImportTests(unittest.TestCase):
    def test_media_and_stable_paragraphs(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            day="2026-11-23"
            path=root/(day+".docx")
            video=root/"assets"/day/"clip.mp4";video.parent.mkdir(parents=True);video.write_bytes(b"mp4 fixture")
            def snapshot(extra):
                buf=io.BytesIO()
                with ZipFile(buf,"w") as doc:
                    doc.writestr("word/document.xml",f'<w:document xmlns:w="{sync.W[1:-1]}" xmlns:a="{sync.A[1:-1]}" xmlns:r="{sync.R[1:-1]}"><w:body><w:p><w:r><w:t>First</w:t></w:r></w:p><w:p><a:blip r:embed="im"/></w:p><w:p><w:hyperlink r:id="video"/></w:p>{extra}</w:body></w:document>')
                    doc.writestr("word/_rels/document.xml.rels",f'<Relationships><Relationship Id="im" Target="media/x.png"/><Relationship Id="video" Target="{video.as_uri()}" TargetMode="External"/></Relationships>')
                    doc.writestr("word/media/x.png",b"photo fixture")
                return sync.snapshot(path,root,buf.getvalue())
            first=snapshot("")
            second=snapshot("<w:p><w:r><w:t>Next</w:t></w:r></w:p>")
            self.assertEqual([b["kind"] for b in first["blocks"]],["text","image","video"])
            self.assertEqual(first["blocks"],second["blocks"][:3])
            self.assertEqual(len(second["files"]),3)
            self.assertNotEqual(first["original"],second["original"])

class ExperimentDeliveryTests(unittest.TestCase):
    def test_experiment_concurrent_appends_require_a_verified_base(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            path = root / "experiment.docx"
            blank = dict(day="experiment",revision=1,source=None,original=None,base=None,edits={},blocks=[],note="original")
            source = sync.render_word(blank)
            snapshot = sync.snapshot(path, root, source, experiment=True)
            first_web = dict(snapshot,revision=2,source=base64.b64encode(source).decode(),base=snapshot["original"],edits={},note="web first")
            common = sync.render_word(first_web)
            previous = sync.snapshot(path, root, common, experiment=True)
            local = sync.render_word(dict(previous,source=base64.b64encode(common).decode(),edits={},note="Windows addition"))
            path.write_bytes(local)
            latest = dict(first_web,revision=3,base=sync.digest(common),note="web first then a second line")
            self.assertIsNone(sync.append_proposal(path,local,dict(latest,base="f"*64)))
            self.assertIsNone(sync.append_proposal(path,local,dict(latest,note="overwritten")))
            pending = [latest]
            def exchange(msg):
                if msg["op"] == "pending": return ["experiment"] if pending else []
                if msg["op"] == "pull": return pending[0]
                if msg["op"] == "ack":
                    self.assertEqual(msg["base"],sync.digest(local))
                    pending.clear()
                    return "ok"
                self.assertEqual(msg["appendRevision"],3)
                self.assertEqual(msg["base"],sync.digest(common))
                pending[0] = dict(msg,revision=4,base=msg["original"],source=base64.b64encode(local).decode(),
                                  edits={msg["tailKey"]:latest["note"]},note="")
                return "rebased"
            self.assertEqual(sync.sync(root,root/"state.json",exchange,path),0)
            self.assertEqual([b.get("text") for b in sync.snapshot(path,root,path.read_bytes(),experiment=True)["blocks"]],
                             ["original",latest["note"],"Windows addition"])

    def test_local_table_to_site_and_web_edit_back_to_same_file(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            path = root / "one.docx"
            with ZipFile(path, "w") as doc:
                doc.writestr("word/document.xml", f'<w:document xmlns:w="{sync.W[1:-1]}"><w:body><w:tbl><w:tr><w:tc><w:p><w:r><w:t>cell one</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>')
                doc.writestr("word/media/keep.png", b"unchanged")
            state = root / "experiment-state.json"
            pushed = []
            pending = []
            def exchange(msg):
                if msg["op"] == "pending": return ["experiment"] if pending else []
                if msg["op"] == "pull": return pending[0]
                if msg["op"] == "ack": pending.clear(); return "ok"
                pushed.append(msg)
                return "ok"
            self.assertEqual(sync.sync(root,state,exchange,path),0)
            source = pushed[0]
            self.assertEqual(source["day"],"experiment")
            self.assertEqual(source["blocks"][0]["text"],"cell one")
            pending.append(dict(source,revision=2,base=source["original"],source=base64.b64encode(path.read_bytes()).decode(),edits={source["blocks"][0]["id"]:"cell two"},note="web note"))
            self.assertEqual(sync.sync(root,state,exchange,path),0)
            self.assertFalse(pending)
            with ZipFile(path) as doc:
                self.assertEqual(doc.read("word/media/keep.png"),b"unchanged")
            blocks=sync.snapshot(path,root,path.read_bytes(),experiment=True)["blocks"]
            self.assertEqual([b["text"] for b in blocks],["cell two","web note"])


class WordDeliveryTests(unittest.TestCase):
    day = "2026-11-24"

    def new_web_day(self):
        return {"day": self.day, "revision": 1, "base": None, "original": None, "source": None,
                "blocks": [], "edits": {}, "note": "第一段\n\n第二段"}

    def test_web_first_day_supports_the_bot_heading_and_image_append(self):
        change = self.new_web_day()
        change["base"] = "a" * 64
        wire = json.dumps(change).encode()
        supplied = receiver.supply_daily_template(wire, self.day)
        self.assertEqual(receiver.supply_daily_template(wire, self.day), supplied)
        change = json.loads(supplied)
        self.assertEqual(change["base"], "a" * 64)
        self.assertEqual(receiver.supply_daily_template(supplied, self.day), supplied)
        self.assertEqual(receiver.supply_daily_template(b"null", self.day), b"null")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            path = sync.daily_path(root, self.day)
            raw = sync.render_word(change)
            with ZipFile(io.BytesIO(raw)) as word:
                styles = sync.ET.fromstring(word.read("word/styles.xml"))
                self.assertTrue({"Title","Heading1","Heading2"} <= {s.get(sync.W+"styleId") for s in styles})
                rels = sync.ET.fromstring(word.read("word/_rels/document.xml.rels"))
                self.assertTrue(any(r.get("Type","").endswith("/styles") for r in rels))
                body = sync.ET.fromstring(word.read("word/document.xml")).find(sync.W+"body")
                self.assertIn(self.day + " 日记", "".join(body.itertext()))
                self.assertIsNotNone(body.find(sync.W+"sectPr/"+sync.W+"pgSz"))
                self.assertIsNotNone(body.find(sync.W+"sectPr/"+sync.W+"pgMar"))
            self.assertEqual([b["text"] for b in sync.snapshot(path,root,raw)["blocks"]], [change["note"]])

    def test_web_to_word_to_web_and_lost_acknowledgement(self):
        change = self.new_web_day()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            state = root / "state.json"
            path = sync.daily_path(root, self.day)
            office_lock = path.with_name("~$" + path.name[2:])
            writes, acks = [], []
            pending = True
            lost = True

            def exchange(msg):
                nonlocal pending, lost
                if msg["op"] == "pending":
                    return [self.day] if pending else []
                if msg["op"] == "pull":
                    return change
                if msg["op"] == "ack":
                    acks.append(msg)
                    pending = False
                    if lost:
                        lost = False
                        raise ConnectionError("lost acknowledgement")
                    return "ok"
                writes.append(msg)
                return "ok"

            path.parent.mkdir(parents=True)
            office_lock.touch()
            self.assertEqual(sync.sync(root, state, exchange), 0)
            self.assertFalse(path.exists())
            office_lock.unlink()
            self.assertEqual(sync.sync(root, state, exchange), 1)
            created = path.read_bytes()
            blocks = sync.snapshot(path, root, created)["blocks"]
            self.assertEqual([b["text"] for b in blocks], [change["note"]])
            # Word was edited before the retry. The receipt must never overwrite that later edit.
            edit = dict(change, original=sync.digest(created), source=base64.b64encode(created),
                        blocks=blocks, edits={blocks[0]["id"]: "从 Word 修改"}, note="")
            path.write_bytes(sync.render_word(edit))
            self.assertEqual(sync.sync(root, state, exchange), 0)
            self.assertEqual(acks[0], acks[1])
            self.assertEqual([b["text"] for b in writes[0]["blocks"]], ["从 Word 修改"])
            self.assertEqual(sync.sync(root, state, exchange), 0)
            self.assertEqual(len(writes), 1)
            self.assertEqual(json.loads(state.read_text())[self.day], sync.stamp(path))

    def test_preserve_media_namespaces_and_resolve_against_original(self):
        change = self.new_web_day()
        source = io.BytesIO()
        with ZipFile(source, "w") as z:
            z.writestr("word/document.xml", f'<w:document xmlns:w="{sync.W[1:-1]}" xmlns:r="{sync.R[1:-1]}" xmlns:a="{sync.A[1:-1]}" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" mc:Ignorable="w14"><w:body><w:p><w:r><w:t>before</w:t></w:r><w:drawing><a:blip r:embed="pic"/></w:drawing></w:p><w:sectPr/></w:body></w:document>')
            z.writestr("word/_rels/document.xml.rels", '<Relationships><Relationship Id="pic" Target="media/x.png"/></Relationships>')
            z.writestr("word/media/x.png", b"image")
            z.writestr("word/embeddings/document.bin", b"embedding")
        raw = source.getvalue()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            path = sync.daily_path(root, self.day)
            blocks = sync.snapshot(path, root, raw)["blocks"]
            change.update(original=sync.digest(raw), source=base64.b64encode(raw), blocks=blocks,
                          edits={blocks[0]["id"]: "after", "detached":"kept"}, note="appended")
            doc = sync.render_word(change)
            self.assertEqual(doc, sync.render_word(change))
            with ZipFile(io.BytesIO(doc)) as z:
                self.assertEqual(z.read("word/media/x.png"), b"image")
                self.assertEqual(z.read("word/embeddings/document.bin"), b"embedding")
                self.assertIn(b"xmlns:w14=", z.read("word/document.xml"))
            self.assertEqual([b.get("text", b["kind"]) for b in sync.snapshot(path, root, doc)["blocks"]],
                             ["after", "image", "kept", "appended"])

    def test_daily_video_append_recovers_stale_receipt_and_lost_rebase_reply(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            path = sync.daily_path(root, self.day)
            path.parent.mkdir(parents=True)
            video = root / "assets" / self.day / "clip.mp4"
            video.parent.mkdir(parents=True)
            video.write_bytes(b"movie")
            state = root / "state.json"
            first = json.loads(receiver.supply_daily_template(json.dumps(self.new_web_day()).encode(), self.day))
            common = sync.render_word(first)
            latest = dict(first, revision=4, base=sync.digest(common), note=first["note"]+"\n第三段")
            local = io.BytesIO()
            with ZipFile(io.BytesIO(common)) as source, ZipFile(local, "w") as output:
                for item in source.infolist():
                    data = source.read(item)
                    if item.filename == "word/document.xml":
                        extra = '<w:p><w:hyperlink r:id="clip"><w:r><w:t>播放本地视频</w:t></w:r></w:hyperlink></w:p>'
                        data = data.replace(b"<w:sectPr", extra.encode()+b"<w:sectPr")
                    if item.filename == "word/_rels/document.xml.rels":
                        rel = f'<Relationship Id="clip" Target="{video.as_uri()}" TargetMode="External"/>'
                        data = data.replace(b"</Relationships>",rel.encode()+b"</Relationships>")
                    output.writestr(item, data)
            path.write_bytes(local.getvalue())
            self.assertIsNone(sync.append_proposal(path,local.getvalue(),dict(latest,note="改写"),root))
            self.assertIsNone(sync.append_proposal(path,local.getvalue(),dict(latest,base="f"*64),root))
            stale = dict(latest,revision=2,note=first["note"]+"\n草稿")
            receipt = root / "word-receipts" / (self.day+".json")
            receipt.parent.mkdir()
            data = sync.render_word(stale)
            path.with_suffix(".context-reader-tmp").write_bytes(data)
            receipt.write_text(json.dumps(dict(op="ack",day=self.day,revision=2,base=latest["base"],digest=sync.digest(data))))
            pending = [latest]
            uploads = []
            def exchange(msg):
                if msg["op"] == "pending": return [self.day] if pending else []
                if msg["op"] == "pull": return pending[0]
                if msg["op"] == "ack":
                    self.assertEqual(msg["revision"],5)
                    self.assertEqual(msg["digest"],sync.digest(path.read_bytes()))
                    pending.clear()
                    return "ok"
                receiver.validate_snapshot(msg)
                self.assertEqual(msg["appendRevision"],4)
                self.assertEqual(msg["blocks"][-1]["file"],sync.digest(b"movie"))
                uploads.append(msg)
                pending[0] = dict(msg,revision=5,base=msg["original"],source=base64.b64encode(local.getvalue()),
                                  edits={msg["tailKey"]:latest["note"]},note="")
                raise ConnectionError("lost response")
            self.assertEqual(sync.sync(root,state,exchange),1)
            self.assertEqual(path.read_bytes(),local.getvalue())
            self.assertEqual(sync.sync(root,state,exchange),0)
            self.assertFalse(receipt.exists())
            self.assertEqual(sync.sync(root,state,exchange),0)
            self.assertEqual(len(uploads),1)
            blocks = sync.snapshot(path,root,path.read_bytes())["blocks"]
            self.assertEqual([b.get("text",b["kind"]) for b in blocks],[latest["note"],"video"])

    def test_conflict_keeps_local_and_web_bytes(self):
        change = self.new_web_day()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            path = sync.daily_path(root, self.day)
            path.parent.mkdir(parents=True)
            local = sync.render_word(dict(change, note="local"))
            path.write_bytes(local)
            def exchange(msg):
                if msg["op"] == "pending": return [self.day]
                if msg["op"] == "pull": return change
                self.fail("unresolved conflict must not be acknowledged or uploaded")
            self.assertEqual(sync.sync(root, root/"state.json", exchange), 1)
            self.assertEqual(path.read_bytes(), local)
            copies = list(path.parent.glob("*.网站修订-*.docx"))
            self.assertEqual(len(copies), 1)
            self.assertEqual(copies[0].read_bytes(), sync.render_word(change))


if __name__=="__main__":
    unittest.main()
