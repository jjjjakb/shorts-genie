# 🧞 ShortsGenie

**Autonomous AI generator for vertical short-form videos** (YouTube Shorts / TikTok / Reels) — built on **Next.js 16 + Vercel AI SDK 7**, deployable to Vercel in one click.

🔗 **Live demo:** https://shorts-genie.vercel.app · **Repo:** https://github.com/jjjjakb/shorts-genie

Pick a niche → hit **Generate** → get a fully-produced vertical video with:

| Stage | What happens | Tech |
|---|---|---|
| ✍️ Script | Viral-structured script (hook → open loops → payoff → CTA), split into scenes with image prompts | `generateObject` + GPT-4o-mini (structured output, zod) |
| 🎙 Voiceover | Energetic narration | ElevenLabs `eleven_multilingual_v2` via `experimental_generateSpeech` (OpenAI `gpt-4o-mini-tts` fallback) |
| 📝 Captions | **Word-level** timing, karaoke-style animated captions | Whisper `verbose_json` word timestamps |
| 🎨 Visuals | One vertical 9:16 image per scene, Ken Burns camera moves | FLUX via Replicate / AI Gateway / gpt-image-1 via `experimental_generateImage` |
| 🎵 Music | Royalty-free background track, ducked under voice | Procedurally synthesized with ffmpeg `aevalsrc` (no asset licensing issues) |
| 😱 Mascot | Emoji reaction cutout that pops per scene | `canvas` + `rembg` background removal |
| 💥 SFX | Riser into the CTA | Synthesized |
| 🎬 Render | Final 720×1280 MP4 with progress bar, vignette, grain | **In-browser** canvas + WebAudio + MediaRecorder — zero server GPU |

## Why browser rendering?

Vercel serverless functions can't run heavy ffmpeg pipelines. Instead, the server only orchestrates AI calls and returns **assets** (images, audio, caption timings). The browser composes the final video frame-by-frame on a `<canvas>`, mixes audio with WebAudio, and records it with `MediaRecorder`. It's fast (≈ real-time), free, and works on any host.

## Quickstart

```bash
npm install
cp .env.example .env.local   # add at least one AI key
npm run dev                  # http://localhost:3000
```

### Environment variables

| Key | Needed for |
|---|---|
| `AI_GATEWAY_API_KEY` | One-key setup on Vercel (scripts via gateway, images via gateway models) |
| `OPENAI_API_KEY` | Scripts (fallback), Whisper captions, OpenAI TTS fallback |
| `REPLICATE_API_TOKEN` | FLUX images when not using AI Gateway |
| `ELEVENLABS_API_KEY` | Premium voices (falls back to OpenAI TTS) |
| `ELEVENLABS_VOICE_ID` | Default narrator voice |

Minimum viable setup: **`OPENAI_API_KEY` alone works** (scripts + TTS + captions + gpt-image visuals). Add ElevenLabs/Replicate/Gateway for higher quality.

Optional (server-side niceties, auto-skipped when missing):

```bash
pip install rembg onnxruntime   # emoji mascot background removal
# ffmpeg — music/SFX synthesis (preinstalled on most CI; not needed on Vercel,
# where the pipeline still runs but skips music synthesis gracefully)
```

## Deploy to Vercel

```bash
npx vercel        # preview
npx vercel --prod # production
```

Add your env keys in **Project → Settings → Environment Variables**. The generation function is configured for `maxDuration: 600` (needs a plan that allows >60s functions for the full pipeline; on Hobby the client still gets partial assets and renders).

## Architecture

```
app/
  page.tsx                 studio UI (niche picker, options, pipeline progress, phone preview)
  api/generate/route.ts    POST → creates job, runs pipeline async
  api/jobs/[jobId]/route.ts  GET → job status + assets (client polls)
lib/
  pipeline/
    script.ts      generateObject viral script → scenes + image prompts
    voiceover.ts   ElevenLabs / OpenAI speech
    captions.ts    Whisper word timestamps → karaoke captions
    visuals.ts     FLUX / Imagen / gpt-image per scene (concurrency pool)
    music.ts       procedural royalty-free tracks + SFX (ffmpeg aevalsrc)
    mood.ts        emoji → PNG → rembg cutout (cached)
  render.ts        client-side composer: canvas frames + WebAudio mix → MediaRecorder
  store.ts         ephemeral in-memory job store (TTL 1h)
  types.ts         shared types & option catalogs
```

## Viral playbook baked into the prompt

- **0–3s hook** that opens a loop (never "did you know")
- **Rising curiosity** beats, one concrete number/fact each
- **Pattern interrupts** every few seconds (camera move, mascot pop, caption color switch)
- **Payoff twist** before the CTA
- **4-word caption pages**, active-word pop animation — the retention style proven by top faceless channels
- Hashtags + SEO description generated with every video, one-click copy

## Scripts

```bash
npm run dev    # dev server
npm run build  # production build
npm test       # unit tests (vitest)
```

## Roadmap ideas

- [ ] Direct publishing via YouTube Data API / TikTok Content Posting API
- [ ] Veo/Minimax b-roll clips via `experimental_generateVideo`
- [ ] Series mode: N videos per day on a cron with topic rotation
- [ ] A/B hook variants + retention analytics loop
