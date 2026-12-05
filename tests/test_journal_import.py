"""Private fixture-free checks for the daily Word importer."""
import importlib.util
import io
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

spec = importlib.util.spec_from_file_location("journal_sync", Path(__file__).resolve().parents[1]/"scripts/sync-clawbot-journal.py")
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)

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

if __name__=="__main__":
    unittest.main()
