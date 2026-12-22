# Lanternist Web

Local-first workbench built with React/Vite and an Express/TypeScript backend that keeps
OAuth and YouTube tasks out of the browser. There is no predefined demo channel, episode
or progress data.

## Run locally

Requirements: Node.js 20+, npm and, to render masters, Python 3, FFmpeg and FFprobe.

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173`. The backend listens on `127.0.0.1:8787`; Vite
proxies the `/api` routes. To validate the production build:

```bash
npm run build
```

## Workspace and features

Choose a workspace folder in the interface. It must contain `video/episodios/`;
production features also use `assets/`, `scripts/` and `video/out/`.
The app reads and writes data in the selected workspace. Generated files in
`video/out/` and WAVs in `video/episodios/*/audio/` are not source code and
stay out of Git.

The folder selected by the profile is stored in `~/.lanternist-web/settings.json`.
You can pin a development workspace with `LANTERNIST_WORKSPACE`.

## YouTube OAuth

The backend reads `~/.lanternist/client_secret.json` or the path defined by
`LANTERNIST_OAUTH_CLIENT`. Authorized credentials live in
`~/.lanternist-web/tokens/`, outside the repository. The user selects the Google account
and grants the requested scopes on the official screen; never commit tokens or
`client_secret` files.

## Current features

- real workspace, production and gate reading;
- YouTube research and references with cache and a local quota counter;
- master review, rendering and approval;
- video metadata and individual scheduling, with an editable interval;
- automatic thumbnail upload after video processing, with API errors recorded in the job;
- analytics for the connected account.

Uploads require the `youtube.upload` permission and are only sent after an explicit action
in the interface.

## Interface

The UI uses the Material 3-style shell from the redesign, with English as its default
language (the older desktop client remains in Brazilian Portuguese). At narrow widths the
sidebar becomes a drawer; the layout is desktop-first and the screenshots under
`docs/screenshots/` are captured at 1440 × 900.
