"use client";

import type { VideoJob, WordCaption, CaptionStyle } from "./types";

/**
 * Client-side video renderer.
 *
 * Draws every frame to a canvas (Ken Burns on scene images, animated
 * word-by-word captions, emoji mascot pop-ins, progress bar) and mixes
 * voiceover + ducked music + riser SFX with WebAudio, capturing both into
 * a single MediaRecorder MP4/WebM. Runs fully in the browser so it works
 * on serverless hosts without ffmpeg.
 */

export interface RenderResult {
  blob: Blob;
  url: string;
  mimeType: string;
  ext: string;
}

const W = 720;
const H = 1280;
const FPS = 30;

export async function renderVideo(
  job: VideoJob,
  onProgress: (p: number) => void,
): Promise<RenderResult> {
  const { script, audioBase64, captions, musicBase64, sfxBase64, moodCutoutBase64 } =
    job.assets;
  if (!script || !audioBase64 || !captions) throw new Error("Missing assets");

  // ── Decode assets ────────────────────────────────────────────────
  const images = await Promise.all(
    script.scenes.map((s) => loadImage(s.imageBase64)),
  );
  const moodImg = await loadImage(moodCutoutBase64, true);

  const audioCtx = new AudioContext();
  const voiceBuf = await decodeB64(audioCtx, audioBase64);
  const musicBuf = musicBase64 ? await decodeB64(audioCtx, musicBase64) : null;
  const sfxBuf = sfxBase64 ? await decodeB64(audioCtx, sfxBase64) : null;

  const duration = voiceBuf.duration;

  // ── Canvas ───────────────────────────────────────────────────────
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  await document.fonts?.ready;

  // ── Audio graph ──────────────────────────────────────────────────
  const dest = audioCtx.createMediaStreamDestination();
  const master = audioCtx.createGain();
  master.gain.value = 1;
  master.connect(dest);

  const voiceSrc = audioCtx.createBufferSource();
  voiceSrc.buffer = voiceBuf;
  const voiceGain = audioCtx.createGain();
  voiceGain.gain.value = 1;
  voiceSrc.connect(voiceGain).connect(master);

  if (musicBuf) {
    const musicSrc = audioCtx.createBufferSource();
    musicSrc.buffer = musicBuf;
    musicSrc.loop = true;
    const musicGain = audioCtx.createGain();
    musicGain.gain.value = job.musicVolume * 0.5;
    musicSrc.connect(musicGain).connect(master);
    musicSrc.start(0);
    // gentle duck at end
    musicGain.gain.setValueAtTime(job.musicVolume * 0.5, Math.max(0, duration - 1.5));
    musicGain.gain.linearRampToValueAtTime(0.0001, duration);
  }

  if (sfxBuf) {
    const sfxSrc = audioCtx.createBufferSource();
    sfxSrc.buffer = sfxBuf;
    const sfxGain = audioCtx.createGain();
    sfxGain.gain.value = 0.5;
    sfxSrc.connect(sfxGain).connect(master);
    sfxSrc.start(Math.max(0, duration - 1.6)); // riser into the CTA
  }

  // ── Capture ──────────────────────────────────────────────────────
  const canvasStream = canvas.captureStream(FPS);
  const tracks = [...canvasStream.getVideoTracks(), ...dest.stream.getAudioTracks()];
  const mixed = new MediaStream(tracks);

  const mimeType = pickMime();
  const recorder = new MediaRecorder(mixed, {
    mimeType,
    videoBitsPerSecond: 5_000_000,
    audioBitsPerSecond: 128_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);

  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  // ── Scene timing ─────────────────────────────────────────────────
  const sceneStarts: number[] = [];
  let acc = 0;
  for (const s of script.scenes) {
    sceneStarts.push(acc);
    acc += s.durationSeconds;
  }
  const sceneOf = (t: number) => {
    let i = 0;
    for (let k = 0; k < sceneStarts.length; k++) {
      if (t >= sceneStarts[k]) i = k;
    }
    return i;
  };

  // ── Render loop ──────────────────────────────────────────────────
  const t0 = audioCtx.currentTime + 0.1;
  voiceSrc.start(t0);
  recorder.start(250);

  let raf = 0;
  let cancelled = false;

  const draw = () => {
    const t = audioCtx.currentTime - t0;
    if (t >= duration || cancelled) {
      try {
        recorder.stop();
      } catch {}
      voiceSrc.stop();
      audioCtx.close().catch(() => {});
      return;
    }

    const si = sceneOf(t);
    const scene = script.scenes[si];
    const st = sceneStarts[si];
    const local = (t - st) / scene.durationSeconds;

    drawScene(ctx, images[si], scene.camera, local);
    drawGrain(ctx, t);
    drawProgressBar(ctx, t / duration);
    drawCaptions(ctx, captions, t, job.captionStyle);
    if (moodImg) drawMood(ctx, moodImg, scene.mood, job.mood, local);
    drawVignette(ctx);

    onProgress(t / duration);
    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);

  const blob = await done;
  const ext = mimeType.includes("mp4") ? "mp4" : "webm";
  return { blob, url: URL.createObjectURL(blob), mimeType, ext };
}

// ─── drawing helpers ────────────────────────────────────────────────

function drawScene(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  camera: string,
  local: number,
) {
  ctx.fillStyle = "#0a0a0f";
  ctx.fillRect(0, 0, W, H);
  if (!img) {
    // gradient fallback
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#1b2340");
    g.addColorStop(1, "#0a0a0f");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    return;
  }
  // cover-fit with ken burns
  const scale0 = Math.max(W / img.width, H / img.height);
  let scale = scale0 * 1.08;
  let dx = 0;
  let dy = 0;
  const drift = 0.14;
  if (camera === "zoom-in") scale = scale0 * (1.05 + drift * local);
  else if (camera === "zoom-out") scale = scale0 * (1.05 + drift * (1 - local));
  else if (camera === "pan-left") dx = -W * 0.06 * local;
  else if (camera === "pan-right") dx = -W * 0.06 * (1 - local);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, (W - dw) / 2 + dx, (H - dh) / 2 + dy, dw, dh);
}

