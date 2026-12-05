// Render the ads to MP4: frames from the scene (window.render(t), so every run is identical), the voice lines
// and the narrator placed at the scene's own cue times, the mood's music bed ducked under the voice, a soft tap
// on each tap, loudness to -14 LUFS for Reels.
//
//   node ads/tools/render.mjs [a01 a02 ...] [--size 540|1080] [--fps 24] [--at 1.0,4.5]
//
// --size 540 (default) is the review preview; 1080 is the upload size. --at T1,T2 (or --at keys) writes only stills
// (ads/out/stills/<id>-<t>.png), for a contact sheet or a quick look. Needs voice.py, music.py and shots.ts run
// first. Output: ads/out/video/<id>-<size>.mp4.

import { createServer } from "node:http";
import { mkdirSync, readFileSync, rmSync, existsSync, writeFileSync } from "node:fs";
import { extname, join, normalize, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ADS = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ADS, "out");
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d);
const size = Number(opt("size", 540)), fps = Number(opt("fps", 24)), at = opt("at", "");
const flagValues = new Set(["--size", "--fps", "--at"].flatMap((f) => (args.includes(f) ? [args[args.indexOf(f) + 1]] : [])));
const spec = JSON.parse(readFileSync(join(ADS, "ads.json"), "utf8"));
const ids = args.filter((a) => !a.startsWith("--") && !flagValues.has(a));
const ads = spec.ads.filter((a) => !ids.length || ids.includes(a.id));

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const server = createServer((req, res) => {
  const file = normalize(join(ADS, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  if (!file.startsWith(ADS) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/scene/index.html`;
const ff = (...a) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...a], { stdio: ["ignore", "inherit", "inherit"] });

// one soft tap, made here rather than downloaded
const tap = join(OUT, "sfx", "tap.wav");
if (!existsSync(tap)) {
  mkdirSync(dirname(tap), { recursive: true });
  ff("-f", "lavfi", "-i", "aevalsrc=0.5*sin(2*PI*1500*t)*exp(-70*t)+0.25*sin(2*PI*3100*t)*exp(-110*t):s=48000:d=0.12", "-ac", "1", tap);
}

const browser = await chromium.launch();
async function one(ad) {
  const page = await browser.newPage({ viewport: { width: size, height: Math.round((size * 16) / 9) }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${base}?ad=${ad.id}`);
  await page.evaluate(() => window.ready);
  if (errors.length) throw new Error(`${ad.id}: ${errors.join("; ")}`);
  const cues = await page.evaluate(() => window.cues());
  if (at) {
    mkdirSync(join(OUT, "stills"), { recursive: true });
    // --at keys: the four moments a reviewer looks at (the hook, the problem, the result, the end card)
    const times = at === "keys" ? [cues.lines[0] + 1.3, (cues.lines[1] + Math.min(cues.phone, cues.lines[2] ?? cues.phone)) / 2 + 0.6, cues.slides[1] + 1.1, cues.dur - 0.5]
      : at.split(",").map(Number);
    for (const t of times) {
      const tt = t < 0 ? cues.dur + t : t;
      await page.evaluate((x) => window.render(x), tt);
      await page.screenshot({ path: join(OUT, "stills", `${ad.id}-${tt.toFixed(1)}.png`) });
    }
    await page.close();
    return cues;
  }
  const frames = join(OUT, "frames", `${ad.id}-${size}`);
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  const n = Math.round(cues.dur * fps);
  for (let i = 0; i < n; i++) {
    await page.evaluate((x) => window.render(x), i / fps);
    await page.screenshot({ path: join(frames, `${String(i).padStart(5, "0")}.jpg`), type: "jpeg", quality: 90 });
  }
  await page.close();

  // the mix
  const vo = join(OUT, "vo", ad.id);
  const voices = [...ad.lines.map((_, k) => join(vo, `${k}.wav`)), join(OUT, "vo", "narrator.wav")];
  const starts = [...cues.lines, cues.narrator];
  const inputs = [...voices, join(OUT, "music", `${ad.bed}.wav`), tap];
  const ms = (s) => Math.round(s * 1000);
  const nv = voices.length, bed = nv, tp = nv + 1, D = cues.dur;
  const f = [];
  voices.forEach((_, i) => f.push(`[${i}:a]aresample=48000,adelay=${ms(starts[i])}:all=1[v${i}]`));
  f.push(`${voices.map((_, i) => `[v${i}]`).join("")}amix=inputs=${nv}:normalize=0,apad=whole_dur=${D}[vo]`);
  f.push(`[vo]asplit=2[vom][vok]`);
  f.push(`[${bed}:a]atrim=0:${D},asetpts=N/SR/TB,volume=-15dB,afade=t=in:d=0.3,afade=t=out:st=${(D - 1.4).toFixed(2)}:d=1.4,pan=mono|c0=0.5*c0+0.5*c1[bg]`);
  f.push(`[bg][vok]sidechaincompress=threshold=0.02:ratio=6:attack=15:release=400[bgd]`);
  f.push(`[${tp}:a]asplit=${cues.taps.length}${cues.taps.map((_, i) => `[t${i}]`).join("")}`);
  cues.taps.forEach((t, i) => f.push(`[t${i}]adelay=${ms(t)}:all=1[td${i}]`));
  f.push(`${cues.taps.map((_, i) => `[td${i}]`).join("")}amix=inputs=${cues.taps.length}:normalize=0,volume=-6dB[tps]`);
  f.push(`[vom][bgd][tps]amix=inputs=3:normalize=0:duration=first,atrim=0:${D},loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[mix]`);
  const mix = join(OUT, "frames", `${ad.id}-${size}.wav`);
  ff(...inputs.flatMap((p) => ["-i", p]), "-filter_complex", f.join(";"), "-map", "[mix]", "-ac", "2", mix);

  mkdirSync(join(OUT, "video"), { recursive: true });
  const mp4 = join(OUT, "video", `${ad.id}-${size}.mp4`);
  ff("-framerate", String(fps), "-i", join(frames, "%05d.jpg"), "-i", mix, "-map", "0:v", "-map", "1:a", "-t", String(D),
    "-c:v", "libx264", "-preset", size > 600 ? "slow" : "veryfast", "-crf", size > 600 ? "18" : "23", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", mp4);
  rmSync(frames, { recursive: true, force: true });
  rmSync(mix, { force: true });
  console.log(`${ad.id} ${ad.name} ${D.toFixed(1)}s -> ${mp4.slice(ADS.length + 1)}`);
  return cues;
}

const all = {};
const queue = [...ads];
await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => { for (let a; (a = queue.shift()); ) all[a.id] = await one(a); }));
writeFileSync(join(OUT, "cues.json"), JSON.stringify(all, null, 1));
await browser.close();
server.close();
