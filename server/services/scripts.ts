import crypto from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { defaultPython, pythonPath } from "../config.js";
import { readJson, writeJsonSecure } from "../lib/fs.js";
import { aiProviderConfig, configuredWorkspace } from "../storage/settings.js";
import { chatCompletion } from "./ai.js";

const execFileAsync = promisify(execFile);
const scriptIdPattern = /^(?:\d{2}-)?[a-z0-9-]+$/;

export type ScriptRecord = {
  id: string;
  title: string;
  path: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  phase?: string;
  reference?: { title?: string; video_id?: string };
  gates?: Record<string, boolean>;
  wordCount?: number;
  scriptApproved?: boolean;
};

function slugify(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 72) || "roteiro-novo";
}

export async function createScriptFromReference(input: { title: string; channelTitle?: string; videoId: string; publishedAt?: string; durationSeconds?: number; views?: number; prompt?: string }) {
  const workspace = await configuredWorkspace();
  if (!workspace) throw Object.assign(new Error("Configure a workspace before creating a script."), { status: 409 });
  const title = input.title.trim().slice(0, 180);
  if (!title) throw Object.assign(new Error("The reference has no title."), { status: 400 });
  const { key, endpoint, config } = await aiProviderConfig();
  if (!key) throw Object.assign(new Error("Configure the provider API key in Preferences."), { status: 409 });
  const direction = input.prompt?.trim() || "Investigue o caso com fontes primárias e jornalísticas. Não copie o vídeo de referência. Encontre a decisão, o documento, o mecanismo e a consequência urbana específicos do caso.";
  const content = await chatCompletion({ endpoint, key, model: config?.model, temperature: 0.55, messages: [
    { role: "system", content: "Você escreve roteiros originais para o canal Quem Desenhou Isso?, em português brasileiro. Crie uma pauta original de pesquisa, não um roteiro pronto para gravação. Use # título, uma nota inicial de status factual, blocos ## numerados e, em cada bloco, a marca **NARRAÇÃO:** antes do texto falado. Inclua ## Fontes e checagem e ## Pendências antes da produção no final. Use humor seco, frases faláveis e marque [CONFIRMAR] tudo que exigir pesquisa. Não invente fontes, números ou citações. Retorne somente Markdown." },
    { role: "user", content: `Referência guardada:\nTítulo: ${title}\nCanal: ${input.channelTitle ?? "não informado"}\nVídeo: https://www.youtube.com/watch?v=${input.videoId}\nPublicado: ${input.publishedAt ?? "não informado"}\nDuração: ${input.durationSeconds ?? "não informada"} segundos\nViews: ${input.views ?? "não informado"}\n\nDireção editorial:\n${direction}\n\nCrie uma pauta original a partir do assunto, sem reproduzir a estrutura ou a narração do vídeo de referência.` },
  ] });
  const scriptsDir = path.join(workspace, "docs/roteiros");
  await fs.mkdir(scriptsDir, { recursive: true });
  const baseId = slugify(title); let id = baseId; let suffix = 2;
  while (await fs.access(path.join(scriptsDir, `${id}.md`)).then(() => true, () => false)) id = `${baseId}-${suffix++}`;
  const saved = `> Referência de pesquisa: ${title} (${input.videoId})\n> Link: https://www.youtube.com/watch?v=${input.videoId}\n> Criado pela ferramenta a partir de uma referência salva. Não copiar o vídeo original.\n\n${content.trim()}\n`;
  await fs.writeFile(path.join(scriptsDir, `${id}.md`), saved, { encoding: "utf8", mode: 0o600 });
  const scriptHash = crypto.createHash("sha256").update(saved, "utf8").digest("hex");
  const episodeDir = path.join(workspace, "video/episodios", id);
  await fs.mkdir(path.join(episodeDir, "assets"), { recursive: true });
  await writeJsonSecure(path.join(episodeDir, "production.json"), {
    id,
    titulo: content.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? title,
    formato: { largura: 1920, altura: 1080, fps: 30 },
    script_sha256: scriptHash,
    fase: "roteiro-recebido",
    assets: [],
    creditos_adicionais: [],
    gates: { tts: false, sync: false, master: false, roughcut: false, roteiro_8_9_min: false, fontes_checadas: false, assets_completos: false },
    planos: 0,
    duracao_planejada_s: 0,
    humanizer_reviewed: false,
    reference: { video_id: input.videoId, url: `https://www.youtube.com/watch?v=${input.videoId}`, title, channel: input.channelTitle ?? "", thumbnail_url: `https://i.ytimg.com/vi/${input.videoId}/maxresdefault.jpg` },
  });
  return { id, title: content.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? title, path: `docs/roteiros/${id}.md`, episodeCreated: true };
}

