// Shared types for the ShortsGenie pipeline (client + server).

export type JobStatus =
  | "queued"
  | "script"
  | "voiceover"
  | "captions"
  | "visuals"
  | "music"
  | "mood-cutout"
  | "sfx"
  | "ready" // assets done; client-side browser render starts
  | "rendering"
  | "completed"
  | "failed";

export interface WordCaption {
  word: string;
  start: number; // seconds
  end: number; // seconds
}

export interface SceneData {
  text: string;
  durationSeconds: number;
  imagePrompt: string;
  camera: "zoom-in" | "zoom-out" | "pan-left" | "pan-right";
  mood: string;
  imageBase64?: string; // filled by visuals stage
  previewUrl?: string; // object URL on the client
}

export interface ScriptData {
  title: string;
  hook: string;
  narration: string;
  scenes: SceneData[];
  cta: string;
  hashtags: string[];
  description: string;
  estimatedDuration: number;
}

export interface CaptionStyle {
  fontFamily: string;
  colors: string[];
  position: number; // 0 top - 1 bottom
  size: number; // px at 720 width
  stroke: number; // outline width px
  animation: "pop" | "fade" | "rise";
  shadow: boolean;
}

export interface JobAssets {
  script?: ScriptData;
  audioBase64?: string;
  audioPreviewUrl?: string;
  captions?: WordCaption[];
  musicBase64?: string;
  musicPreviewUrl?: string;
  sfxBase64?: string;
  sfxPreviewUrl?: string;
  moodCutoutBase64?: string;
  moodCutoutPreviewUrl?: string;
}

export interface VideoJob {
  id: string;
  status: JobStatus;
  progress: number; // 0..1
  error?: string;
  createdAt: number;
  updatedAt: number;
  // inputs
  niche: string;
  style: string;
  durationTarget: number; // seconds
  voice: string;
  mood: string;
  music: string; // track key or "none"
  musicVolume: number; // 0..1
  captionStyle: CaptionStyle;
  ttsRate: number;
  // pipeline outputs
  assets: JobAssets;
  // client-side render
  videoBlobUrl?: string;
  renderProgress?: number;
}

export interface GenerateRequest {
  niche: string;
  style: string;
  durationTarget: number;
  voice: string;
  mood: string;
  music: string;
  musicVolume: number;
  captionStyle: CaptionStyle;
  ttsRate: number;
}

export const DEFAULT_CAPTION_STYLE: CaptionStyle = {
  fontFamily: "Archivo Black",
  colors: ["#FFFF00", "#FFFFFF", "#00E5FF"],
  position: 0.72,
  size: 64,
  stroke: 10,
  animation: "pop",
  shadow: true,
};

export const VOICES = [
  { id: "21m00Tcm4TlvDq8ikWAM", label: "Rachel — calm narrator (ElevenLabs)" },
  { id: "AZnzlk1XvdvUeBnXmlld", label: "Domi — energetic (ElevenLabs)" },
  { id: "EXAVITQu4vr4xnSDxMaL", label: "Sarah — soft (ElevenLabs)" },
  { id: "ErXwobaYiN019PkySvjV", label: "Antoni — deep (ElevenLabs)" },
  { id: "VR6AewLTigWG4xSOukaG", label: "Arnold — dramatic (ElevenLabs)" },
  { id: "pNInz6obpgDQGcFmaJgB", label: "Adam — warm (ElevenLabs)" },
  { id: "openai:alloy", label: "Alloy (OpenAI fallback)" },
  { id: "openai:onyx", label: "Onyx — deep (OpenAI fallback)" },
  { id: "openai:nova", label: "Nova — bright (OpenAI fallback)" },
  { id: "openai:echo", label: "Echo (OpenAI fallback)" },
];

export const MUSIC_TRACKS = [
  { id: "lofi-chill", label: "Lo-Fi Chill (built-in)" },
  { id: "cinematic-tension", label: "Cinematic Tension (built-in)" },
  { id: "upbeat-pop", label: "Upbeat Pop (built-in)" },
  { id: "dark-ambient", label: "Dark Ambient (built-in)" },
  { id: "none", label: "No music" },
];

export const MOODS = [
  { id: "curious", label: "Curious", emoji: "🤔" },
  { id: "shocked", label: "Shocked", emoji: "😱" },
  { id: "mind-blown", label: "Mind-blown", emoji: "🤯" },
  { id: "thinking", label: "Thinking", emoji: "🧠" },
  { id: "laughing", label: "Laughing", emoji: "😂" },
  { id: "angry", label: "Angry", emoji: "😡" },
  { id: "clapping", label: "Clapping", emoji: "👏" },
  { id: "none", label: "No mascot" },
];

export const STYLES = [
  { id: "cinematic", label: "Cinematic realism" },
  { id: "documentary", label: "Documentary photo" },
  { id: "dark-academia", label: "Dark academia painting" },
  { id: "anime", label: "Anime illustration" },
  { id: "3d-render", label: "3D render" },
  { id: "comic", label: "Comic / graphic novel" },
];

export const NICHES = [
  "History facts",
  "Ancient civilizations",
  "Psychology facts",
  "Space & universe",
  "True crime",
  "Finance & money",
  "Science facts",
  "Geography & places",
  "Mythology",
  "Motivation",
  "Health & body",
  "Technology & AI",
  "Animal kingdom",
  "Ocean mysteries",
  "Custom…",
];

export const STEP_LABELS: Record<JobStatus, string> = {
  queued: "Queued",
  script: "Writing script",
  voiceover: "Generating voiceover",
  captions: "Aligning captions",
  visuals: "Generating visuals",
  music: "Preparing music",
  "mood-cutout": "Cutting mascot",
  sfx: "Adding sound effects",
  ready: "Ready to render",
  rendering: "Rendering video",
  completed: "Done",
  failed: "Failed",
};

export const PIPELINE_STEPS: JobStatus[] = [
  "script",
  "voiceover",
  "captions",
  "visuals",
  "music",
  "mood-cutout",
  "sfx",
];
