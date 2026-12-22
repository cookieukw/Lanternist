# Screenshots — fictional data

The images in this folder were generated on **22 Dec 2026** with Lanternist's web interface (`web/`) after the Material 3-style redesign and the English UI switch. They use a **1440 × 900 px** viewport, headless Google Chrome and `playwright-core`.

To avoid exposing real channels, metrics or scripts, the captures used an isolated `HOME` with:

- three **fictional channels**: Arquivo Urbano (`@arquivourbano`), Oficina das Cidades (`@oficinadascidades`) and Sinal de Obra (`@sinaldeobra`);
- six fictional episodes at different stages, from “Script approval” to “Master approved”;
- **fake** API keys and tokens, valid only for the local interface (never used against external services);
- simulated responses for Research and YouTube Analytics, identified here and in the data itself as demo content.

The channels JSON is at [`mock-data/channels.json`](mock-data/channels.json); the episodes are at [`mock-data/episodes.json`](mock-data/episodes.json). These files are **not** credentials and do not work against YouTube.

| File | Screen / state | What it shows |
|---|---|---|
| `workspace.png` | Workspace | Production summary, next steps, connected channels and episodes needing attention. |
| `radar.png` | Research (initial) | Local YouTube Data API quota, video search, channel radar and fact-check tabs, and AI interpretation entry point. |
| `radar-resultados.png` | Research (after a simulated search) | Five demo results with outlier, subscribers and time since publication, each with a save-reference action. |
| `referencias.png` | References | Local list of saved videos with thumbnail, publish date, score and actions. |
| `roteiros.png` | Scripts → Editor | Script editor with title, word count, editorial actions, fact-check, approval and excerpt review. |
| `producao.png` | Production (In production) | List by review stage, seven-gate progress and the episode inspector for episode 02 in “Asset preparation”. |
| `producao-revisao.png` | Production (In review) | Episode 01 with a rendered master (“Master in review”) and pending human approval. |
| `publicacao.png` | Publishing | Eligible masters, selection, scheduling, batch quota estimate and the list of masters not yet eligible. |
| `resultados.png` | Results | Public views, processed Analytics, watch time, daily chart and YouTube Analytics table. |
| `editar-audio.png` | Audio editor | Three-step flow to import a Kdenlive `.otio` timeline, review cuts and export an editable copy. |
| `armazenamento.png` | Storage | Virtualized inventory of `video/out/` with protected masters, removable previews/rough cuts and the select-all control. |
| `ia-geral.png` | General AI | Read-only workspace consultant with file selection, prompt and submit action. |
| `preferencias.png` | Preferences (Project tab) | Active workspace, data location, privacy notes and the tabbed Preferences layout. |
| `preferencias-ia.png` | Preferences → Artificial intelligence | Google Gemini TTS voice, remote WhisperX and Groq configuration. |
| `preferencias-ia-2.png` | Preferences → Artificial intelligence (scrolled) | Groq, Production AI, Workspace general AI and quota settings. |

The captures show the web interface in **English** (the default language). Episode and channel titles remain in Brazilian Portuguese because they are fictional channel content, not interface labels.

## Known limitations of the captures

- The layout is desktop-first and the documentation captures use 1440 × 900. The web shell is responsive: at a 390 × 844 viewport the sidebar becomes a drawer and the 11 areas were checked without horizontal page overflow, but no mobile screenshots are included here.
- Research and the Results chart use simulated responses; they do not prove real quota consumption or real YouTube data.
- The “Approve master” action and uploads to YouTube were **not** triggered during the captures.
