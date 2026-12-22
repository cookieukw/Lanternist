import { useEffect, useRef, useState } from "react";
import { ProductionPage } from "../features/production/ProductionPage";
import { ResultsPage } from "../features/results/ResultsPage";
import { ResearchPage } from "../features/research/ResearchPage";
import { ReferencesPage } from "../features/references/ReferencesPage";
import { PublicationPage } from "../features/publication/PublicationPage";
import { WorkspacePage } from "../features/workspace/WorkspacePage";
import { SettingsPage } from "../features/settings/SettingsPage";
import { ScriptsPage } from "../features/scripts/ScriptsPage";
import { GeneralAiPage } from "../features/general-ai/GeneralAiPage";
import { StoragePage } from "../features/storage/StoragePage";
import { SilencePage } from "../features/silence/SilencePage";
import { workspaceApi, youtubeApi } from "../api/workspace";
import { referencesApi } from "../api/research";
import type { Channel, Episode } from "../api/types";
import { Sidebar, type NavLabel } from "./Sidebar";
import { Topbar } from "./Topbar";

const tabs: NavLabel[] = ["Workspace", "Research", "References", "Scripts", "Production", "Audio editor", "Publishing", "Results", "Storage", "General AI", "Preferences"];
const legacyTabs: Record<string, NavLabel> = {
  "Pesquisa": "Research",
  "Referências": "References",
  "Roteiros": "Scripts",
  "Produção": "Production",
  "Editar áudio": "Audio editor",
  "Publicação": "Publishing",
  "Resultados": "Results",
  "Armazenamento": "Storage",
  "IA geral": "General AI",
  "Preferências": "Preferences",
};

function initialTab(): NavLabel {
  const saved = localStorage.getItem("lanternist-active-tab") ?? "";
  const mapped = legacyTabs[saved] ?? saved;
  return tabs.includes(mapped as NavLabel) ? mapped as NavLabel : "Workspace";
}

