import { NextRequest, NextResponse } from "next/server";
import { createJob, updateJob, setJobError } from "@/lib/store";
import { generateScript } from "@/lib/pipeline/script";
import { generateVoiceover } from "@/lib/pipeline/voiceover";
import { generateCaptions, estimateDuration } from "@/lib/pipeline/captions";
import { generateVisuals } from "@/lib/pipeline/visuals";
import { synthesizeMusic, synthesizeSfx, audioDuration } from "@/lib/pipeline/music";
import { generateMoodCutout } from "@/lib/pipeline/mood";
import type { GenerateRequest } from "@/lib/types";
import { DEFAULT_CAPTION_STYLE } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  let body: GenerateRequest;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const job = createJob({
    status: "queued",
    progress: 0,
    niche: body.niche || "History facts",
    style: body.style || "cinematic",
    durationTarget: clamp(body.durationTarget ?? 45, 15, 90),
    voice: body.voice || "21m00Tcm4TlvDq8ikWAM",
    mood: body.mood || "curious",
    music: body.music || "lofi-chill",
    musicVolume: clamp(body.musicVolume ?? 0.18, 0, 1),
    captionStyle: body.captionStyle ?? DEFAULT_CAPTION_STYLE,
    ttsRate: clamp(body.ttsRate ?? 1.05, 0.5, 2),
    assets: {},
  });

  // Fire-and-forget pipeline; client polls /api/jobs/[jobId]
  runPipeline(job.id, body).catch((err) => {
    console.error("[pipeline] fatal", err);
    setJobError(job.id, err instanceof Error ? err.message : String(err));
  });

  return NextResponse.json({ jobId: job.id });
}

async function runPipeline(jobId: string, body: GenerateRequest) {
  // 1 ─ Script
  updateJob(jobId, { status: "script", progress: 0.05 });
  const script = await generateScript({ ...body, durationTarget: clamp(body.durationTarget ?? 45, 15, 90) });
  updateJob(jobId, { progress: 0.2, assets: { script } });

  // 2 ─ Voiceover
  updateJob(jobId, { status: "voiceover", progress: 0.25 });
  const narration = script.narration;
  const vo = await generateVoiceover(narration, body.voice, body.ttsRate ?? 1.05);
  const audioBuf = Buffer.from(vo.audioBase64, "base64");
  const measured = await audioDuration(audioBuf);
  const duration = measured > 0 ? measured : estimateDuration(narration);
  updateJob(jobId, {
    progress: 0.45,
    assets: { script, audioBase64: vo.audioBase64 },
  });

  // 3 ─ Captions
  updateJob(jobId, { status: "captions", progress: 0.5 });
  const captions = await generateCaptions(vo.audioBase64, narration, duration);
  updateJob(jobId, { progress: 0.6, assets: { script, audioBase64: vo.audioBase64, captions } });

  // 4 ─ Visuals (image per scene, timed to narration)
  updateJob(jobId, { status: "visuals", progress: 0.65 });
  const scenes = script.scenes.map((s) => ({ ...s }));
  await generateVisuals(scenes);
  const timedScenes = retimeScenes(scenes, duration);
  const scriptTimed = { ...script, scenes: timedScenes, estimatedDuration: duration };
  updateJob(jobId, {
    progress: 0.85,
    assets: { script: scriptTimed, audioBase64: vo.audioBase64, captions },
  });

  // 5+6+7 ─ Music, mood cutout, sfx in parallel
  updateJob(jobId, { status: "music", progress: 0.87 });
  const [musicBuf, moodCutout, sfxBuf] = await Promise.all([
    body.music === "none" ? Promise.resolve(Buffer.alloc(0)) : synthesizeMusic(body.music, duration),
    generateMoodCutout(body.mood),
    synthesizeSfx("riser"),
  ]);

  updateJob(jobId, {
    status: "ready",
    progress: 1,
    assets: {
      script: scriptTimed,
      audioBase64: vo.audioBase64,
      captions,
      musicBase64: musicBuf.length ? musicBuf.toString("base64") : undefined,
      moodCutoutBase64: moodCutout,
      sfxBase64: sfxBuf.length ? sfxBuf.toString("base64") : undefined,
    },
  });
}

/** Distribute the real audio duration across scenes proportionally to their word count. */
function retimeScenes<T extends { text: string; durationSeconds: number }>(
  scenes: T[],
  totalDuration: number,
): T[] {
  const counts = scenes.map((s) => Math.max(1, s.text.trim().split(/\s+/).length));
  const total = counts.reduce((a, b) => a + b, 0);
  return scenes.map((s, i) => ({
    ...s,
    durationSeconds: (counts[i] / total) * totalDuration,
  }));
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}
