"""Record every ad's lines and the narrator's sign-off, one call per line, so each line's start and end are
known exactly (captions and cuts follow them) without splitting a long take on silences.

    OPENROUTER_API_KEY=proxy-injected python3 ads/tools/voice.py [a01 a02 ...] [--force]

Writes ads/out/vo/<id>/<k>.wav, ads/out/vo/narrator.wav and ads/out/vo/<id>/lines.json (durations).
A line already recorded is kept unless --force; re-record one line by deleting its file.
"""
from __future__ import annotations

import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from openrouter import ADS, OUT, duration, log, speak, usage  # noqa: E402

spec = json.loads((ADS / "ads.json").read_text())
force = "--force" in sys.argv
only = [a for a in sys.argv[1:] if not a.startswith("--")]
ads = [a for a in spec["ads"] if not only or a["id"] in only]
base = spec["voiceBase"]

jobs = []
nar = spec["narrator"]
nar_out = OUT / "vo" / "narrator.wav"
if force or not nar_out.exists():
    jobs.append((nar["say"], nar["voice"], f"{base} Speaker: {nar['mood']}.", nar_out))
for a in ads:
    for k, line in enumerate(a["lines"]):
        out = OUT / "vo" / a["id"] / f"{k}.wav"
        if force or not out.exists():
            jobs.append((line["say"], a["voice"], f"{base} Speaker: {a['scene']} This line: {line['mood']}.", out))

before = usage()
for _, _, _, out in jobs:
    out.parent.mkdir(parents=True, exist_ok=True)
with ThreadPoolExecutor(int(__import__('os').environ.get('ADS_PARALLEL', '1'))) as pool:
    for out in pool.map(lambda j: (speak(*j), j[3])[1], jobs):
        print("recorded", out.relative_to(ADS))
if jobs:
    log(f"speech x{len(jobs)} ({', '.join(sorted({a['id'] for a in ads}))})", before, usage())

for a in ads:
    d = [round(duration(OUT / "vo" / a["id"] / f"{k}.wav"), 3) for k in range(len(a["lines"]))]
    (OUT / "vo" / a["id"] / "lines.json").write_text(json.dumps({"lines": d, "narrator": round(duration(nar_out), 3)}))
    print(a["id"], d, "narrator", round(duration(nar_out), 2))