export default function App() {
  const [active, setActive] = useState<NavLabel>(initialTab);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [channelsLoaded, setChannelsLoaded] = useState(false);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [workspaceConfigured, setWorkspaceConfigured] = useState(false);
  const [workspaceCanConfigure, setWorkspaceCanConfigure] = useState(true);
  const [workspaceName, setWorkspaceName] = useState("");
  const [workspacePathInput, setWorkspacePathInput] = useState("");
  const [workspacePickerOpen, setWorkspacePickerOpen] = useState(false);
  const [workspaceSaving, setWorkspaceSaving] = useState(false);
  const [workspaceError, setWorkspaceError] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [notice, setNotice] = useState("");
  const [apiError, setApiError] = useState("");
  const [selectedEpisode, setSelectedEpisode] = useState("");
  const oauthPoll = useRef<number | null>(null);
  const oauthPopup = useRef<Window | null>(null);
  const oauthResultReceived = useRef(false);

  function navigate(label: NavLabel) {
    setActive(label);
    setMobileNavOpen(false);
  }

  async function loadChannels() {
    const data = await youtubeApi.channels();
    setChannels(data.channels ?? []);
    setChannelsLoaded(true);
  }

  async function loadEpisodes() {
    const data = await workspaceApi.load();
    setEpisodes(data.episodes ?? []);
    setWorkspaceConfigured(Boolean(data.configured));
    setWorkspaceCanConfigure(Boolean(data.canConfigure));
    setWorkspaceName(data.workspaceName ?? "");
  }

  async function refreshData() {
    const results = await Promise.allSettled([loadChannels(), loadEpisodes()]);
    const failure = results.find((result) => result.status === "rejected");
    if (failure?.status === "rejected") {
      setApiError(failure.reason instanceof Error ? failure.reason.message : "Failed to read local data.");
    } else {
      setApiError("");
    }
  }

  async function configureWorkspace(event: React.FormEvent) {
    event.preventDefault();
    setWorkspaceSaving(true);
    setWorkspaceError("");
    try {
      await workspaceApi.configure(workspacePathInput);
      setWorkspacePickerOpen(false);
      setWorkspacePathInput("");
      await refreshData();
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : "Failed to configure the folder.");
    } finally {
      setWorkspaceSaving(false);
    }
  }

  useEffect(() => {
    localStorage.setItem("lanternist-active-tab", active);
    document.title = `Lanternist — ${active}`;
    const view = document.getElementById("view");
    if (view) view.scrollTop = 0;
  }, [active]);

  useEffect(() => {
    if (active === "Production" || active === "Workspace") void loadEpisodes();
  }, [active]);

  useEffect(() => {
    void refreshData();
    const onVisibility = () => { if (document.visibilityState === "visible") void refreshData(); };
    const onOAuthMessage = (event: MessageEvent) => {
      if (event.origin !== "http://127.0.0.1:8787" || event.data?.type !== "lanternist-oauth-result") return;
      oauthResultReceived.current = true;
      if (oauthPoll.current) window.clearInterval(oauthPoll.current);
      oauthPoll.current = null;
      oauthPopup.current = null;
      setConnecting(false);
      setNotice(event.data.success ? `${event.data.title}: authorization complete.` : `${event.data.title}: no changes were made.`);
      void refreshData();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("message", onOAuthMessage);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("message", onOAuthMessage);
      if (oauthPoll.current) window.clearInterval(oauthPoll.current);
    };
  }, []);

  async function connectYouTube(includeUpload = false) {
    setConnecting(true);
    setNotice("Opening Google account selection in another tab…");
    oauthResultReceived.current = false;
    try {
      const popup = window.open("about:blank", "lanternist-google-oauth", "popup,width=560,height=720");
      if (!popup) throw new Error("The browser blocked the window. Allow pop-ups for Lanternist and try again.");
      oauthPopup.current = popup;
      const data = await youtubeApi.authStart(includeUpload);
      popup.location.href = data.url;
      setNotice(includeUpload ? "Choose the channel and authorize uploads on Google." : "Choose the account that manages the channel.");
      oauthPoll.current = window.setInterval(async () => {
        if (popup.closed) {
          if (oauthPoll.current) window.clearInterval(oauthPoll.current);
          oauthPoll.current = null;
          oauthPopup.current = null;
          if (oauthResultReceived.current) return;
          await refreshData();
          setConnecting(false);
          setNotice("The window was closed before authorization finished. No changes were made.");
        }
      }, 900);
    } catch (error) {
      oauthPopup.current?.close();
      oauthPopup.current = null;
      setConnecting(false);
      setNotice(error instanceof Error ? error.message : "Failed to start OAuth.");
    }
  }

  async function saveReference(searchId: string, videoId: string) {
    await referencesApi.save(searchId, videoId);
  }

  function openWorkspacePicker() {
    setWorkspacePickerOpen(true);
    setActive("Workspace");
    setMobileNavOpen(false);
  }

  function renderPage() {
    switch (active) {
      case "Preferences":
        return <SettingsPage channels={channels} connecting={connecting} workspaceName={workspaceName} workspaceCanConfigure={workspaceCanConfigure} onConnect={connectYouTube} onWorkspace={openWorkspacePicker} />;
      case "Scripts":
        return <ScriptsPage />;
      case "Research":
        return <ResearchPage channels={channels} channelsLoaded={channelsLoaded} connecting={connecting} onConnect={connectYouTube} onSaveReference={saveReference} />;
      case "References":
        return <ReferencesPage />;
      case "Publishing":
        return <PublicationPage channels={channels} connecting={connecting} notice={notice} onConnect={connectYouTube} />;
      case "Results":
        return <ResultsPage channels={channels} channelsLoaded={channelsLoaded} apiError={apiError} connecting={connecting} notice="" onConnect={connectYouTube} onChannelsChanged={() => void loadChannels()} />;
      case "Production":
        return <ProductionPage episodes={episodes} selectedId={selectedEpisode} onSelect={setSelectedEpisode} onRefresh={() => void refreshData()} workspaceConfigured={workspaceConfigured} onConfigureWorkspace={() => setActive("Workspace")} onOpenScripts={(episodeId) => { if (episodeId) localStorage.setItem("lanternist-selected-script", episodeId); setActive("Scripts"); }} />;
      case "Storage":
        return <StoragePage />;
      case "Audio editor":
        return <SilencePage />;
      case "General AI":
        return <GeneralAiPage />;
      default:
        return <WorkspacePage
          episodes={episodes}
          workspaceConfigured={workspaceConfigured}
          workspaceName={workspaceName}
          workspaceCanConfigure={workspaceCanConfigure}
          workspacePickerOpen={workspacePickerOpen}
          workspacePathInput={workspacePathInput}
          workspaceSaving={workspaceSaving}
          workspaceError={workspaceError}
          apiError={apiError}
          channels={channels}
          connecting={connecting}
          notice={notice}
          onWorkspacePathChange={setWorkspacePathInput}
          onConfigureWorkspace={configureWorkspace}
          onCancelWorkspacePicker={() => { setWorkspacePickerOpen(false); setWorkspaceError(""); }}
          onOpenWorkspacePicker={openWorkspacePicker}
          onRefresh={() => void refreshData()}
          onConnect={connectYouTube}
          onOpenProduction={() => navigate("Production")}
          onOpenEpisode={(id) => { setSelectedEpisode(id); navigate("Production"); }}
        />;
    }
  }

  return (
    <div id="shell">
      <Sidebar
        active={active}
        episodeCount={episodes.length}
        onNavigate={navigate}
        mobileOpen={mobileNavOpen}
      />
      {mobileNavOpen && <button type="button" className="m3-sidebar-backdrop" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
      <div id="main">
        <Topbar
          active={active}
          workspaceName={workspaceName}
          workspaceConfigured={workspaceConfigured}
          workspaceCanConfigure={workspaceCanConfigure}
          onOpenWorkspace={openWorkspacePicker}
          onToggleMobile={() => setMobileNavOpen((open) => !open)}
        />
        <div id="view" tabIndex={-1}>{renderPage()}</div>
      </div>
    </div>
  );
}
