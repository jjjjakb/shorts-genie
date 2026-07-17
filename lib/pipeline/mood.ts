import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const run = promisify(execFile);

/** Simple in-process cache so repeated moods don't re-run rembg. */
const cache = new Map<string, string>();

/**
 * Renders a large emoji to PNG and removes its background with rembg
 * (shortsgenie-style mood mascot). Falls back to the raw emoji PNG if
 * rembg/onnxruntime is unavailable. Returns base64 PNG or undefined when
 * the mood is "none" / rendering is impossible.
 */
export async function generateMoodCutout(mood: string): Promise<string | undefined> {
  if (!mood || mood === "none") return undefined;
  if (cache.has(mood)) return cache.get(mood);

  try {
    // dynamic import so the module loads lazily (canvas native binding)
    const { createCanvas } = await import("canvas");
    const canvas = createCanvas(512, 512);
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, 512, 512);
    ctx.font = "420px 'Apple Color Emoji','Noto Color Emoji','Segoe UI Emoji',sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const emoji = EMOJI_MAP[mood] ?? "🤔";
    ctx.fillText(emoji, 256, 280);
    const png = canvas.toBuffer("image/png");

    const cut = await removeBackground(png);
    const out = (cut ?? png).toString("base64");
    cache.set(mood, out);
    return out;
  } catch (e) {
    console.warn("[mood] cutout unavailable:", (e as Error).message);
    return undefined;
  }
}

const EMOJI_MAP: Record<string, string> = {
  curious: "🤔",
  shocked: "😱",
  "mind-blown": "🤯",
  thinking: "🧠",
  laughing: "😂",
  angry: "😡",
  clapping: "👏",
};

async function removeBackground(png: Buffer): Promise<Buffer | undefined> {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "sg-rembg-"));
  const input = path.join(tmp, "in.png");
  const output = path.join(tmp, "out.png");
  try {
    await fs.writeFile(input, png);
    await run("python3", ["-m", "rembg.cli", "i", input, output], {
      timeout: 120_000,
      maxBuffer: 16 * 1024 * 1024,
    });
    return await fs.readFile(output);
  } catch {
    return undefined;
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}
