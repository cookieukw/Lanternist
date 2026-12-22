import fs from "node:fs/promises";
import path from "node:path";
import { aiProviderConfig } from "../storage/settings.js";
import { chatCompletion } from "./ai.js";
import { episodePath } from "./episodes.js";
import { writeJsonSecure } from "../lib/fs.js";

export async function generateEpisodePackaging(episodeId: string, factualDossier = "") {
  const { directory } = await episodePath(episodeId);
  const script = await fs.readFile(path.join(directory, "..", "..", "..", "docs", "roteiros", `${episodeId}.md`), "utf8").catch(() => "");
  const production = await fs.readFile(path.join(directory, "production.json"), "utf8").then(JSON.parse).catch(() => ({}));
  const { key, endpoint, config } = await aiProviderConfig();
  if (!key) throw Object.assign(new Error("Configure an AI provider before generating a title and description."), { status: 409 });
  const content = await chatCompletion({ endpoint, key, model: config?.model, temperature: 0.2, messages: [
    { role: "system", content: "Você é editor de embalagem do canal Quem Desenhou Isso?. Responda somente JSON válido no formato {locationLabel,title,description,tags,riskNotes}. O locationLabel é curto e pode ir na thumbnail; title é uma frase curta, concreta e sem cidade após dois-pontos; description começa pelo caso e explica a pergunta do vídeo. Não invente fatos, números ou fontes. Use apenas o roteiro e o dossiê factual fornecidos. Preserve incertezas em riskNotes. Não escreva slogans, hashtags ou bastidores." },
    { role: "user", content: JSON.stringify({ roteiro: script, dossier: factualDossier, production: { title: production.titulo, gates: production.gates } }) },
  ] });
  const cleaned = content.replace(/```(?:json)?/gi, "").trim(); const start = cleaned.indexOf("{"); const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The AI did not return valid packaging JSON.");
  const data = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  const packaging = { ...data, episodeId, generatedAt: new Date().toISOString(), sourceScriptSha256: production.script_sha256 };
  await writeJsonSecure(path.join(directory, "packaging.json"), packaging);
  return packaging;
}
