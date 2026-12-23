import { containsManagerCode } from "./auth.js";
import { config } from "./config.js";

function requireElevenLabs() {
  if (!config.elevenLabsApiKey) {
    const error = new Error("חסר מפתח ElevenLabs");
    error.status = 503;
    error.code = "ELEVENLABS_NOT_CONFIGURED";
    throw error;
  }
}

export function normalizeLanguage(code) {
  const value = String(code || "").toLowerCase();
  if (value.startsWith("he") || value === "heb" || value === "iw") return "he";
  if (value.startsWith("en") || value === "eng") return "en";
  if (value.startsWith("ar") || value === "ara") return "ar";
  if (value.startsWith("ru") || value === "rus") return "ru";
  return value || null;
}

export async function transcribeAudio(buffer, mimeType = "audio/webm") {
  requireElevenLabs();
  const form = new FormData();
  const extension = mimeType.includes("wav") ? "wav" : mimeType.includes("mpeg") || mimeType.includes("mp3") ? "mp3" : "webm";
  form.append("file", new Blob([buffer], { type: mimeType || "audio/webm" }), `speech.${extension}`);
  form.append("model_id", config.elevenLabsSttModel);

  const response = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: { "xi-api-key": config.elevenLabsApiKey },
    body: form,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.detail?.message || data.detail || "תמלול ElevenLabs נכשל");
    error.status = 502;
    error.code = "STT_FAILED";
    throw error;
  }
  const text = String(data.text || "").trim();
  if (containsManagerCode(text)) {
    return {
      text: "",
      language: normalizeLanguage(data.language_code),
      needCode: true,
    };
  }
  return {
    text,
    language: normalizeLanguage(data.language_code),
  };
}

export async function synthesizeSpeech(text, language) {
  requireElevenLabs();
  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${config.elevenLabsVoiceId}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: {
        "xi-api-key": config.elevenLabsApiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text,
        model_id: config.elevenLabsTtsModel,
        ...(config.elevenLabsTtsModel.includes("multilingual_v2") ? {} : { language_code: language || undefined }),
      }),
    }
  );
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const error = new Error(data.detail?.message || data.detail || "הקראת ElevenLabs נכשלה");
    error.status = 502;
    error.code = "TTS_FAILED";
    throw error;
  }
  return Buffer.from(await response.arrayBuffer());
}
