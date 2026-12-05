"""Trigger the private sleep sync job without passing a credential on the command line."""
import json
import os
from urllib.request import Request, urlopen

request = Request("https://context-reader.com/api/cron/sleep-sync", method="POST",
                  headers={"Authorization": "Bearer " + os.environ["CRON_SECRET"]})
with urlopen(request, timeout=55) as response:
    result = json.load(response)
if result.get("ok") is not True:
    raise SystemExit("Sleep sync did not complete")
print("Sleep connection active:", bool(result["connected"]), "nights processed:", result["count"])