async function publicationFile() {
  const workspace = await configuredWorkspace();
  if (!workspace) throw Object.assign(new Error("Configure a workspace before opening packaging."), { status: 409 });
  return { workspace, filePath: path.join(workspace, "video/publication.json") };
}

export async function readScriptPackaging(scriptId: string) {
  if (!scriptIdPattern.test(scriptId)) throw Object.assign(new Error("Invalid script."), { status: 400 });
  const { filePath } = await publicationFile();
  const publication = await readJson<Record<string, any>>(filePath, { episodes: {} });
  const item = publication.episodes?.[scriptId] ?? null;
  return { exists: Boolean(item), title: item?.title ?? "", description: item?.description ?? "", tags: item?.tags ?? [], location: item?.location ?? "" };
}

export async function generateTitleOptions(scriptId: string, content: string, count = 5) {
  const { key, endpoint, config } = await aiProviderConfig();
  if (!key) throw Object.assign(new Error("Configure the provider API key in Preferences."), { status: 409 });
  const text = content.slice(0, 30_000);
  const result = await chatCompletion({ endpoint, key, model: config?.model, temperature: 0.8, messages: [
    { role: "system", content: "Você cria títulos para ensaios documentais brasileiros. Gere exatamente cinco opções curtas, concretas e diferentes. O assunto deve ficar claro. Não use CAPS LOCK, clickbait vazio, 'você não vai acreditar', 'a história de', 'entenda' ou dois-pontos. Retorne apenas JSON no formato {titles:[string,string,string,string,string]}." },
    { role: "user", content: `Roteiro ${scriptId}:\n${text}` },
  ] });
  const clean = result.replace(/```(?:json)?/gi, "").trim(); const start = clean.indexOf("{"); const end = clean.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The AI did not return titles in JSON.");
  const parsed = JSON.parse(clean.slice(start, end + 1)) as { titles?: unknown };
  const titles = Array.isArray(parsed.titles) ? parsed.titles.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean).slice(0, count) : [];
  if (titles.length < 5) throw new Error("The AI did not return five valid titles.");
  return { titles };
}

export async function savePackagingTitle(scriptId: string, title: string) {
  if (!scriptIdPattern.test(scriptId) || !title.trim()) throw Object.assign(new Error("Invalid title."), { status: 400 });
  const { filePath } = await publicationFile();
  const publication = await readJson<Record<string, any>>(filePath, { episodes: {} });
  if (!publication.episodes?.[scriptId]) throw Object.assign(new Error("This episode has no description in video/publication.json yet."), { status: 404 });
  publication.episodes[scriptId].title = title.trim().slice(0, 100);
  await writeJsonSecure(filePath, publication);
  return { title: publication.episodes[scriptId].title };
}

export async function listScripts(): Promise<ScriptRecord[]> {
  const workspace = await configuredWorkspace();
  if (!workspace) return [];
  const scriptsDir = path.join(workspace, "docs/roteiros");
  const entries = (await fs.readdir(scriptsDir, { withFileTypes: true }).catch(() => []))
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md") && isScriptDocument(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  const scripts = await Promise.all(entries.map(async (entry): Promise<ScriptRecord | null> => {
    const filePath = path.join(scriptsDir, entry.name);
    const [content, stat] = await Promise.all([fs.readFile(filePath, "utf8"), fs.stat(filePath)]);
    const id = entry.name.replace(/\.md$/, "");
    const productionPath = path.join(workspace, "video/episodios", id, "production.json");
    const hasManifest = await fs.access(productionPath).then(() => true, () => false);
    if (!hasManifest) return null;
    const production = await readJson<Record<string, any>>(productionPath, {});
    return {
      id,
      title: String(production.titulo ?? content.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? id),
      path: `docs/roteiros/${entry.name}`,
      content,
      createdAt: stat.birthtime.toISOString(),
      updatedAt: stat.mtime.toISOString(),
      phase: production.fase ?? "roteiro-sem-manifesto",
      reference: production.reference,
      gates: production.gates,
      wordCount: content.trim().split(/\s+/).filter(Boolean).length,
      scriptApproved: production.roteiro_aprovado === true,
    };
  })).then((items) => items.filter((item): item is ScriptRecord => Boolean(item)));
  return scripts.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export async function approveScript(scriptId: string) {
  if (!scriptIdPattern.test(scriptId)) throw Object.assign(new Error("Invalid script."), { status: 400 });
  const workspace = await configuredWorkspace();
  if (!workspace) throw Object.assign(new Error("Configure a workspace before approving the script."), { status: 409 });
  const manifestPath = path.join(workspace, "video/episodios", scriptId, "production.json");
  const production = await readJson<Record<string, any>>(manifestPath, null as any);
  if (!production || production.id !== scriptId) throw Object.assign(new Error("This script does not have a valid production manifest yet."), { status: 409 });
  production.roteiro_aprovado = true;
  production.gates = { ...(production.gates ?? {}), roteiro_8_9_min: true };
  production.fase = "roteiro-aprovado";
  await writeJsonSecure(manifestPath, production);
  return { approved: true, phase: production.fase };
}

export async function renameScript(scriptId: string, title: string) {
  if (!scriptIdPattern.test(scriptId) || !title.trim()) throw Object.assign(new Error("Invalid title."), { status: 400 });
  const workspace = await configuredWorkspace();
  if (!workspace) throw Object.assign(new Error("Configure a workspace before changing the title."), { status: 409 });
  const cleanTitle = title.trim().replace(/\s+/g, " ").slice(0, 180);
  const manifestPath = path.join(workspace, "video/episodios", scriptId, "production.json");
  const production = await readJson<Record<string, any>>(manifestPath, null as any);
  if (!production || production.id !== scriptId) throw Object.assign(new Error("This script does not have a valid production manifest yet."), { status: 409 });
  production.titulo = cleanTitle;
  await writeJsonSecure(manifestPath, production);
  const publicationPath = path.join(workspace, "video", "publication.json");
  const publication = await readJson<Record<string, any>>(publicationPath, null as any);
  if (publication?.episodes?.[scriptId]) {
    publication.episodes[scriptId].title = cleanTitle;
    await writeJsonSecure(publicationPath, publication);
  }
  return { title: cleanTitle };
}

function isScriptDocument(filename: string) {
  const normalized = filename.toLocaleLowerCase();
  return !normalized.includes("-gate-")
    && !normalized.endsWith("-gate.md")
    && !normalized.startsWith("auditoria-")
    && !normalized.includes("-auditoria");
}

export async function narrationPreview(scriptId: string) {
  const workspace = await configuredWorkspace();
  if (!workspace || !scriptIdPattern.test(scriptId)) throw Object.assign(new Error("Invalid script."), { status: 400 });
  const narration = JSON.parse(await fs.readFile(path.join(workspace, "video/episodios", scriptId, "narracao.json"), "utf8"));
  const segments = Array.isArray(narration.segmentos)
    ? narration.segmentos.map((item: Record<string, unknown>) => ({
      id: String(item.id ?? ""),
      text: String(item.texto ?? ""),
      words: Number(item.palavras ?? 0),
      duration: Number(item.duracao_estimada ?? 0),
    }))
    : [];
  const words = Number(narration.total_palavras ?? segments.reduce((sum: number, item: { words: number }) => sum + item.words, 0));
  return { segments, words, estimatedSeconds: Number(narration.duracao_estimada_s ?? words / 2.5), voice: String(narration.voz ?? "Charon"), ready: segments.length > 0 };
}

export async function saveScript(scriptId: string, content: string) {
  const workspace = await configuredWorkspace();
  if (!workspace || !scriptIdPattern.test(scriptId)) throw Object.assign(new Error("Invalid script or content."), { status: 400 });
  if (content.length > 200_000) throw Object.assign(new Error("File too large."), { status: 400 });

  const filePath = path.join(workspace, "docs/roteiros", `${scriptId}.md`);
  const root = path.resolve(path.join(workspace, "docs/roteiros"));
  if (!path.resolve(filePath).startsWith(`${root}${path.sep}`)) throw Object.assign(new Error("File outside the workspace."), { status: 400 });

  await fs.copyFile(filePath, `${filePath}.bak`).catch(() => undefined);
  const temp = `${filePath}.tmp`;
  await fs.writeFile(temp, content, { encoding: "utf8", mode: 0o600 });
  await fs.rename(temp, filePath);

  const scriptHash = crypto.createHash("sha256").update(content, "utf8").digest("hex");
  const episodeDir = path.join(workspace, "video/episodios", scriptId);
  const productionPath = path.join(episodeDir, "production.json");
  const production = await readJson<Record<string, unknown>>(productionPath, {});
  if (production.script_sha256 !== scriptHash) {
    const narrationPath = path.join(episodeDir, "narracao.json");
    const hadNarration = await fs.access(narrationPath).then(() => true, () => false);
    const audioCandidates = ["audio/tts", "audio/narracao.wav", "audio/word-timestamps.json"];
    const hasOldAudio = (await Promise.all(audioCandidates.map((item) => fs.access(path.join(episodeDir, item)).then(() => true, () => false)))).some(Boolean);
    let archiveRelative = "";
    if (hasOldAudio) {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const previousHash = String(production.script_sha256 ?? "sem-script").slice(0, 8);
      const archiveDir = path.join(episodeDir, "audio/versoes", `${stamp}-${previousHash}`);
      await fs.mkdir(archiveDir, { recursive: true, mode: 0o700 });
      const move = async (source: string, target: string) => {
        try { await fs.rename(source, target); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      };
      await move(path.join(episodeDir, "audio/tts"), path.join(archiveDir, "tts"));
      await move(path.join(episodeDir, "audio/narracao.wav"), path.join(archiveDir, "narracao.wav"));
      await move(path.join(episodeDir, "audio/word-timestamps.json"), path.join(archiveDir, "word-timestamps.json"));
      if (hadNarration) await move(narrationPath, path.join(archiveDir, "narracao.json"));
      await writeJsonSecure(path.join(archiveDir, "version.json"), {
        archived_at: new Date().toISOString(),
        previous_script_sha256: production.script_sha256 ?? null,
        new_script_sha256: scriptHash,
        gates: production.gates ?? {},
        note: "Previous audio and alignment preserved before the script was changed.",
      });
      archiveRelative = path.relative(episodeDir, archiveDir);
    }

    production.script_sha256 = scriptHash;
    production.gates = { ...((production.gates as Record<string, boolean>) ?? {}), roughcut: false, tts: false, sync: false, master: false };
    production.fase = "roteiro-alterado";
    if (archiveRelative) production.audio_archive = archiveRelative;
    await writeJsonSecure(productionPath, production);

    if (hadNarration) {
      await execFileAsync(defaultPython, ["scripts/build_narracao.py", "--episode", scriptId], {
        cwd: workspace,
        timeout: 120_000,
        maxBuffer: 2 * 1024 * 1024,
        env: { ...process.env, PYTHONPATH: pythonPath },
      });
    }
    await fs.rm(path.join(episodeDir, "audio/tts"), { recursive: true, force: true });
    await fs.rm(path.join(episodeDir, "audio/narracao.wav"), { force: true });
  }
  return { saved: true, updatedAt: (await fs.stat(filePath)).mtime.toLocaleString("pt-BR") };
}

const humanizerRules = "Você revisa roteiros documentais em português brasileiro usando a régua humanizer-pt-br: corte preenchimento, linguagem promocional, abstrações vagas, ganchos artificiais, paralelismos e excesso de travessões; varie o ritmo e use detalhes concretos.";

export async function reviewSelection(selectedText: string, instruction: string) {
  const { key, endpoint, config } = await aiProviderConfig();
  if (!key) throw Object.assign(new Error("Configure the provider API key in Preferences."), { status: 409 });
  return chatCompletion({
    endpoint,
    key,
    model: config?.model,
    temperature: 0.4,
    messages: [
      { role: "system", content: `${humanizerRules} Retorne somente a nova versão do trecho solicitado, sem comentários, sem markdown e sem inventar fatos.` },
      { role: "user", content: `Trecho original:\n${selectedText}\n\nInstrução:\n${instruction}` },
    ],
  });
}

const merchExamples = `Exemplos aprovados do canal:

1. "Eu comecei a juntar histórias assim antes mesmo de abrir o canal. Virou um ebook: O Erro Está no Chão. São doze lugares em que o desenho parecia absurdo, até aparecer o contrato, a obra abandonada ou a decisão política por trás dele. Tem Brasília, Osaka, Londres, Jacarta e outros casos. Se esse tipo de investigação é a sua praia, o link está na descrição. Agora volta para a escada, porque o próximo caso é bem menos romântico."

2. "Seul não está no meu ebook. Estou avisando porque seria fácil fingir que está. Mas O Erro Está no Chão tem duas histórias brasileiras que conversam direto com ela: São Paulo enterrando rios e o Rio de Janeiro tirando um viaduto da frente do mar. No total são doze lugares em que a cidade mudou de ideia e deixou a conta para quem veio depois. O link está na descrição. E agora vem a parte menos bonita desse parque."`;

function narrationWords(text: string) {
  return (text.match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu) ?? []).length;
}

export async function generateMerchandising(input: {
  scriptId: string;
  content: string;
  product: string;
  placement: string;
  seconds: number;
  instruction: string;
}) {
  const { scriptId, content, product, placement, seconds, instruction } = input;
  if (!scriptIdPattern.test(scriptId)) throw Object.assign(new Error("Invalid script."), { status: 400 });
  if (!content.trim() || content.length > 200_000) throw Object.assign(new Error("Invalid script content."), { status: 400 });
  const productName = product.trim().slice(0, 120);
  if (!productName) throw Object.assign(new Error("Enter the product or offer for the promo."), { status: 400 });
  const targetSeconds = Math.min(35, Math.max(25, Number(seconds) || 30));
  const targetWords = Math.round(targetSeconds * 145 / 60);
  const { key, endpoint, config } = await aiProviderConfig();
  if (!key) throw Object.assign(new Error("Configure the provider API key in Preferences."), { status: 409 });

  const placementIndex = placement === "end" ? content.length : content.indexOf(placement);
  const safeIndex = placementIndex >= 0 ? placementIndex : Math.floor(content.length / 2);
  const before = content.slice(Math.max(0, safeIndex - 2000), safeIndex).trim();
  const after = content.slice(safeIndex, safeIndex + 900).trim();

  const system = `Você escreve o merchan editorial do canal Quem Desenhou Isso?, em português brasileiro falado. Devolva somente a narração, sem título, markdown, notas ou rubricas de cena.

Régua aprovada do canal:
- 60 a 85 palavras, o equivalente a 25–35 segundos a 145 palavras por minuto. O alvo desta chamada é ${targetWords} palavras.
- O bloco entra depois de uma entrega real do episódio, perto da metade do vídeo.
- Comece ligado ao caso ou à pergunta do episódio, com uma frase concreta. Não abra com "antes de seguir", "uma pausa", "se você quer se aprofundar", "se isso despertou sua curiosidade", "gostou desse vídeo" ou "não esqueça de se inscrever".
- Cite o produto uma vez, pelo nome "${productName}", como o ebook do canal.
- Diga o que o livro tem que o vídeo não coube: o conjunto de doze lugares, capítulos, imagens, fontes ou mapas.
- Use um único CTA, com a frase literal "o link está na descrição".
- Não fale preço, desconto, bônus, promoção, depoimento ou urgência.
- Não prometa que o caso deste episódio está no ebook. Sem confirmação no contexto, fale do livro pelo conjunto.
- Termine devolvendo ao episódio, com uma frase que encaixe no trecho seguinte. O CTA não pode ser a última frase.
- Sem jingle, sem voz de anúncio e sem adjetivos promocionais. Primeira pessoa e humor seco são permitidos.
- Evite frases feitas e explique com fatos específicos.

${humanizerRules}

${merchExamples}`;

  const messages = [
    { role: "system" as const, content: system },
    {
      role: "user" as const,
      content: `Produto/oferta: ${productName}\nPosição escolhida: ${placement === "end" ? "fim do roteiro" : `antes da seção "${placement.replace(/^#+\s*/, "")}"`}\nDuração alvo: ${targetSeconds} segundos (${targetWords} palavras)\nInstruções adicionais: ${instruction.trim() || "nenhuma"}\n\nContexto anterior:\n${before || "(início do roteiro)"}\n\nContexto seguinte:\n${after || "(fim do roteiro)"}`,
    },
  ];

  let text = (await chatCompletion({
    endpoint,
    key,
    model: config?.model,
    temperature: 0.7,
    messages,
  })).trim();
  let words = narrationWords(text);

  if (words < 60 || words > 85) {
    const retry = await chatCompletion({
      endpoint,
      key,
      model: config?.model,
      temperature: 0.6,
      messages: [
        ...messages,
        { role: "assistant", content: text },
        {
          role: "user",
          content: `A versão anterior ficou com ${words} palavras. Reescreva com 70 a 80 palavras, mantendo o mesmo movimento: ligação concreta com o episódio, menção única ao produto, o CTA "o link está na descrição" e uma volta ao caso na última frase. Devolva só a narração.`,
        },
      ],
    });
    if (retry.trim()) text = retry.trim();
    words = narrationWords(text);
  }

  return {
    text,
    words,
    estimatedSeconds: Math.round(words / 145 * 60),
    withinStandard: words >= 60 && words <= 85,
    targetWords,
    targetSeconds,
  };
}

export async function regenerateScript(scriptId: string, instruction: string, targetMinutes: number) {
  const workspace = await configuredWorkspace();
  if (!workspace || !scriptIdPattern.test(scriptId)) throw Object.assign(new Error("Invalid script."), { status: 400 });
  const { key, endpoint, config } = await aiProviderConfig();
  if (!key) throw Object.assign(new Error("Configure the provider API key in Preferences."), { status: 409 });
  const original = await fs.readFile(path.join(workspace, "docs/roteiros", `${scriptId}.md`), "utf8");
  const targetWords = Math.round(targetMinutes * 150);
  const content = await chatCompletion({
    endpoint,
    key,
    model: config?.model,
    temperature: 0.7,
    messages: [
      {
        role: "system",
        content: `Você é editor de documentários em português brasileiro. Gere um roteiro completo, factual e narrável, com aproximadamente ${targetWords} palavras (${targetMinutes} minutos a 150 palavras/minuto). Preserve o tema e não invente fontes. Retorne Markdown pronto para edição. ${humanizerRules} Evite "isso muda tudo", "é aqui que", "além disso" e conclusões genéricas. O texto deve soar bem lido em voz alta. Se o roteiro atual tiver um bloco de merchan, intervalo ou oferta, preserve a oferta e reinsira um bloco equivalente no mesmo ponto relativo, adaptando o texto ao novo roteiro. Não crie merchan novo se o original não tiver. Não inclua instruções de produção, contagem de palavras, duração, voz, formato WAV, nomes de arquivos, observações para o editor ou metadados; entregue apenas o texto narrado e seus títulos de seção.`,
      },
      { role: "user", content: `Roteiro atual:\n${original}\n\nInstruções adicionais:\n${instruction}` },
    ],
  });
  return { content, targetWords };
}
