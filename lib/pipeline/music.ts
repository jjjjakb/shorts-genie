import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";

const run = promisify(execFile);

/** Resolve an ffmpeg binary: system PATH first, then the ffmpeg-static package. */
let ffmpegPath: string | null = null;
function ffmpeg(): string {
  if (ffmpegPath) return ffmpegPath;
  ffmpegPath = "ffmpeg";
  try {
    const req = createRequire(import.meta.url);
    const p = req("ffmpeg-static") as unknown as string;
    if (p && typeof p === "string") ffmpegPath = p;
  } catch {
    /* system ffmpeg */
  }
  return ffmpegPath;
}

export interface TrackDef {
  id: string;
  label: string;
  bpm: number;
  root: number; // MIDI note of root
  minor: boolean;
  pad: "warm" | "dark" | "bright" | "airy";
  pulse: boolean; // sidechain-ish pulsing
}

export const TRACKS: TrackDef[] = [
  { id: "lofi-chill", label: "Lo-Fi Chill", bpm: 74, root: 57, minor: true, pad: "warm", pulse: false },
  { id: "cinematic-tension", label: "Cinematic Tension", bpm: 96, root: 50, minor: true, pad: "dark", pulse: true },
  { id: "upbeat-pop", label: "Upbeat Pop", bpm: 116, root: 60, minor: false, pad: "bright", pulse: true },
  { id: "dark-ambient", label: "Dark Ambient", bpm: 60, root: 45, minor: true, pad: "airy", pulse: false },
];

export function getTrack(id: string): TrackDef {
  return TRACKS.find((t) => t.id === id) ?? TRACKS[0];
}

const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** minor/major triad + 7th chord tones */
function chord(root: number, minor: boolean): number[] {
  return minor
    ? [root, root + 3, root + 7, root + 10]
    : [root, root + 4, root + 7, root + 11];
}

/**
 * Procedurally synthesizes a seamless background loop with ffmpeg's
 * aevalsrc — always available, zero external assets, royalty-free.
 * Falls back to generated silence if anything fails.
 */
export async function synthesizeMusic(
  trackId: string,
  durationSeconds: number,
): Promise<Buffer> {
  const track = getTrack(trackId);
  const dur = Math.max(10, Math.ceil(durationSeconds) + 2);
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "sg-music-"));
  const out = path.join(tmp, "music.mp3");

  const tones = chord(track.root, track.minor);
  const beat = 60 / track.bpm;
  const bar = beat * 4;

  const padWaves = { warm: "sin", dark: "sin", bright: "triangle", airy: "sin" } as const;
  const wave = padWaves[track.pad];

  // chord pad: stacked notes with slow attack, alternating inversion per bar
  const padExpr = tones
    .map((n, i) => {
      const f = midiToFreq(n - 12); // one octave down for body
      const slow = 0.5 + 0.5 * Math.sin(i * 1.7); // static detune-ish level per voice
      return `${wave === "triangle" ? "sin(2*PI*" + f + "*t)+0.5*sin(2*PI*" + f * 2 + "*t)" : "sin(2*PI*" + f + "*t)"}*${(0.16 * slow).toFixed(3)}`;
    })
    .join("+");

  // gentle root pulse on each beat (sidechain feel when pulse=true)
  const rootF = midiToFreq(track.root - 24);
  const pulseExpr = track.pulse
    ? `+sin(2*PI*${rootF}*t)*0.22*pow(max(0,sin(2*PI*t/${beat})),3)`
    : `+sin(2*PI*${rootF}*t)*0.15*(0.6+0.4*sin(2*PI*t/${bar}))`;

  // airy shimmer on top every bar
  const topF = midiToFreq(track.root + (track.minor ? 15 : 16));
  const shimmer = track.pad === "airy" || track.pad === "bright"
    ? `+sin(2*PI*${topF}*t)*0.05*(0.5+0.5*sin(2*PI*t/${bar}))`
    : "";

  const expr = `(${padExpr}${pulseExpr}${shimmer})`;

  try {
    await run(ffmpeg(), [
      "-y",
      "-f", "lavfi",
      "-i", `aevalsrc=${expr.replace(/"/g, "")}:s=44100:d=${dur}`,
      "-af",
      `lowpass=f=2600,volume=0.8,afade=t=in:d=1.2,afade=t=out:st=${dur - 2}:d=2`,
      "-codec:a", "libmp3lame",
      "-q:a", "5",
      out,
    ], { timeout: 60_000, maxBuffer: 16 * 1024 * 1024 });
    const buf = await fs.readFile(out);
    await fs.rm(tmp, { recursive: true, force: true });
    return buf;
  } catch (e) {
    console.error("[music] synthesis failed, using silence", e);
    try {
      await run(ffmpeg(), [
        "-y", "-f", "lavfi", "-i", `anullsrc=r=44100:cl=stereo:d=${dur}`,
        "-codec:a", "libmp3lame", "-q:a", "5", out,
      ], { timeout: 30_000, maxBuffer: 16 * 1024 * 1024 });
      const buf = await fs.readFile(out);
      await fs.rm(tmp, { recursive: true, force: true });
      return buf;
    } catch {
      await fs.rm(tmp, { recursive: true, force: true });
      return Buffer.alloc(0);
    }
  }
}

