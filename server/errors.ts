export function publicError(error: unknown) {
  const raw = error instanceof Error ? error.message : String(error ?? "Unexpected error.");
  if (/401|unauthorized|api key not valid|invalid api key/i.test(raw)) return "The Google Gemini key was rejected (401). Update the key in Preferences → Google Gemini · TTS voice and try again.";
  if (/403|permission denied|forbidden/i.test(raw)) return "Google rejected the operation. Check the key, the project and the Gemini API permissions.";
  if (/ENOENT|spawn/i.test(raw)) return "The Lanternist Python environment was not found. Check the local installation.";
  if (/Command failed|Traceback|gemini_tts|python -c/i.test(raw)) return "Could not complete the TTS operation. Update the Gemini key or try again.";
  return raw.split("\n").find((line) => line && !line.startsWith("Traceback") && !line.startsWith("  File "))?.replace(/(?:AQ\.|AIza)[A-Za-z0-9._-]+/g, "[redacted credential]") ?? "Could not complete the operation.";
}
