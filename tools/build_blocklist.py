"""Builds newtab/blocklist.json: the ad and tracker addresses the ad blocker refuses.
Run again to refresh it:  python tools/build_blocklist.py
Sources: EasyList + EasyPrivacy (easylist.to, GPLv3 / CC BY-SA 3.0)."""
import json, re, urllib.request
from pathlib import Path
EASY = ["https://easylist.to/easylist/easylist.txt", "https://easylist.to/easylist/easyprivacy.txt"]
# The biggest ad networks: the lists above block them with finer rules that this script does not read.
MORE = "doubleclick.net googlesyndication.com googleadservices.com googletagservices.com google-analytics.com amazon-adsystem.com adnxs.com criteo.com criteo.net taboola.com outbrain.com pubmatic.com rubiconproject.com openx.net casalemedia.com scorecardresearch.com".split()
NAME = re.compile(r"(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]")
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=60).read().decode("utf-8", "ignore")
found, allowed = set(), set()
for url in EASY:
    for line in get(url).splitlines():
        m = re.fullmatch(r"(@@)?\|\|([^/^*$|]+)\^(?:\$(third-party|3p))?", line.strip())
        if m and NAME.fullmatch(m[2]):
            (allowed if m[1] else found).add(m[2])
found -= allowed
found |= set(MORE)
# A parent address already covers its sub-addresses.
keep = sorted(d for d in found if not any(".".join(d.split(".")[i:]) in found for i in range(1, d.count(".") + 1)))
assert 5000 < len(keep) < 200000, f"odd list size: {len(keep)}"
rules = [{"id": 1, "priority": 1, "action": {"type": "block"}, "condition": {"requestDomains": keep, "domainType": "thirdParty"}}]
out = Path(__file__).parent.parent / "newtab" / "blocklist.json"
out.write_text(json.dumps(rules, separators=(",", ":")), encoding="utf-8")
print(len(keep), "addresses,", out.stat().st_size // 1024, "KB;", [d in keep for d in ("doubleclick.net", "googlesyndication.com", "google-analytics.com")])
