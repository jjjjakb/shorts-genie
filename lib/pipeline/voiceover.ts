import { generateSpeech } from "ai";
import { elevenLabs } from "@ai-sdk/elevenlabs";
import { openai } from "@ai-sdk/openai";

export interface VoiceoverResult {
  audioBase64: string;
  mediaType: string;
  provider: "elevenlabs" | "openai";
}

export async function generateVoiceover(
  narration: string,
  voice: string,
  rate = 1.05,
): Promise<VoiceoverResult> {
  const hasElevenLabs = !!process.env.ELEVENLABS_API_KEY && !voice.startsWith("openai:");

  if (hasElevenLabs) {
    const result = await generateSpeech({
      model: elevenLabs.speech("eleven_multilingual_v2"),
      text: narration,
      voice,
      providerOptions: {
        elevenlabs: {
          voiceSettings: {
            stability: 0.5,
            similarityBoost: 0.75,
            style: 0.35,
            useSpeakerBoost: true,
            speed: rate,
          },
        },
      },
    });
    return {
      audioBase64: result.audio.base64,
      mediaType: result.audio.mediaType || "audio/mpeg",
      provider: "elevenlabs",
    };
  }

  // OpenAI TTS fallback
  const openaiVoice = voice.startsWith("openai:") ? voice.slice(7) : "onyx";
  const result = await generateSpeech({
    model: openai.speech("gpt-4o-mini-tts"),
    text: narration,
    voice: openaiVoice,
    providerOptions: {
      openai: {
        instructions:
          "Energetic, confident YouTube narrator. Punchy delivery with clear emphasis on surprising words.",
      },
    },
  });
  return {
    audioBase64: result.audio.base64,
    mediaType: result.audio.mediaType || "audio/mpeg",
    provider: "openai",
  };
}
