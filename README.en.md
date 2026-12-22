# Lanternist Web

**A local-first production workbench to research, write, produce, review and publish videos on YouTube.**

Lanternist Web is the web version of Lanternist: a **React + Vite** frontend with an **Express/TypeScript** backend that keeps OAuth, quota and YouTube tasks out of the browser. The interface uses the Material 3 redesign, is in **English by default**, and is organized into 11 areas: Workspace, Research, References, Scripts, Production, Audio editor, Publishing, Results, Storage, General AI and Preferences.

It is not a video editor and does not buy media, API credits or licenses for you. The app reads and writes data in the local workspace selected by the user.

[Português](README.md) · [English](README.en.md) · [Screenshots and fictional data](docs/screenshots/README.md) · [Documentation](docs/)

> **About the screenshots:** all images on this page were captured on 22 Dec 2026 with an isolated profile, fictional channels and simulated Research/Analytics responses, using the web interface in English. No real channel data appears in them. See the methodology in [`docs/screenshots/`](docs/screenshots/README.md).

## Contents

- [How it works](#how-it-works)
- [Interface screenshots](#interface-screenshots)
- [The video creation process](#the-video-creation-process)
- [Installation](#installation)
- [YouTube: API key, OAuth, Analytics and upload](#youtube-api-key-oauth-analytics-and-upload)
- [Other integrations](#other-integrations)
- [Local data and privacy](#local-data-and-privacy)
- [Project structure](#project-structure)
- [Known limitations](#known-limitations)

## How it works

High-level flow:

```mermaid
flowchart LR
  Q[Topic or question] --> R[Research<br/>YouTube Data API + outlier]
  R --> REF[Saved references]
  REF --> S[Script<br/>editor + fact-check]
  S --> A[Sources and assets<br/>licenses + credits]
  A --> RC[Visual rough cut]
  RC --> TTS[Narration<br/>Kokoro mini → Gemini Batch]
  TTS --> SYN[Synchronization<br/>Whisper / Groq / WhisperX]
  SYN --> MASTER[Rendered master]
  MASTER --> APPROVE{Human approval}
  APPROVE -->|approved master| PUB[Publishing / scheduling]
  APPROVE -->|revise| MASTER
  PUB --> RES[Results<br/>YouTube Analytics]
```

- **Local-first:** the frontend and main workflow do not depend on a Lanternist server. The backend listens only on `127.0.0.1:8787` and Vite on `127.0.0.1:5173`; external APIs are called by the backend, not the browser.
- **Explicit cost:** every external integration has its own costs, quotas and policies. Lanternist does not bypass free tiers or provider limits.
- **Human approval:** renders can run in the background, but the `master` gate is never closed merely because the file exists; approval and uploading to YouTube are explicit actions.

### What stays local and what goes to the cloud

- **Local:** workspace files, references, scripts, plans, thumbnails, audio, logs and keys in the local profile (`~/.lanternist-web` and `~/.lanternist`).
- **Remote (when configured):** YouTube Data API, YouTube Analytics, upload/thumbnail, Gemini Batch TTS, text providers, Groq, WhisperX and AI endpoints.

## Interface screenshots

The screenshots below show the **web interface, in English**, with the Material 3 redesign. Channel and episode data is fictional; episode titles remain in Portuguese because they represent the channel's content.

### 1. Workspace — the entry dashboard

![Lanternist Workspace with six episodes, production stages and fictional channels](docs/screenshots/workspace.png)

It shows total episodes, how many need attention, what is in production, approved masters, the Investigate → Write → Produce → Publish flow, the current episode with its next action, and connected channels.

### 2. Research — research and performance signals

![Research: local quota, video search and channel radar and fact-check tabs](docs/screenshots/radar.png)

**Research** queries the YouTube Data API through a connected account, applies filters (duration, channel size, period, language, region, ordering) and computes an outlier by comparing videos with each other. A search can be interpreted by AI first: you review the suggested query and filters before spending quota.

![Research results with fictional videos, outlier scores and save buttons](docs/screenshots/radar-resultados.png)

The outlier is an **exploratory comparison**, not a prediction of retention, CTR or revenue:

```text
outlier ≈ [0.45 · percentile(relative views)
         + 0.35 · percentile(velocity)
         + 0.20 · percentile(views / subscribers)]
         × (0.5 + 0.5 · min(1, sample / 5))
```

- “relative views” = video views ÷ median views of the other videos from the same channel found by the search;
- “velocity” = views per day since publication;
- “sample” = number of videos from the same channel found by that search;
- when subscriber counts are hidden, subscriber weight is handled conservatively; the result is never a performance guarantee;
- the value depends on the pairs in that search: comparing the same video in different queries can change its score.

The screen also includes a channel comparator (outliers, cadence, posting days and hours) and a fact-check that takes claims + source URLs. The dossier only classifies what is supported by the provided URLs.

### 3. References — what deserves to come back

![Reference list with thumbnail, frame and script options](docs/screenshots/referencias.png)

**References** stores title, channel, date, duration, views, subscribers, thumbnail and score. From here you can download the thumbnail, capture a frame at a specific second (via `yt-dlp`/FFmpeg when installed), and use the reference as a starting point for a script.

### 4. Scripts — text, facts and versions

![Script editor with word count and editorial actions](docs/screenshots/roteiros.png)

The editor exposes explicit actions: fact-check and fix the script, regenerate, insert merchandising, revise only the selected excerpt, approve and save. The visible flow is **check facts → apply and save → TTS preview → Production → generate narration**.

The packaging tab (title, description and tags) is optional and does not change the video; the TTS preview shows exactly the text that will be spoken, without technical notes.

### 5. Production — stage, gates and inspector

![Production in progress with episodes by stage and episode inspector](docs/screenshots/producao.png)

The list groups episodes under **In production**, **In review** and **Completed**. The inspector shows the seven-gate checklist, the current stage and the actions available for that episode; any long action has progress, logs and a failure reason.

![Episode in review: master already rendered, awaiting human approval](docs/screenshots/producao-revisao.png)

When a master MP4 exists but the `master` gate has not been approved, the episode appears under **In review**. Lanternist never closes that gate merely because the file exists.

### 6. Publishing — scheduling and credit auditing

![Publishing with approved masters, quota estimate and description audit](docs/screenshots/publicacao.png)

Only episodes with an existing master, an approved `master` gate and an entry in `video/publication.json` become candidates. Upload is an explicit action, with a channel, dates in `America/Sao_Paulo`, an interval between videos and a quota estimate. Scheduling does not modify the master or credits.

### 7. Results — what YouTube reports

![Results with public views, processed Analytics, daily chart and table](docs/screenshots/resultados.png)

The screen combines **YouTube Analytics** data (private metrics from the authorized channel, such as processed views and watch time) with public counters from the Data API. Data can lag; the chart uses processed Analytics, not the instant counter.

### 8. Audio editor — cleaning a Kdenlive timeline

![Audio editor: import, review cuts and export](docs/screenshots/editar-audio.png)

It imports an `.otio` file exported from Kdenlive, analyzes pauses and writes an **editable copy** with video and audio shifted together. The original stays untouched. It is optional, and the result should be reviewed before entering the pipeline.

### 9. Storage — inventory and assisted cleanup

![Storage listing protected masters, previews and rough cuts](docs/screenshots/armazenamento.png)

It lists what is in `video/out/` in a virtualized list, separates protected masters from previews, rough cuts and minis, offers **Select all removable** and only removes selected items. Masters stay protected and nothing outside `video/out/` is touched.

### 10. General AI — read-only file consultant

![General AI with workspace files and a prompt field](docs/screenshots/ia-geral.png)

**General AI** is separate from production automations and can use another provider/key. It reads only the text files selected in the workspace and responds/proposes a plan; the first version **does not modify files**. Context is limited to the chosen files.

### 11. Preferences — connections, voice and transcription

![Preferences: Project tab with active workspace and data location](docs/screenshots/preferencias.png)

![Preferences: Gemini, remote WhisperX and Groq](docs/screenshots/preferencias-ia.png)

![Preferences: Groq, Production AI, General AI and quota fields](docs/screenshots/preferencias-ia-2.png)

The **Preferences** tabs cover the workspace, connected YouTube accounts, result-presentation privacy options and artificial intelligence: the Gemini key for TTS, remote WhisperX endpoint/key, Groq key/model, production AI provider and general AI provider. Key fields never display the saved value.

## The video creation process

File names follow the workspace layout (`video/episodios/<slug>/`). The backend gate order is **script → sources → assets → rough cut → TTS → synchronization → master**.

### 0. Workspace

The web app stores the chosen path in `~/.lanternist-web/settings.json`; the `LANTERNIST_WORKSPACE` variable pins the workspace. The folder must contain `video/episodios/`.

### 1. Research: sources and signals

- Research uses the YouTube Data API with filters and computes the outlier described above.
- Saved references can become the starting point for a script.
- Fact-checking only classifies what is supported by the provided URLs; without a source, the result stays inconclusive.

### 2. Writing: script, facts and voice

- Scripts live in the workspace's `docs/roteiros/` and are edited in **Scripts**.
- Fact-checking produces a separate proposal that only replaces the text after approval and saving.
- The TTS preview uses the narration text without technical notes.

### 3. Preparing assets and credits

- The gate checklist covers sources, licenses and assets.
- The assets panel imports files from Wikimedia Commons and records author, license and source in `production.json`.
- The thumbnail is stored in the workspace's `assets/thumbnails/` and normalized to PNG 1280×720.

### 4. Building the visual rough cut

- The plan in `episodio-roughcut.json` defines shots, assets, duration and movement.
- The rough cut is rendered in the background to `video/out/`.
- Upstream gates must be complete before rendering the master.

### 5. Generating narration

- **Kokoro local** can generate a mini/rough cut with voice for review.
- **Gemini Batch TTS** generates final narration in batches; progress is recorded and can be resumed.
- The `tts` gate is only closed after human review and approval.

### 6. Synchronizing and captioning

- Alignment can use local `faster-whisper`, **Groq** (transcription/timestamps) or remote **WhisperX** on a GPU.
- The pipeline compares the transcript with the script and asks for review when they diverge.
- Captions can be assembled and checked in Production.

### 7. Rendering the master

- The master render runs in the background and only appears in `video/out/` when it succeeds.
- Master approval requires the previous checkpoints and explicit review.

### 8. Approving and publishing

- Uploading to YouTube is an explicit action in **Publishing**.
- Scheduling uses `video/publication.json`, accepts `America/Sao_Paulo` times and an interval between videos.
- Upload and thumbnail use the connected OAuth account; thumbnail errors are recorded in the job.

### 9. After publishing

- **Results** combines private Analytics with public Data API counters.
- Privacy options allow blurring images and hiding titles for on-screen presentation.

---

## Installation

### Requirements

- **Node.js 20+** and npm.
- **Python 3** with the modules used by the workspace TTS/render scripts and **FFmpeg/FFprobe** for rendering and audio analysis.
- For local transcription: `faster-whisper` and dependencies from `requirements.txt`.
- For the Kokoro mini: a separate runtime at `~/kokoro-tts` (or `KOKORO_HOME`) with `kokoro-v1.0.onnx` and `voices-v1.0.bin`.
- **System:** Linux, macOS or Windows, paying attention to external tools; the web backend listens only on `127.0.0.1`.

### Run locally

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173`. `npm run dev` starts the Express API on `127.0.0.1:8787` and Vite on `127.0.0.1:5173`. To run only the API, use `npm run dev:api`.

Useful variables:

```bash
export LANTERNIST_PYTHON="/path/to/venv/bin/python"
export LANTERNIST_PYTHONPATH="/path/to/workspace"
export LANTERNIST_WORKSPACE="/path/to/your/workspace"  # optional; pins the workspace
```

Other variables: `LANTERNIST_PORT` (default `8787`), `LANTERNIST_OAUTH_CLIENT` (path to `client_secret.json`). The local web profile lives in `~/.lanternist-web` and reads the shared profile in `~/.lanternist`.

### Build

```bash
npm run typecheck
npm run build
```

The build writes to `dist/`; for local use, the documented flow is `npm run dev` (the build does not include a production server). To validate new screenshots/docs, see [`docs/screenshots/README.md`](docs/screenshots/README.md).

## YouTube: API key, OAuth, Analytics and upload

### 1. YouTube Data API v3 key

1. In Google Cloud Console, enable **YouTube Data API v3**.
2. Create an API key and restrict it to YouTube Data API v3.
3. Save the key in **Preferences → Artificial intelligence → Production AI → YouTube Data API key** (or in `~/.lanternist/settings.json`, through the backend).

The quota counter shown on screen is a local estimate; the final limit is Google's. Each search consumes units according to the API methods and number of pages.

### 2. OAuth: Google account, Analytics and upload

1. In the Google Cloud project, configure the OAuth consent screen.
2. Create an OAuth client and download the JSON as `~/.lanternist/client_secret.json` (or point `LANTERNIST_OAUTH_CLIENT` to it).
3. Connect the channel in **Preferences → YouTube** or through the account button in the app. The account is authorized in the browser and tokens live in `~/.lanternist-web/tokens/` with restricted permissions.
4. Upload OAuth requires YouTube scopes; revoke access in the Google account if a token leaks.

### 3. YouTube Analytics

**Results** calls `reports.query` with the `views` and `estimatedMinutesWatched` metrics, grouped by day, for the chosen period. It also fetches public counters (views, videos, subscribers) through the Data API. Data can lag by up to about 72 h; the screen warns when the latest available day is delayed.

### 4. Upload and scheduling

- The video needs an approved `master` gate, an existing file and metadata in `video/publication.json`.
- Upload can be immediate or scheduled with `publishAt` in `America/Sao_Paulo`, respecting the configured interval.
- The thumbnail is uploaded automatically after video processing; thumbnail failures are recorded in the job for review.

## Other integrations

- **Gemini Batch TTS:** separate key in **Preferences → Artificial intelligence → Google Gemini · TTS voice**. Used for final narration; voice testing is optional.
- **Groq:** remote transcription/timestamps API; configure model and key in **Preferences → Artificial intelligence → Groq**.
- **Remote WhisperX:** optional endpoint and `X-API-Key` for GPU alignment on another machine.
- **Local faster-whisper:** local alignment when installed in the workspace Python.
- **Local Kokoro:** review voice for mini/rough cuts; it does not replace final narration.
- **Text providers:** production AI and general AI can use different providers and keys (`gemini`, `openai`, `deepseek`, `claude`, `opencode`).
- **Fact-check:** takes claims + source URLs; only classifies based on those URLs.
- **Local media and tools:** `yt-dlp` to download reference videos/frames, FFmpeg/FFprobe for media, and Kdenlive `.otio` for the Audio editor.

## Local data and privacy

- `~/.lanternist-web/settings.json` — chosen workspace and web settings.
- `~/.lanternist-web/tokens/` — OAuth tokens for connected accounts.
- `~/.lanternist-web/references.json` and `research-presets.json` — local references and presets.
- `~/.lanternist/settings.json` and `~/.lanternist/secrets.json` — local keys and providers.
- `.gitignore` ignores `.env`, `.env.*`, `.lanternist/`, `.lanternist-web/`, `client_secret*.json`, `youtube-grant-*.json`, `node_modules/`, `dist/`, `*.tsbuildinfo` and temporary files.
- Never commit keys, tokens, `.env` or `client_secret.json`; check `git status` before pushing.

## Project structure

```text
.
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig*.json
├── public/fonts/              # Roboto + Material Design Icons
├── server/                    # Express/TypeScript API (port 8787)
│   ├── routes/                # workspace, research, scripts, production, publishing, settings…
│   ├── services/              # AI, TTS, synchronization, publishing, fact-check
│   └── storage/               # local profile, channels, references, publishing
├── src/                       # React/Vite frontend
│   ├── shell/                 # App, Sidebar, Topbar
│   ├── features/              # Workspace, Research, References, Scripts, Production…
│   ├── api/                   # typed HTTP client
│   └── lib/                   # display, privacy, helpers
├── docs/                      # documentation and captures
│   └── screenshots/           # 15 screenshots + mock-data + README
└── README.md / README.en.md
```

## Known limitations

- The interface is **desktop-first**; the shell adapts to narrow screens (tested at 390 × 844 with no horizontal page overflow, with the sidebar turning into a drawer), but there is no native mobile app.
- Research and Results depend on a connected Google account, quotas and external APIs; the documentation screenshots use simulated responses.
- The **Daily quota limit** field is displayed and saved, but the backend still uses a fixed 10,000-unit limit.
- Masters are protected from deletion by Storage; retaining derived files still requires a human decision.
- The app does not upload or render without an explicit action; master approval remains manual.
- The UI is in English; channel content (scripts, titles and narration) may remain in Portuguese.

## Credits and licenses

- Roboto and Material Design Icons fonts are distributed under their licenses in `public/fonts/`.
- Licenses for React, Vite, Express, googleapis, FFmpeg and other dependencies follow their original projects; FFmpeg may be distributed under LGPL/GPL depending on the build used.
- Channel, episode, metric and API response data in the screenshots is **fictional**; the JSON files are in [`docs/screenshots/mock-data/`](docs/screenshots/mock-data/).

---

_Web documentation updated on 22 Dec 2026. Portuguese original: [`README.md`](README.md)._
