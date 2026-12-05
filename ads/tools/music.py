"""One music bed per mood in ads.json ("beds"), shared by the ads that name it.

    OPENROUTER_API_KEY=proxy-injected python3 ads/tools/music.py [light calm ...] [--force]

Writes ads/out/music/<bed>.wav (48 kHz stereo, about 30 s). The mix trims, fades and ducks it under the voice.
"""
from __future__ import annotations

import json, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from openrouter import ADS, OUT, duration, log, music, usage  # noqa: E402

beds = json.loads((ADS / "ads.json").read_text())["beds"]
only = [a for a in sys.argv[1:] if not a.startswith("--")]
for name, prompt in beds.items():
    out = OUT / "music" / f"{name}.wav"
    if (only and name not in only) or (out.exists() and "--force" not in sys.argv):
        continue
    out.parent.mkdir(parents=True, exist_ok=True)
    before = usage()
    music(prompt, out, seed=7)
    log(f"music {name}", before, usage())
    print(name, round(duration(out), 1), "s")
