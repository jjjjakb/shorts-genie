import type { WordCaption } from "../types";

/**
 * Word-level captions via OpenAI Whisper verbose_json.
 * Falls back to even distribution across the audio duration when
 * transcription is unavailable (e.g. no OPENAI_API_KEY).
 */
export async function generateCaptions(
  audioBase64: string,
  narration: string,
  durationSeconds?: number,
): Promise<WordCaption[]> {
  if (process.env.OPENAI_API_KEY) {
    try {
      return await whisperCaptions(audioBase64);
    } catch (e) {
      console.warn("[captions] whisper failed, falling back to even split", e);
    }
  }
  return evenCaptions(narration, durationSeconds ?? estimateDuration(narration));
}

async function whisperCaptions(audioBase64: string): Promise<WordCaption[]> {
  const bytes = Buffer.from(audioBase64, "base64");
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: "audio/mpeg" }), "audio.mp3");
  form.append("model", "whisper-1");
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");

  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: form,
  });
  if (!res.ok) throw new Error(`whisper ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as {
    words?: { word: string; start: number; end: number }[];
  };
  if (!data.words?.length) throw new Error("whisper returned no words");
  return data.words.map((w) => ({
    word: w.word.trim(),
    start: w.start,
    end: w.end,
  }));
}

export function estimateDuration(text: string, wps = 2.3): number {
  const words = text.trim().split(/\s+/).length;
  return Math.max(5, words / wps);
}

export function evenCaptions(text: string, duration: number): WordCaption[] {
  const words = text.trim().split(/\s+/);
  const per = duration / words.length;
  return words.map((word, i) => ({
    word,
    start: i * per,
    end: (i + 1) * per,
  }));
}
