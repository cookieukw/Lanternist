import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { dataDir } from "../config.js";
import { writeJsonSecure } from "../lib/fs.js";
import { aiProviderConfig } from "../storage/settings.js";
import { chatCompletion } from "./ai.js";

export type FactCheckSource = { url: string; title?: string };
export type FactCheckClaim = { id: string; claim: string };

function cleanHtml(value: string) {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'").replace(/\s+/g, " ").trim();
}

async function readSource(source: FactCheckSource) {
  let parsed: URL;
  try { parsed = new URL(source.url); } catch { throw new Error(`Invalid URL: ${source.url}`); }
  if (!/^https?:$/.test(parsed.protocol)) throw new Error(`The source must use HTTP or HTTPS: ${source.url}`);
  const response = await fetch(parsed, { headers: { "User-Agent": "Lanternist/0.1 (fact-check)" }, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Source returned HTTP ${response.status}: ${source.url}`);
  const text = cleanHtml((await response.text()).slice(0, 500_000));
  return { url: source.url, title: source.title ?? parsed.hostname, text: text.slice(0, 30_000) };
}

export async function factCheckClaims(claims: FactCheckClaim[], sources: FactCheckSource[], episodeId?: string) {
  if (!claims.length || claims.length > 30) throw new Error("Send between 1 and 30 claims.");
  if (!sources.length || sources.length > 10) throw new Error("Send between 1 and 10 sources.");
  const fetched = [];
  const errors: string[] = [];
  for (const source of sources) {
    try { fetched.push(await readSource(source)); } catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
  }
  const { key, endpoint, config } = await aiProviderConfig();
  let checks: unknown[] = claims.map((item) => ({ id: item.id, claim: item.claim, status: "inconclusivo", confidence: 0, evidence: [], note: "No AI evaluation is configured." }));
  if (key && fetched.length) {
    const content = await chatCompletion({ endpoint, key, model: config?.model, temperature: 0.1, messages: [
      { role: "system", content: "Você é um verificador factual. Use SOMENTE o conteúdo das fontes fornecidas. Não invente fatos, URLs, citações ou contexto. Para cada afirmação, retorne status confirmado, contradito ou inconclusivo, confiança de 0 a 1, evidências curtas com sourceUrl e uma nota. Responda apenas JSON no formato {claims:[{id,status,confidence,evidence:[{sourceUrl,quote}],note}]}" },
      { role: "user", content: JSON.stringify({ claims, sources: fetched }) },
    ] });
    const cleaned = content.replace(/```(?:json)?/gi, "").trim();
    const start = cleaned.indexOf("{"); const end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("The AI did not return valid JSON for fact-checking.");
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as { claims?: unknown[] };
    if (!Array.isArray(parsed.claims)) throw new Error("The AI response contains no claims.");
    checks = parsed.claims;
  }
  const result = { id: crypto.randomUUID(), episodeId: episodeId ?? null, createdAt: new Date().toISOString(), claims, sources: fetched.map(({ text, ...source }) => source), checks, sourceErrors: errors };
  const file = path.join(dataDir, "fact-checks", `${result.id}.json`);
  await writeJsonSecure(file, result);
  return { ...result, file };
}

export async function factCheckAndReviseScript(content: string, episodeId?: string) {
  const urls = [...new Set(content.match(/https?:\/\/[^\s)]+/g) ?? [])].slice(0, 10).map((url) => ({ url: url.replace(/[.,;]+$/, "") }));
  if (!urls.length) throw new Error("The script needs a Sources section with at least one URL.");
  const paragraphs = content.split(/\n{2,}/).map((item) => item.replace(/^\s*(?:\*\*NARRAÇÃO:\*\*|#+.*?)\s*$/gim, "").trim()).filter((item) => item.length > 40 && !/^https?:\/\//.test(item));
  const claims = paragraphs.slice(0, 30).map((claim, index) => ({ id: `paragraph-${index + 1}`, claim }));
  const report = await factCheckClaims(claims, urls, episodeId);
  const { key, endpoint, config } = await aiProviderConfig();
  if (!key) return { ...report, correctedContent: content, corrected: false };
  const correctedContent = await chatCompletion({ endpoint, key, model: config?.model, temperature: 0.15, messages: [
    { role: "system", content: "Você é editor factual de documentário em português brasileiro. Revise o roteiro usando somente as evidências do relatório. Preserve título, estrutura, tom e intenção. Corrija apenas afirmações factuais contraditas ou que a fonte não sustenta, reescreva com atribuição quando necessário e marque [CONFIRMAR] o que continuar sem prova. Não altere URLs. Retorne somente o Markdown completo." },
    { role: "user", content: JSON.stringify({ roteiro: content, relatorio: report.checks, fontes: report.sources }) },
  ] });
  return { ...report, correctedContent, corrected: true };
}