/** Short riser SFX synthesized the same way. */
export async function synthesizeSfx(kind: "riser" | "boom" = "riser"): Promise<Buffer> {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "sg-sfx-"));
  const out = path.join(tmp, "sfx.mp3");
  const expr =
    kind === "riser"
      ? "sin(2*PI*(200+800*t/1.4)*t)*0.3*(t/1.4)"
      : "sin(2*PI*60*t)*0.5*exp(-4*t)";
  try {
    await run(ffmpeg(), [
      "-y", "-f", "lavfi", "-i", `aevalsrc=${expr}:s=44100:d=${kind === "riser" ? 1.4 : 1.0}`,
      "-af", "afade=t=out:st=0.6:d=0.8",
      "-codec:a", "libmp3lame", "-q:a", "5", out,
    ], { timeout: 30_000, maxBuffer: 16 * 1024 * 1024 });
    const buf = await fs.readFile(out);
    await fs.rm(tmp, { recursive: true, force: true });
    return buf;
  } catch {
    await fs.rm(tmp, { recursive: true, force: true });
    return Buffer.alloc(0);
  }
}

/**
 * Estimates MP3 duration by scanning MPEG frame headers (no ffprobe needed).
 * Returns 0 when parsing fails.
 */
export async function audioDuration(buf: Buffer): Promise<number> {
  try {
    return mp3Duration(buf);
  } catch {
    return 0;
  }
}

const BITRATES: Record<number, number[]> = {
  // MPEG1: [V1L3, V1L2, V1L1], MPEG2/2.5 handled by index
  3: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0],
};
const SAMPLE_RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  0: [11025, 12000, 8000],
};

function mp3Duration(buf: Buffer): number {
  let i = 0;
  // skip ID3v2
  if (buf.length > 10 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    const size =
      ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
    i = 10 + size;
  }
  let duration = 0;
  while (i < buf.length - 4) {
    if (buf[i] === 0xff && (buf[i + 1] & 0xe0) === 0xe0) {
      const version = (buf[i + 1] >> 3) & 0x3; // 3=MPEG1 2=MPEG2 0=MPEG2.5
      const layer = (buf[i + 1] >> 1) & 0x3; // 1 = Layer III
      const brIdx = (buf[i + 2] >> 4) & 0xf;
      const srIdx = (buf[i + 2] >> 2) & 0x3;
      const pad = (buf[i + 2] >> 1) & 0x1;
      if (version === 1 || layer !== 1 || brIdx === 0 || brIdx === 15 || srIdx === 3) {
        i++;
        continue;
      }
      const bitrate = BITRATES[3][brIdx] * 1000 * (version === 3 ? 1 : 1); // table for L3 is same index set
      const sr = SAMPLE_RATES[version][srIdx];
      const coef = version === 3 ? 144 : 72;
      const frameLen = Math.floor((coef * bitrate) / sr) + pad;
      const samples = version === 3 ? 1152 : 576;
      duration += samples / sr;
      i += Math.max(1, frameLen);
    } else {
      i++;
    }
  }
  return duration;
}
