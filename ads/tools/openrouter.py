"""The two audio calls the ads use, through OpenRouter, and a spend log.

The key comes from OPENROUTER_API_KEY; in a cloud session the network proxy injects the real one, so the
variable only needs a placeholder ("proxy-injected"). Nothing here writes the key anywhere. Every call
appends a line to ads/out/cost-log.md (git-ignored) with the key's usage before and after.
"""
from __future__ import annotations

import base64, datetime as dt, json, os, subprocess, time, urllib.error, urllib.request
from pathlib import Path

API = "https://openrouter.ai/api/v1"
ADS = Path(__file__).resolve().parent.parent
OUT = ADS / "out"
TTS_MODEL = os.environ.get("ADS_TTS_MODEL", "google/gemini-3.8-flash-tts")
MUSIC_MODEL = os.environ.get("ADS_MUSIC_MODEL", "google/lyria-3-clip-preview")


def _headers() -> dict:
    return {"Authorization": f"Bearer {os.environ.get('OPENROUTER_API_KEY', 'proxy-injected')}", "Content-Type": "application/json"}


def usage() -> float:
    with urllib.request.urlopen(urllib.request.Request(f"{API}/key", headers=_headers()), timeout=30) as r:
        return float(json.load(r)["data"]["usage"])


def log(what: str, before: float, after: float) -> None:
    p = OUT / "cost-log.md"
    p.parent.mkdir(parents=True, exist_ok=True)
    if not p.exists():
        p.write_text("# Spend on the ads (OpenRouter key usage, US$)\n\n| When (UTC) | Call | Before | After | This call |\n|---|---|---:|---:|---:|\n")
    with p.open("a") as f:
        f.write(f"| {dt.datetime.now(dt.timezone.utc):%Y-%m-%d %H:%M} | {what} | {before:.4f} | {after:.4f} | {after - before:.4f} |\n")


def ffmpeg(*args: str) -> None:
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *args], check=True)


def speak(text: str, voice: str, instructions: str, out: Path) -> None:
    """One line of speech as 48 kHz mono WAV, leading and trailing silence trimmed to 60 ms."""
    body = {"model": TTS_MODEL, "voice": voice, "input": text, "instructions": instructions,
            "response_format": "pcm", "provider": {"data_collection": "deny"}}
    req = urllib.request.Request(f"{API}/audio/speech", data=json.dumps(body).encode(), headers=_headers())
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                audio, ctype = r.read(), r.headers.get("Content-Type", "")
            break
        except urllib.error.HTTPError as e:
            # 402 "in-flight budget" means other requests are still holding a reservation: wait and retry
            if attempt == 4 or not (e.code >= 500 or e.code in (402, 429)):
                raise SystemExit(f"speech {e.code}: {e.read()[:300]!r}")
            time.sleep(5 * (attempt + 1))
    rate = next((p.split("=")[1] for p in ctype.split(";") if p.strip().startswith("rate=")), "24000")
    raw = out.with_suffix(".pcm")
    raw.write_bytes(audio)
    trim = "silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.06"
    ffmpeg("-f", "s16le", "-ar", rate, "-ac", "1", "-i", str(raw),
           "-af", f"{trim},areverse,{trim},areverse", "-ar", "48000", "-ac", "1", str(out))
    raw.unlink()


def music(prompt: str, out: Path, seed: int | None = None) -> None:
    """A Lyria clip (about 30 s) as 48 kHz stereo WAV."""
    body = {"model": MUSIC_MODEL, "messages": [{"role": "user", "content": prompt}],
            "modalities": ["audio", "text"], "audio": {"format": "wav"}, "stream": True}
    if seed is not None:
        body["seed"] = seed
    req = urllib.request.Request(f"{API}/chat/completions", data=json.dumps(body).encode(), headers=_headers())
    chunks, fmt = [], "wav"
    with urllib.request.urlopen(req, timeout=600) as r:
        for raw in r:
            line = raw.decode().strip()
            if not line.startswith("data:") or line == "data: [DONE]":
                continue
            for c in json.loads(line[5:]).get("choices", []):
                a = c.get("delta", {}).get("audio") or {}
                if a.get("data"):
                    chunks.append(a["data"])
                fmt = a.get("format") or fmt
    src = out.with_suffix(f".src.{fmt}")
    src.write_bytes(b"".join(base64.b64decode(c) for c in chunks))
    pre = ["-f", "s16le", "-ar", "48000", "-ac", "2"] if fmt in ("pcm", "pcm16") else []
    ffmpeg(*pre, "-i", str(src), "-ar", "48000", "-ac", "2", str(out))
    src.unlink()


def duration(p: Path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                       capture_output=True, text=True, check=True)
    return float(r.stdout.strip())
