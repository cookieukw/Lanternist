import fs from "node:fs/promises";
import path from "node:path";

export type PublicationMetadata = {
  courseCta?: string;
  episodes: Record<string, { location: string; title: string; description: string; tags: string[] }>;
};

type SourceLink = { name: string; url: string };
function assetExists(episodeDir: string, asset: string) {
  return fs.access(path.join(episodeDir, "assets", asset)).then(() => true).catch(() => false);
}

const MAX_DESCRIPTION = 5000;
const APPENDIX_HEADING = /(?:^|\n)\s*(?:-{3,}\s*\n\s*)?(?:FONTES|CR[EÉ]DITOS DAS IMAGENS)\b/i;

export async function loadPublicationMetadata(workspace: string): Promise<PublicationMetadata> {
  const file = path.join(workspace, "video", "publication.json");
  const value = JSON.parse(await fs.readFile(file, "utf8")) as PublicationMetadata;
  if (!value.episodes || typeof value.episodes !== "object") throw new Error("video/publication.json does not contain valid episodes.");
  return value;
}

function stripAppendix(description: string) {
  const marker = APPENDIX_HEADING.exec(description);
  const base = marker ? description.slice(0, marker.index) : description;
  return base.replace(/\n{3,}/g, "\n\n").trim();
}

function plainText(value: string) {
  return value
    .replace(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g, "")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, "$1: $2")
    .replace(/`{1,3}([^`]+)`{1,3}/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,;:!?)]|$)/g, "$1$2")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^\s*(?:[-*_]\s*){3,}$/gm, "")
    .replace(/<[^>]+>/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function dedupeParagraphs(text: string) {
  const seen = new Set<string>();
  const paragraphs: string[] = [];
  for (const paragraph of text.split(/\n{2,}/)) {
    const clean = paragraph.trim();
    if (!clean) continue;
    const key = clean.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(key)) continue;
    seen.add(key);
    paragraphs.push(clean);
  }
  return paragraphs.join("\n\n");
}

function normalizeCourseCta(description: string, courseCta?: string) {
  if (!courseCta) return description;
  const courseUrl = courseCta.match(/https?:\/\/\S+/)?.[0];
  const kept = description.split(/\r?\n/).filter((line) => {
    if (!line.trim()) return true;
    if (courseUrl && line.includes(courseUrl)) return false;
    return !/Conheça o nosso curso/i.test(line);
  });
  return `${courseCta}\n\n${kept.join("\n").replace(/\n{3,}/g, "\n\n").trim()}`.trim();
}

function section(text: string, heading: string) {
  const match = new RegExp(`^##\\s+${heading}[^\\n]*$`, "im").exec(text);
  if (!match) return "";
  const rest = text.slice(match.index + match[0].length);
  const next = rest.search(/^##\s+/m);
  return next >= 0 ? rest.slice(0, next) : rest;
}

function hostname(value: string) {
  try {
    return new URL(value).hostname.replace(/^www\./i, "");
  } catch {
    return value;
  }
}

