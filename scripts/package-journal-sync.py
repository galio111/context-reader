"""Build the Windows update bundled for download from the private site."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

scripts = Path(__file__).resolve().parent
destination = scripts.parent / "public/downloads/context-reader-journal-windows.zip"
launcher = """@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-journal-sync.ps1"
if errorlevel 1 echo Update needs attention. See the message above.
pause
"""
with ZipFile(destination, "w") as archive:
    for name, source in [
        ("Upgrade.cmd", launcher),
        ("install-journal-sync.ps1", (scripts / "install-journal-sync.ps1").read_text("utf-8")),
        ("sync-clawbot-journal.py", (scripts / "sync-clawbot-journal.py").read_text("utf-8")),
    ]:
        entry = ZipInfo(name)
        entry.compress_type = ZIP_DEFLATED
        archive.writestr(entry, source.replace("\n", "\r\n").encode("utf-8"))
