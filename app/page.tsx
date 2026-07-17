"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { VideoJob, GenerateRequest, JobStatus } from "@/lib/types";
import {
  DEFAULT_CAPTION_STYLE,
  NICHES,
  STYLES,
  VOICES,
  MUSIC_TRACKS,
  MOODS,
  STEP_LABELS,
  PIPELINE_STEPS,
} from "@/lib/types";
import { renderVideo } from "@/lib/render";

export default function Home() {
  const [form, setForm] = useState({
    niche: "History facts",
    customNiche: "",
    style: "cinematic",
    durationTarget: 45,
    voice: VOICES[0].id,
    mood: "curious",
    music: "lofi-chill",
    musicVolume: 0.18,
    ttsRate: 1.05,
  });
  const [job, setJob] = useState<VideoJob | null>(null);
  const [busy, setBusy] = useState(false);
  const [renderProgress, setRenderProgress] = useState(0);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoExt, setVideoExt] = useState("mp4");
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const generating = busy && job !== null && !isTerminal(job.status);
  const niche = form.niche === "Custom…" ? form.customNiche || "History facts" : form.niche;

  const startGeneration = useCallback(async () => {
    setError(null);
    setVideoUrl(null);
    setRenderProgress(0);
    setBusy(true);

    const req: GenerateRequest = {
      niche,
      style: form.style,
      durationTarget: form.durationTarget,
      voice: form.voice,
      mood: form.mood,
      music: form.music,
      musicVolume: form.musicVolume,
      captionStyle: DEFAULT_CAPTION_STYLE,
      ttsRate: form.ttsRate,
    };

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
      });
      if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
      const { jobId } = await res.json();
      pollJob(jobId);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }, [form, niche]);

  const pollJob = useCallback((jobId: string) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/jobs/${jobId}`);
        if (!res.ok) return;
        const j: VideoJob = await res.json();
        setJob(j);
        if (j.status === "failed") {
          setError(j.error || "Generation failed");
          setBusy(false);
          if (pollRef.current) clearInterval(pollRef.current);
        } else if (j.status === "ready") {
          if (pollRef.current) clearInterval(pollRef.current);
          await runRender(j);
        }
      } catch {
        /* transient */
      }
    }, 1500);
  }, []);

  const runRender = useCallback(async (j: VideoJob) => {
    setJob({ ...j, status: "rendering" });
    try {
      const result = await renderVideo(j, (p) => setRenderProgress(p));
      setVideoUrl(result.url);
      setVideoExt(result.ext);
      setJob((prev) => (prev ? { ...prev, status: "completed", videoBlobUrl: result.url } : prev));
    } catch (e) {
      setError("Render failed: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => () => {
    if (pollRef.current) clearInterval(pollRef.current);
  }, []);

  const stepIndex = job ? PIPELINE_STEPS.indexOf(job.status as JobStatus) : -1;

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 lg:px-8">
      {/* header */}
      <header className="mb-10 flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl tracking-tight">
            Shorts<span className="gradient-text">Genie</span>
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Autonomous AI shorts — script, voiceover, captions, visuals, music. One click.
          </p>
        </div>
        <a
          href="https://github.com/jjjjakb/shorts-genie"
          target="_blank"
          className="text-xs text-[var(--muted)] hover:text-white"
        >
          github · v0.1
        </a>
      </header>

      <div className="grid gap-8 lg:grid-cols-[1fr_420px]">
        {/* ── controls ─────────────────────────────────────────── */}
        <section className="space-y-6">
          <div className="panel p-6">
            <h2 className="font-display mb-4 text-sm uppercase tracking-widest text-[var(--muted)]">
              1 · Niche
            </h2>
            <div className="flex flex-wrap gap-2">
              {NICHES.map((n) => (
                <button
                  key={n}
                  className={`chip ${form.niche === n ? "active" : ""}`}
                  onClick={() => setForm({ ...form, niche: n })}
                >
                  {n}
                </button>
              ))}
            </div>
            {form.niche === "Custom…" && (
              <input
                type="text"
                className="mt-3"
                placeholder="e.g. Stoic philosophy for entrepreneurs"
                value={form.customNiche}
                onChange={(e) => setForm({ ...form, customNiche: e.target.value })}
              />
            )}
          </div>

          <div className="panel p-6">
            <h2 className="font-display mb-4 text-sm uppercase tracking-widest text-[var(--muted)]">
              2 · Look &amp; sound
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1 block text-[var(--muted)]">Visual style</span>
                <select value={form.style} onChange={(e) => setForm({ ...form, style: e.target.value })}>
                  {STYLES.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-[var(--muted)]">Voice</span>
                <select value={form.voice} onChange={(e) => setForm({ ...form, voice: e.target.value })}>
                  {VOICES.map((v) => (
                    <option key={v.id} value={v.id}>{v.label}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-[var(--muted)]">Emoji mascot</span>
                <select value={form.mood} onChange={(e) => setForm({ ...form, mood: e.target.value })}>
                  {MOODS.map((m) => (
                    <option key={m.id} value={m.id}>{m.emoji} {m.label}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-[var(--muted)]">Music</span>
                <select value={form.music} onChange={(e) => setForm({ ...form, music: e.target.value })}>
                  {MUSIC_TRACKS.map((t) => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="mb-1 flex justify-between text-[var(--muted)]">
                  <span>Duration</span>
                  <span className="text-white">{form.durationTarget}s</span>
                </span>
                <input
                  type="range"
                  min={15}
                  max={90}
                  step={5}
                  value={form.durationTarget}
                  onChange={(e) => setForm({ ...form, durationTarget: +e.target.value })}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 flex justify-between text-[var(--muted)]">
                  <span>Music volume</span>
                  <span className="text-white">{Math.round(form.musicVolume * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={0.6}
                  step={0.02}
                  value={form.musicVolume}
                  onChange={(e) => setForm({ ...form, musicVolume: +e.target.value })}
                />
              </label>
            </div>
          </div>

          <button
            onClick={startGeneration}
            disabled={generating}
            className="btn-accent font-display w-full rounded-2xl px-6 py-5 text-lg uppercase tracking-wide"
          >
            {generating ? "Generating…" : videoUrl ? "Generate another" : "✨ Generate video"}
          </button>

          {error && (
            <div className="panel border-red-900/60 p-4 text-sm text-red-300">
              <strong className="font-semibold">Error:</strong> {error}
              <p className="mt-1 text-[var(--muted)]">
                Make sure at least one AI key is configured (see README / .env.example).
              </p>
            </div>
          )}

          {job && job.status !== "completed" && (
            <div className="panel p-6">
              <h3 className="font-display mb-4 text-sm uppercase tracking-widest text-[var(--muted)]">
                Pipeline
              </h3>
              <ul className="space-y-2">
                {PIPELINE_STEPS.map((s, i) => {
                  const done = stepIndex > i || job.status === "ready" || job.status === "rendering";
                  const active = job.status === s;
                  return (
                    <li key={s} className="flex items-center gap-3 text-sm">
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                          done
                            ? "bg-[var(--accent)] text-black"
                            : active
                              ? "step-pulse bg-[var(--accent-2)] text-white"
                              : "bg-[var(--border)] text-[var(--muted)]"
                        }`}
                      >
                        {done ? "✓" : i + 1}
                      </span>
                      <span className={done ? "text-white" : active ? "text-white" : "text-[var(--muted)]"}>
                        {STEP_LABELS[s]}
                      </span>
                    </li>
                  );
                })}
                <li className="flex items-center gap-3 text-sm">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                      job.status === "rendering" ? "step-pulse bg-[var(--accent-2)] text-white" : "bg-[var(--border)] text-[var(--muted)]"
                    }`}
                  >
                    ⏺
                  </span>
                  <span className={job.status === "rendering" ? "text-white" : "text-[var(--muted)]"}>
                    Rendering in browser {job.status === "rendering" && `— ${Math.round(renderProgress * 100)}%`}
                  </span>
                </li>
              </ul>
              <div className="progress-track mt-4">
                <div
                  className="progress-fill"
                  style={{
                    width: `${
                      job.status === "rendering" ? renderProgress * 100 : job.progress * 100
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          {job?.assets.script && (
            <div className="panel p-6">
              <h3 className="font-display mb-2 text-sm uppercase tracking-widest text-[var(--muted)]">
                Script — {job.assets.script.title}
              </h3>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--muted)]">
                {job.assets.script.narration}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {job.assets.script.hashtags.map((h) => (
                  <span key={h} className="chip !cursor-default">#{h.replace(/^#/, "")}</span>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* ── preview ──────────────────────────────────────────── */}
        <aside className="lg:sticky lg:top-10 lg:self-start">
          <div className="phone-frame mx-auto aspect-[9/16] w-full max-w-[380px]">
            {videoUrl ? (
              <video src={videoUrl} controls loop playsInline className="h-full w-full object-cover" />
            ) : (
              <PreviewCanvas job={job} renderProgress={renderProgress} />
            )}
          </div>
          {videoUrl && (
            <div className="mt-4 space-y-2">
              <a
                href={videoUrl}
                download={`shortsgenie-${Date.now()}.${videoExt}`}
                className="btn-accent block rounded-xl px-4 py-3 text-center font-semibold"
              >
                ⬇ Download {videoExt.toUpperCase()}
              </a>
              {job?.assets.script && (
                <button
                  onClick={() =>
                    navigator.clipboard.writeText(
                      `${job.assets.script!.description}\n\n${job.assets.script!.hashtags
                        .map((h) => `#${h.replace(/^#/, "")}`)
                        .join(" ")}`,
                    )
                  }
                  className="chip w-full !rounded-xl !py-3 text-center"
                >
                  📋 Copy caption + hashtags
                </button>
              )}
            </div>
          )}
          <p className="mt-4 text-center text-xs leading-relaxed text-[var(--muted)]">
            Video renders locally in your browser — no server GPU needed.
            <br />
            Best on desktop Chrome/Edge (MP4). Safari exports WebM.
          </p>
        </aside>
      </div>
    </main>
  );
}

function isTerminal(s: JobStatus) {
  return s === "completed" || s === "failed";
}

/** Live preview while generating: cycling scene images + status overlay. */
function PreviewCanvas({ job, renderProgress }: { job: VideoJob | null; renderProgress: number }) {
  const scenes = job?.assets.script?.scenes ?? [];
  const withImages = scenes.filter((s) => s.imageBase64);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (!withImages.length) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % withImages.length), 1800);
    return () => clearInterval(t);
  }, [withImages.length]);

  const current = withImages[idx];

  return (
    <div className="relative flex h-full w-full items-center justify-center bg-black">
      {current?.imageBase64 && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`data:image/png;base64,${current.imageBase64}`}
          alt=""
          className="absolute inset-0 h-full w-full object-cover opacity-70 transition-opacity duration-700"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40" />
      <div className="relative z-10 px-6 text-center">
        {!job && (
          <>
            <div className="font-display mb-3 text-4xl">🧞</div>
            <p className="text-sm text-[var(--muted)]">
              Pick a niche,
              <br />
              hit generate.
            </p>
          </>
        )}
        {job && job.status !== "completed" && (
          <>
            <div className="step-pulse font-display mb-3 text-2xl">
              {job.status === "rendering" ? `${Math.round(renderProgress * 100)}%` : "…"}
            </div>
            <p className="text-sm text-white/80">{STEP_LABELS[job.status]}</p>
          </>
        )}
      </div>
      {job?.assets.script?.hook && (
        <div className="absolute bottom-6 left-0 right-0 px-5 text-center">
          <p className="font-display text-lg leading-tight text-[#ccff00] drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
            {job.assets.script.hook.toUpperCase()}
          </p>
        </div>
      )}
    </div>
  );
}