function drawCaptions(
  ctx: CanvasRenderingContext2D,
  captions: WordCaption[],
  t: number,
  style: CaptionStyle,
) {
  const idx = captions.findIndex((w) => t >= w.start && t < w.end);
  if (idx === -1) return;

  // group into pages of ~4 words ending at punctuation
  const pages: number[][] = [];
  let cur: number[] = [];
  captions.forEach((w, i) => {
    cur.push(i);
    if (cur.length >= 4 || /[.!?…]$/.test(w.word)) {
      pages.push(cur);
      cur = [];
    }
  });
  if (cur.length) pages.push(cur);

  const page = pages.find((p) => p.includes(idx));
  if (!page) return;

  const cy = H * style.position;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const font = `${style.size}px '${style.fontFamily}', Impact, sans-serif`;

  // measure page
  ctx.font = font;
  const widths = page.map((i) => ctx.measureText(captions[i].word.toUpperCase()).width);
  const gap = style.size * 0.35;
  const totalW = widths.reduce((a, b) => a + b, 0) + gap * (page.length - 1);
  let x = W / 2 - totalW / 2;

  page.forEach((capIdx, k) => {
    const cap = captions[capIdx];
    const isActive = capIdx === idx;
    const wordW = widths[k];
    const cx = x + wordW / 2;

    // pop animation on active word
    let s = 1;
    if (isActive && style.animation === "pop") {
      const age = (t - cap.start) / Math.max(0.05, cap.end - cap.start);
      s = 1 + 0.25 * Math.max(0, 1 - age * 3);
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.font = font;
    if (style.shadow) {
      ctx.shadowColor = "rgba(0,0,0,0.9)";
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 3;
    }
    const color = isActive
      ? style.colors[0]
      : style.colors[(k % (style.colors.length - 1)) + 1] ?? style.colors[0];
    ctx.lineWidth = style.stroke;
    ctx.strokeStyle = "rgba(0,0,0,0.95)";
    ctx.lineJoin = "round";
    ctx.strokeText(cap.word.toUpperCase(), 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(cap.word.toUpperCase(), 0, 0);
    ctx.restore();

    x += wordW + gap;
  });
}

function drawMood(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  sceneMood: string,
  jobMood: string,
  local: number,
) {
  if (jobMood === "none") return;
  // pop in during the first 20% of each scene, wobble, then fade
  const size = 170;
  const x = W - size - 24;
  const y = H * 0.18;
  let alpha = 1;
  let s = 1;
  if (local < 0.12) {
    s = local / 0.12;
    alpha = s;
  } else if (local > 0.85) {
    alpha = Math.max(0, (1 - local) / 0.15);
  }
  const wob = Math.sin(local * Math.PI * 4) * 0.06;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x + size / 2, y + size / 2);
  ctx.rotate(wob);
  ctx.scale(s, s);
  ctx.drawImage(img, -size / 2, -size / 2, size, size);
  ctx.restore();
}

function drawProgressBar(ctx: CanvasRenderingContext2D, p: number) {
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.fillRect(0, H - 6, W, 6);
  ctx.fillStyle = "#FFFF00";
  ctx.fillRect(0, H - 6, W * Math.min(1, p), 6);
}

function drawVignette(ctx: CanvasRenderingContext2D) {
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.75);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function drawGrain(ctx: CanvasRenderingContext2D, t: number) {
  // cheap animated grain: translucent random dots
  ctx.save();
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = "#fff";
  const n = 140;
  const seed = Math.floor(t * 12);
  for (let i = 0; i < n; i++) {
    const x = ((Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453) % 1 + 1) % 1 * W;
    const y = ((Math.sin(i * 39.346 + seed * 11.135) * 24634.6345) % 1 + 1) % 1 * H;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.restore();
}

// ─── utils ──────────────────────────────────────────────────────────

function loadImage(b64?: string, optional = false): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!b64) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => (optional ? resolve(null) : resolve(null));
    img.src = `data:image/png;base64,${b64}`;
  });
}

async function decodeB64(ctx: AudioContext, b64: string): Promise<AudioBuffer> {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return ctx.decodeAudioData(bytes.buffer);
}

function pickMime(): string {
  const candidates = [
    'video/mp4;codecs="avc1.42E01E,mp4a.40.2"',
    "video/mp4",
    'video/webm;codecs="h264,opus"',
    "video/webm",
  ];
  for (const m of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) return m;
  }
  return "video/webm";
}