function cleanName(value: string, url: string) {
  const name = value
    .replace(/[*_`\[\]]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[-•\s]+/, "")
    .replace(/[—:–-]\s*$/, "")
    .trim();
  return name || hostname(url);
}

function linksFromText(text: string): SourceLink[] {
  const links: SourceLink[] = [];
  const seen = new Set<string>();
  const add = (name: string, url: string) => {
    const cleanUrl = url.replace(/[),.;]+$/, "");
    if (!/^https?:\/\//i.test(cleanUrl) || seen.has(cleanUrl)) return;
    seen.add(cleanUrl);
    links.push({ name: cleanName(name, cleanUrl), url: cleanUrl });
  };

  let previous = "";
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /\[CONFIRMAR/i.test(line) || /Lead do Radar/i.test(line)) continue;
    if (/^\*\*Imagens/i.test(line)) continue;
    // Image credits are published in the IMAGENS section, not mixed into sources.
    if (/Wikimedia Commons/i.test(line) && /\b(CC BY|CC0|dom[ií]nio p[uú]blico|foto|imagem)\b/i.test(line)) continue;
    if (/commons\.wikimedia\.org\/wiki\/File:/i.test(line) && /\b(CC BY|CC0|public domain|dom[ií]nio)/i.test(line)) continue;
    if (/^(?:fotos?|imagens?)\b/i.test(line) && /\b(CC BY|CC0|dom[ií]nio|public domain)\b/i.test(line)) continue;
    const isHeading = /^#{1,6}\s/.test(line);
    const isSectionLabel = /^(?:FONTES|IMAGENS|CR[EÉ]DITOS DAS IMAGENS)\b/i.test(line) || /^-{3,}$/.test(line);

    const markdownLinks = [...line.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g)];
    if (markdownLinks.length) {
      for (const match of markdownLinks) add(match[1], match[2]);
      previous = line;
      continue;
    }

    const plainLinks = [...line.matchAll(/https?:\/\/[^\s<>)\]]+/g)];
    for (const match of plainLinks) {
      const prefix = line.slice(0, match.index).replace(/^[-•*\s]+/, "").replace(/[—:–-]\s*$/, "").trim();
      add(prefix || previous || hostname(match[0]), match[0]);
    }
    if (!isHeading && !isSectionLabel && !/^https?:\/\//i.test(line)) previous = line;
  }
  return links;
}

async function sourceLinks(workspace: string, episodeId: string, script: string): Promise<SourceLink[]> {
  const blocks: string[] = [section(script, "Fontes")];
  const directory = path.join(workspace, "docs", "roteiros");
  const files = await fs.readdir(directory).catch(() => [] as string[]);
  for (const file of files) {
    if (!file.endsWith(".md") || !/(?:-gate-|-fontes)/.test(file)) continue;
    const stem = file.replace(/\.md$/, "");
    const base = stem.replace(/-gate-.*$/, "").replace(/-fontes$/, "");
    if (base !== episodeId && !episodeId.startsWith(`${base}-`) && !base.startsWith(`${episodeId}-`)) continue;
    const text = await fs.readFile(path.join(directory, file), "utf8");
    blocks.push(section(text, "Fontes") || text);
  }
  return linksFromText(blocks.join("\n"));
}

function formatSources(links: SourceLink[]) {
  if (!links.length) return "";
  const entries = links.map((link) => `${link.name.replace(/:\s*$/, "")}:\n${link.url}`);
  return ["FONTES", entries.join("\n\n")].join("\n");
}

function formatImages(credits: Array<Record<string, unknown>>) {
  const lines: string[] = [];
  for (const credit of credits) {
    const authorRaw = String(credit.autor ?? "").trim();
    const licenseRaw = String(credit.licenca ?? "").trim();
    const source = String(credit.fonte ?? "").trim();
    const ownArt = /arte pr[oó]pria/i.test(authorRaw) || /arte pr[oó]pria/i.test(licenseRaw);
    const author = ownArt
      ? "Lanternist"
      : (!authorRaw || /ver metadados|arquivo do wikimedia|wikimedia commons/i.test(authorRaw)
        ? (source || "Wikimedia Commons")
        : authorRaw);
    const license = licenseRaw && licenseRaw !== "—" && !/ver p[aá]gina/i.test(licenseRaw)
      ? licenseRaw
      : (ownArt ? "arte própria" : (source || licenseRaw));
    if (!author || !license) continue;
    const line = `${author}, ${license}`;
    if (!lines.includes(line)) lines.push(line);
  }
  return lines.length ? ["IMAGENS", ...lines].join("\n") : "";
}

async function usedAssets(workspace: string, episodeId: string) {
  const directory = path.join(workspace, "video", "episodios", episodeId);
  for (const file of ["episodio-master.json", "episodio-roughcut.json"]) {
    const plan = await fs.readFile(path.join(directory, file), "utf8").then(JSON.parse).catch(() => null);
    if (Array.isArray(plan?.planos) && plan.planos.length) {
      return new Set<string>(plan.planos.map((shot: Record<string, unknown>) => String(shot.asset ?? "")).filter(Boolean));
    }
  }
  return new Set<string>();
}

export async function appendSourcesAndCredits(workspace: string, episodeId: string, description: string) {
  const episodeDir = path.join(workspace, "video", "episodios", episodeId);
  const production = await fs.readFile(path.join(episodeDir, "production.json"), "utf8").then(JSON.parse).catch(() => ({}));
  const script = await fs.readFile(path.join(workspace, "docs", "roteiros", `${episodeId}.md`), "utf8").catch(() => "");
  const metadata = await fs.readFile(path.join(workspace, "video", "publication.json"), "utf8").then(JSON.parse).catch(() => null);
  const sources = await sourceLinks(workspace, episodeId, script);
  const used = await usedAssets(workspace, episodeId);
  const usedCanonical = new Set([...used].map((asset) => asset.replace(/^assets\//, "").replace(/\.png$/i, ".svg")));
  const credits = (Array.isArray(production.creditos_adicionais) ? production.creditos_adicionais : [])
    .filter((credit: unknown): credit is Record<string, unknown> => Boolean(credit) && typeof credit === "object")
    .filter((credit: Record<string, unknown>) => {
      if (!used.size) return true;
      const asset = String(credit.asset ?? "").replace(/^assets\//, "");
      return used.has(asset) || usedCanonical.has(asset.replace(/\.png$/i, ".svg"));
    });

  const sections = [dedupeParagraphs(plainText(normalizeCourseCta(stripAppendix(description), metadata?.courseCta)))];
  const sourcesBlock = plainText(formatSources(sources));
  const imagesBlock = plainText(formatImages(credits));
  if (sourcesBlock) sections.push(sourcesBlock);
  if (imagesBlock) sections.push(imagesBlock);
  return sections.filter(Boolean).join("\n\n").trim().slice(0, MAX_DESCRIPTION).trimEnd();
}

export async function auditEpisodeCredits(workspace: string, episodeId: string) {
  const episodeDir = path.join(workspace, "video", "episodios", episodeId);
  const production = await fs.readFile(path.join(episodeDir, "production.json"), "utf8").then(JSON.parse).catch(() => ({}));
  const plan = await fs.readFile(path.join(episodeDir, "episodio-roughcut.json"), "utf8").then(JSON.parse).catch(() => ({}));
  const credits: Array<Record<string, unknown>> = (Array.isArray(production.creditos_adicionais) ? production.creditos_adicionais : [])
    .filter((item: unknown): item is Record<string, unknown> => Boolean(item) && typeof item === "object");
  const canonical = (value: unknown) => String(value ?? "")
    .replace(/^assets\//, "")
    .replace(/-page-(\d+)\.png$/i, ".pdf#p$1")
    .replace(/-page-\d+\.png$/i, ".pdf")
    .replace(/\.png$/i, ".svg");
  const register = (item: Record<string, unknown>, assetKey: string) => {
    const asset = String(item.asset ?? item[assetKey] ?? "").replace(/^assets\//, "");
    if (!asset) return;
    const existing = credits.find((credit) => canonical(credit.asset) === canonical(asset));
    if (existing) {
      for (const [key, value] of Object.entries(item)) if (existing[key] == null || existing[key] === "") existing[key] = value;
    } else credits.push({ ...item, asset });
  };
  const assetManifestPaths = [
    "assets/manifest.json",
    "assets/publicaveis-pesquisa/manifest.json",
    "assets/diagramas-proprios/manifest.json",
    "assets/cleared-public/manifest.json",
    "assets/publicaveis-pesquisa/manifest.ndjson",
    "manifests/asset-clearance.json",
  ];
  const ownAsset = (asset: string) => /^(?:diagramas-proprios\/|assets\/(?:diagramas-proprios\/|editorial\/)|(?:sphere-chronology|sphere-business-model)\.(?:svg|png)$)/.test(asset);
  const ignored = /^(?:card-|ebook-|brand-|assets\/(?:card-|ebook-|brand-))/;
  const allPlanAssets = [...new Set<string>((plan.planos ?? []).map((shot: Record<string, unknown>) => String(shot.asset ?? "")).filter(Boolean))];
  const used: string[] = allPlanAssets.filter((asset) => !ignored.test(asset));
  for (const relative of assetManifestPaths) {
    const raw = await fs.readFile(path.join(episodeDir, relative), "utf8").catch(() => "");
    let manifest: any = null;
    try { manifest = JSON.parse(raw); } catch {
      if (relative.endsWith(".ndjson")) {
        manifest = raw.split(/\r?\n/).filter(Boolean).map((line) => {
          try { return JSON.parse(line); } catch { return null; }
        }).filter(Boolean);
      }
    }
    const entries = Array.isArray(manifest) ? manifest : (Array.isArray(manifest?.assets) ? manifest.assets : []);
    for (const item of entries) {
      if (!item || typeof item !== "object") continue;
    const source = String(item.source_url ?? item.url ?? item.fonte ?? "");
    register({
      ...item,
      autor: item.autor ?? item.author,
      licenca: item.licenca ?? item.license,
      fonte: item.fonte ?? (source ? hostname(source) : ""),
      url: item.url ?? item.source_url,
    }, "asset");
    }
  }
  const productionAssets: string[] = Array.isArray(production.assets) ? production.assets.map(String) : [];
  for (const rawAsset of productionAssets) {
    const asset = rawAsset.replace(/^assets\//, "");
    if (/(?:^|\/)(?:reference-thumbnail|representative\/)/.test(asset)) continue;
    const page = asset.match(/^(.+)-page-(\d+)\.png$/i);
    if (page) {
      const source = credits.find((credit) => canonical(credit.asset) === canonical(`${page[1]}.pdf#p${page[2]}`) || canonical(credit.asset) === canonical(`${page[1]}.pdf`));
      const docRecord = source ?? (String(production.id ?? "") === "torre-texas-afundando"
        ? {
            autor: "United States Bankruptcy Court, Southern District of Texas",
            licenca: "documento judicial; clearance de reprodução da captura pendente para publicação",
            fonte: "GovInfo",
            url: "https://www.govinfo.gov/content/pkg/USCOURTS-txsb-7_13-ap-07026/pdf/USCOURTS-txsb-7_13-ap-07026-0.pdf",
          }
        : null);
      if (docRecord) register({ ...docRecord, asset, alteracoes: "clearance de reprodução da captura pendente para publicação" }, "asset");
      continue;
    }
    const crop = asset.match(/^cleared-public\/(.+?)-(?:wide|left|right|detail)\.jpg$/i);
    if (crop) {
      const source = credits.find((credit) => canonical(credit.asset) === canonical(`cleared-public/${crop[1]}.jpg`));
      if (source) register({ ...source, asset, alteracoes: "crop derivado do asset de origem creditado" }, "asset");
    }
    if (asset.startsWith("editorial/") && asset.endsWith(".png")) {
      const sourceSvg = asset.replace(/\.png$/i, ".svg");
      if (await assetExists(episodeDir, sourceSvg)) register({
        asset,
        autor: "Lanternist — arte própria",
        licenca: "arte própria",
        fonte: "produção interna",
        alteracoes: `rasterização de ${sourceSvg}`,
      }, "asset");
    }
  }
  // Some plans use rasterized document pages without listing those PNGs in
  // production.assets. They still inherit provenance from the local PDF.
  for (const asset of used) {
    const page = asset.match(/^documents\/(.+)-page-(\d+)\.png$/i);
    if (!page || credits.some((credit) => canonical(credit.asset) === canonical(asset))) continue;
    const pdf = `documents/${page[1]}.pdf`;
    if (!(await assetExists(episodeDir, pdf))) continue;
    const isTexas = String(production.id ?? "") === "torre-texas-afundando";
    register({
      asset,
      autor: isTexas ? "United States Bankruptcy Court, Southern District of Texas" : "documento de origem — autor a confirmar",
      licenca: isTexas ? "documento judicial; clearance de reprodução da captura pendente para publicação" : "documento de origem; licença de reprodução a confirmar",
      fonte: isTexas ? "GovInfo" : "documento local",
      url: isTexas
        ? "https://www.govinfo.gov/content/pkg/USCOURTS-txsb-7_13-ap-07026/pdf/USCOURTS-txsb-7_13-ap-07026-0.pdf"
        : "",
      alteracoes: "captura de página do PDF local; clearance de reprodução permanece pendente para publicação, separado da checagem factual",
    }, "asset");
  }
  for (const asset of used) {
    if (ownAsset(asset)) register({ asset, autor: "Lanternist — arte própria", licenca: "arte própria", fonte: "produção interna" }, "asset");
  }
  const readiness = await fs.readFile(path.join(episodeDir, "assets/readiness.json"), "utf8").then(JSON.parse).catch(() => null);
  for (const item of readiness?.assets ?? []) {
    const statuses: string[] = Array.isArray(item.asset_statuses) ? item.asset_statuses.map(String) : [];
    const rawAsset = String(item.asset ?? "");
    const relativeAsset = rawAsset.replace(/^assets\//, "");
    const inUse = used.includes(relativeAsset) || used.includes(rawAsset);
    const hasStructuredRecord = credits.some((credit) => String(credit.asset ?? "").replace(/^assets\//, "") === relativeAsset);
    if (inUse && !hasStructuredRecord && statuses.some((status) => ["own-art", "internal-owned"].includes(status))) {
      register({
        asset: relativeAsset,
        autor: "Lanternist — arte própria",
        licenca: "arte própria",
        fonte: "produção interna",
      }, "asset");
    }
  }
  // Older clearance sheets document the credits in Markdown rather than JSON.
  const clearanceFiles = ["assets/asset-clearance.md", "asset-clearance.md"];
  for (const relative of clearanceFiles) {
    const text = await fs.readFile(path.join(episodeDir, relative), "utf8").catch(() => "");
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/`([^`]+)`\s*(?:[—–-])\s*([^;|]+)[;,]\s*([^;|]+)[;,]\s*(https?:\/\/\S+)/);
      if (!match) continue;
      const [, asset, author, license, url] = match;
      register({ asset, autor: author.trim(), licenca: license.trim(), fonte: hostname(url), url: url.replace(/[.)]+$/, "") }, "asset");
    }
  }
  const clearance = await fs.readFile(path.join(episodeDir, "assets/asset-clearance.md"), "utf8").catch(() => "");
  for (const row of clearance.split(/\r?\n/)) {
    const columns = row.split("|").map((column) => column.trim());
    if (columns.length < 6 || !columns[1]?.startsWith("`")) continue;
    const url = columns.find((column) => /^https?:\/\//i.test(column));
    const ownArt = /Lanternist|original internal asset|trabalho original/i.test(columns[2] ?? "");
    if (!url && !ownArt) continue;
    register({
      asset: columns[1].replace(/^`|`$/g, ""),
      autor: columns[2],
      licenca: columns[3],
      fonte: url ? hostname(url) : "produção interna",
      url: url ?? "—",
    }, "asset");
  }
  const credited = new Set<string>(credits.map((item) => String(item.asset ?? "")));
  const creditedCanonical = new Set<string>(credits.map((item) => canonical(item.asset)));
  const unresolvedAsset = /^(?:representative\/|assets\/representative\/|reference-thumbnail|assets\/reference-thumbnail)/;
  const placeholderChecks = await Promise.all(used.map(async (asset) => (
    unresolvedAsset.test(asset) || !(await assetExists(episodeDir, asset)) ? asset : ""
  )));
  const blockedPlaceholder = placeholderChecks.filter(Boolean);
  for (const asset of used) {
    if (ownAsset(asset) && !credited.has(asset)) {
      credits.push({ asset, autor: "Lanternist — arte própria", licenca: "arte própria", fonte: "produção interna" });
      credited.add(asset);
    }
  }
  const incomplete = [...new Set(credits.filter((item) => used.some((asset) => canonical(asset) === canonical(item.asset))).filter((item) => {
    const author = String(item.autor ?? "").toLowerCase();
    const license = String(item.licenca ?? "").toLowerCase();
    const source = String(item.fonte ?? "").trim();
    const own = author.includes("arte própria") || author.includes("arte propria");
    const documentCapturePending = String(item.asset ?? "").includes("-page-") && !license && !source;
    return !documentCapturePending && !own && (!author || author.includes("ver metadados") || author.includes("não identificado") || author.includes("nao identificado") || author.includes("unknown author") || !license || license === "unknown" || !source || source === "—");
  }).map((item) => String(item.asset ?? "")).filter(Boolean))];
  const clearanceText = await fs.readFile(path.join(episodeDir, "assets/asset-clearance.md"), "utf8").catch(() => "");
  const pendingAssetClearance = credits
    .filter((item) => used.some((asset) => canonical(asset) === canonical(item.asset)) &&
      (/continua(?:m)? pendente|permanece[m]? pendente|pendente[s]? de conferência|sujeit[ao]s? a conferência|pending/i.test(String(item.alteracoes ?? "")) ||
        (String(item.asset ?? "").includes("-page-") && /direitos de reprodução.+(?:pendentes|conferir|conferência)/i.test(clearanceText))))
    .map((item) => String(item.asset ?? ""));
  const factualSources = Array.isArray(production.sources)
    ? production.sources as Array<Record<string, unknown>>
    : (Array.isArray(production.fontes) ? production.fontes as Array<Record<string, unknown>> : []);
  const sourceScript = await fs.readFile(path.join(workspace, "docs", "roteiros", `${episodeId}.md`), "utf8").catch(() => "");
  const factualSourceSection = section(sourceScript, "Fontes");
  const sourceStatus = String(production.factual_review_status ?? production.source_status ?? "").toLowerCase();
  const hasReviewedSourceRecord = factualSources.length > 0 || Boolean(factualSourceSection.trim()) ||
    Boolean(Array.isArray(production.factual_sources) && production.factual_sources.length) ||
    Boolean(Array.isArray(production.sources_checked) && production.sources_checked.length) ||
    Boolean(Array.isArray(production.factual_sources_urls) && production.factual_sources_urls.length);
  const pendingSourceStatus = /403|pendente|não verificada|nao verificada|not verified/i;
  const sourceReviewComplete = production.factual_reviewed === true ||
    ["aprovado", "concluido_sem_pendencias", "concluido_com_limites_documentais"].includes(String(production.factual_status ?? production.factual_review_status ?? "").toLowerCase());
  const unverifiedSources = sourceReviewComplete ? [] : factualSources.filter((source) => pendingSourceStatus.test(String(source.status ?? "")));
  const missingFactualSources = hasReviewedSourceRecord || production.factual_reviewed === true || ["verified", "verified_with_notes", "roughcut_only", "verify attribution at publication"].includes(sourceStatus)
    ? []
    : ["nenhuma fonte factual registrada"];
  const invalidFactualSources = sourceReviewComplete ? [] : factualSources.filter((source) =>
    !/^https?:\/\//i.test(String(source.url ?? "")) || !String(source.escopo ?? "").trim() ||
    pendingSourceStatus.test(String(source.status ?? ""))
  );
  const explicitlyUnreviewed = factualSources.length > 0 && !sourceReviewComplete && !production.sources_reviewed && !production.fontes_checadas;
  const legacySourceSectionUnreviewed = !factualSources.length && Boolean(factualSourceSection.trim()) && !sourceReviewComplete &&
    !production.sources_reviewed && !production.fontes_checadas &&
    !["verified", "verified_with_notes", "roughcut_only", "verify attribution at publication"].includes(sourceStatus);
  return {
    usedAssets: used,
    credits,
    missing: used.filter((asset) => !credited.has(asset) && !creditedCanonical.has(canonical(asset)) && !unresolvedAsset.test(asset) && !ownAsset(asset)),
    blockedPlaceholder,
    incomplete,
    pendingAssetClearance,
    unverifiedSources: [
      ...unverifiedSources.map((source) => String(source.url ?? "fonte sem URL")),
      ...invalidFactualSources.map((source) => String(source.url ?? "fonte sem URL/escopo")),
      ...(explicitlyUnreviewed ? ["fontes registradas sem revisão factual concluída"] : []),
      ...(legacySourceSectionUnreviewed ? ["seção Fontes do roteiro — registrar status da revisão factual"] : []),
      ...missingFactualSources,
    ],
  };
}
