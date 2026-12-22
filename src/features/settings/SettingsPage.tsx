import { useEffect, useState, type ReactNode } from "react";
import { Check, Eye, EyeOff, FolderOpen, ImageOff, KeyRound, RefreshCw, Server, Upload, Youtube } from "lucide-react";
import { settingsApi } from "../../api/settings";
import type { Channel } from "../../api/types";
import { presentationTitle } from "../../lib/presentationPrivacy";

type PrivacySettings = { blurImages: boolean; hideTitles: boolean };
type SettingsTab = "project" | "youtube" | "privacy" | "ai";

export function SettingsPage({ channels, connecting, workspaceName, workspaceCanConfigure, onConnect, onWorkspace }: {
  channels: Channel[];
  connecting: boolean;
  workspaceName: string;
  workspaceCanConfigure: boolean;
  onConnect: (includeUpload?: boolean) => void;
  onWorkspace: () => void;
}) {
  const [tab, setTab] = useState<SettingsTab>("project");
  const [geminiKey, setGeminiKey] = useState("");
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [keyMessage, setKeyMessage] = useState("");
  const [provider, setProvider] = useState("gemini");
  const [providerKey, setProviderKey] = useState("");
  const [youtubeKey, setYoutubeKey] = useState("");
  const [quota, setQuota] = useState("10000");
  const [generalMessage, setGeneralMessage] = useState("");
  const [whisperxEndpoint, setWhisperxEndpoint] = useState("");
  const [whisperxKey, setWhisperxKey] = useState("");
  const [whisperxHasKey, setWhisperxHasKey] = useState(false);
  const [whisperxMessage, setWhisperxMessage] = useState("");
  const [whisperxBusy, setWhisperxBusy] = useState(false);
  const [whisperxVisible, setWhisperxVisible] = useState(false);
  const [groqModel, setGroqModel] = useState("whisper-large-v3-turbo");
  const [groqKey, setGroqKey] = useState("");
  const [groqHasKey, setGroqHasKey] = useState(false);
  const [groqMessage, setGroqMessage] = useState("");
  const [groqBusy, setGroqBusy] = useState(false);
  const [agentProvider, setAgentProvider] = useState("claude");
  const [agentKey, setAgentKey] = useState("");
  const [agentHasKey, setAgentHasKey] = useState(false);
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentMessage, setAgentMessage] = useState("");
  const [privacy, setPrivacy] = useState<PrivacySettings>(() => {
    try { return { blurImages: false, hideTitles: false, ...JSON.parse(localStorage.getItem("lanternist-results-privacy") ?? "{}") }; } catch { return { blurImages: false, hideTitles: false }; }
  });

  useEffect(() => {
    void settingsApi.keys().then((data) => {
      setGeminiConfigured(Boolean(data.gemini));
      if (data.aiProvider) setProvider(data.aiProvider);
      if (data.quotaLimit) setQuota(String(data.quotaLimit));
    }).catch(() => undefined);
    void settingsApi.whisperx().then((data) => { setWhisperxEndpoint(data.endpoint); setWhisperxHasKey(Boolean(data.hasKey)); }).catch(() => undefined);
    void settingsApi.groq().then((data) => { setGroqModel(data.model); setGroqHasKey(Boolean(data.hasKey)); }).catch(() => undefined);
    void settingsApi.agent().then((data) => { setAgentProvider(data.provider); setAgentHasKey(data.hasKey); }).catch(() => undefined);
  }, []);
  useEffect(() => { localStorage.setItem("lanternist-results-privacy", JSON.stringify(privacy)); }, [privacy]);

  async function saveGemini() {
    setSavingKey(true); setKeyMessage("");
    try { await settingsApi.saveGeminiKey(geminiKey); setGeminiKey(""); setGeminiConfigured(true); setKeyMessage("Gemini key saved locally."); }
    catch (error) { setKeyMessage(error instanceof Error ? error.message : "Failed to save the key."); }
    finally { setSavingKey(false); }
  }
  async function saveGeneral() {
    setSavingKey(true); setGeneralMessage("");
    try {
      await settingsApi.saveGeneral({ ai_provider: provider, provider_key: providerKey, api_key: youtubeKey, quota_limit: Number(quota) || 10000 });
      setProviderKey(""); setGeneralMessage("General AI and YouTube settings saved locally.");
    } catch (error) { setGeneralMessage(error instanceof Error ? error.message : "Failed to save settings."); }
    finally { setSavingKey(false); }
  }
  async function saveWhisperx() {
    setWhisperxBusy(true); setWhisperxMessage("");
    try {
      const data = await settingsApi.saveWhisperx(whisperxEndpoint, whisperxKey);
      setWhisperxEndpoint(data.endpoint);
      setWhisperxKey("");
      setWhisperxHasKey(Boolean(data.hasKey));
      setWhisperxMessage("WhisperX API saved locally.");
    } catch (error) {
      setWhisperxMessage(error instanceof Error ? error.message : "Failed to save WhisperX.");
    } finally { setWhisperxBusy(false); }
  }
  async function testWhisperx() {
    setWhisperxBusy(true); setWhisperxMessage("");
    try {
      const data = await settingsApi.testWhisperx();
      setWhisperxMessage(data.busy ? "WhisperX responded, but the GPU is busy." : "WhisperX is available.");
    } catch (error) {
      setWhisperxMessage(error instanceof Error ? error.message : "Could not reach WhisperX.");
    } finally { setWhisperxBusy(false); }
  }
  async function saveGroq() {
    setGroqBusy(true); setGroqMessage("");
    try {
      const data = await settingsApi.saveGroq(groqModel, groqKey);
      setGroqModel(data.model);
      setGroqKey("");
      setGroqHasKey(Boolean(data.hasKey));
      setGroqMessage("Groq API saved locally.");
    } catch (error) {
      setGroqMessage(error instanceof Error ? error.message : "Failed to save Groq.");
    } finally { setGroqBusy(false); }
  }
  async function testGroq() {
    setGroqBusy(true); setGroqMessage("");
    try {
      const data = await settingsApi.testGroq();
      setGroqMessage(data.detail || "Groq is available.");
    } catch (error) {
      setGroqMessage(error instanceof Error ? error.message : "Could not reach Groq.");
    } finally { setGroqBusy(false); }
  }
  async function saveAgent() {
    setAgentBusy(true); setAgentMessage("");
    try {
      const data = await settingsApi.saveAgent(agentProvider, agentKey);
      setAgentKey(""); setAgentHasKey(data.hasKey); setAgentMessage("General AI saved. It stays separate from production AI.");
    } catch (error) { setAgentMessage(error instanceof Error ? error.message : "Failed to save general AI."); }
    finally { setAgentBusy(false); }
  }
  const uploadReady = channels.some((channel) => channel.canUpload);

  function privacySwitch(key: "blurImages" | "hideTitles", title: string, description: string, icon: ReactNode) {
    return (
      <div className="setting-row">
        <span className="status-icon">{icon}</span>
        <div className="grow"><h3>{title}</h3><p>{description}</p></div>
        <button type="button" role="switch" aria-checked={privacy[key]} aria-label={title} className={`switch ${privacy[key] ? "on" : ""}`} onClick={() => setPrivacy((current) => ({ ...current, [key]: !current[key] }))} />
      </div>
    );
  }

  return (
    <div className="feature-page settings-page">
      <div className="page-header">
        <div>
          <h1>Preferences</h1>
          <p className="subtitle">Connections and where Lanternist keeps data on this computer.</p>
        </div>
      </div>

      <div className="prefs-layout">
        <nav className="panel prefs-nav" aria-label="Preferences sections">
          <button type="button" className={`pref-item ${tab === "project" ? "active" : ""}`} onClick={() => setTab("project")}><FolderOpen size={19} aria-hidden="true" /> Project</button>
          <button type="button" className={`pref-item ${tab === "youtube" ? "active" : ""}`} onClick={() => setTab("youtube")}><Youtube size={19} aria-hidden="true" /> YouTube</button>
          <button type="button" className={`pref-item ${tab === "privacy" ? "active" : ""}`} onClick={() => setTab("privacy")}><EyeOff size={19} aria-hidden="true" /> Privacy</button>
          <button type="button" className={`pref-item ${tab === "ai" ? "active" : ""}`} onClick={() => setTab("ai")}><KeyRound size={19} aria-hidden="true" /> Artificial intelligence</button>
        </nav>

        <div className="prefs-body">
          {tab === "project" && (
            <section className="panel">
              <div className="panel-title"><div><h2>Local project</h2><p className="panel-note">The workspace is read from this computer; no project content is uploaded by this screen.</p></div><FolderOpen size={23} aria-hidden="true" /></div>
              <div className="setting-row"><div className="grow"><h3>Active workspace</h3><p>{workspaceName || "No workspace selected"}</p></div><span className="badge">{workspaceCanConfigure ? "Selected folder" : "Pinned by environment"}</span></div>
              <div className="setting-row"><div className="grow"><h3>Data location</h3><p>Settings live under <code>~/.lanternist-web</code>; shared credentials live under <code>~/.lanternist</code>.</p></div><button type="button" className="btn outline" onClick={onWorkspace} disabled={!workspaceCanConfigure}><FolderOpen size={16} aria-hidden="true" />{workspaceCanConfigure ? "Change project folder" : "Folder pinned by environment"}</button></div>
            </section>
          )}

          {tab === "youtube" && (
            <section className="panel">
              <div className="panel-title"><div><h2>Authorized accounts</h2><p className="panel-note">Use the Google account that manages the channel. The permission stays on this computer.</p></div><Youtube size={23} aria-hidden="true" /></div>
              {channels.length ? (
                <div className="settings-channel-list">
                  {channels.map((channel, index) => (
                    <div className="setting-row settings-channel" key={channel.channelId}>
                      <span className="avatar channel-avatar-m3"><Youtube size={18} aria-hidden="true" /></span>
                      <div className="grow">
                        <h3 className={privacy.hideTitles ? "privacy-blurred-text" : ""}>{presentationTitle(channel.title, privacy.hideTitles, `Channel ${index + 1}`)}</h3>
                        <p className={privacy.hideTitles ? "privacy-blurred-text" : ""}>{privacy.hideTitles ? channel.channelId : channel.canUpload ? "Research, Analytics and upload authorized" : "Read and Analytics authorized"}</p>
                      </div>
                      <Check size={19} aria-hidden="true" />
                    </div>
                  ))}
                </div>
              ) : <p className="panel-note">No connected account.</p>}
              <div className="settings-actions">
                <button className="btn outline" onClick={() => onConnect(false)} disabled={connecting}><RefreshCw size={16} aria-hidden="true" />{connecting ? "Waiting for Google…" : "Connect account"}</button>
                <button className="btn primary" onClick={() => onConnect(true)} disabled={connecting}><Upload size={16} aria-hidden="true" />{uploadReady ? "Reauthorize permissions" : "Authorize uploads"}</button>
              </div>
            </section>
          )}

          {tab === "privacy" && (
            <section className="panel">
              <div className="panel-title"><div><h2>Results presentation</h2><p className="panel-note">These options protect the on-screen presentation only. They do not change thumbnails, videos or YouTube data.</p></div></div>
              {privacySwitch("blurImages", "Blur images", "Applies blur to channel images in Results.", <ImageOff size={21} aria-hidden="true" />)}
              {privacySwitch("hideTitles", "Hide names and titles", "Hides channel names and titles in the presentation.", <EyeOff size={21} aria-hidden="true" />)}
            </section>
          )}

          {tab === "ai" && (
            <>
              <section className="panel">
                <div className="panel-title"><div><h2>Google Gemini · TTS voice</h2><p className="panel-note">Key used by the Batch API to generate narration. It is separate from the YouTube key.</p></div><KeyRound size={23} aria-hidden="true" /></div>
                <div className="input-group">
                  <div className="field grow"><label htmlFor="gemini-key">Gemini API key</label><input id="gemini-key" type="password" value={geminiKey} onChange={(event) => setGeminiKey(event.target.value)} placeholder={geminiConfigured ? "Key saved · paste another to replace" : "Paste a Google AI Studio key"} /></div>
                  <button type="button" className="btn primary" onClick={() => void saveGemini()} disabled={savingKey || !geminiKey.trim()}><KeyRound size={16} aria-hidden="true" />{savingKey ? "Saving…" : "Save Gemini key"}</button>
                </div>
                {keyMessage && <p className="settings-message">{keyMessage}</p>}
              </section>

              <section className="panel">
                <div className="panel-title"><div><h2>Remote WhisperX</h2><p className="panel-note">Optional API to transcribe narration and generate timestamps using a GPU on another computer. Keep the endpoint private with authentication.</p></div><Server size={23} aria-hidden="true" /></div>
                <div className="settings-form-grid">
                  <label className="field"><span>API endpoint</span><div className="secret-field"><input type={whisperxVisible ? "text" : "password"} value={whisperxEndpoint} onChange={(event) => setWhisperxEndpoint(event.target.value)} placeholder="https://private-server:8000" autoComplete="off" /><button type="button" className="icon-btn" onClick={() => setWhisperxVisible((value) => !value)} aria-label={whisperxVisible ? "Hide WhisperX URL" : "Show WhisperX URL"} title={whisperxVisible ? "Hide URL" : "Show URL"}>{whisperxVisible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}</button></div></label>
                  <label className="field"><span>X-API-Key</span><input type="password" value={whisperxKey} onChange={(event) => setWhisperxKey(event.target.value)} placeholder={whisperxHasKey ? "Key saved · paste another to replace" : "Leave empty if the server does not require a key"} /></label>
                </div>
                <div className="settings-actions">
                  <button className="btn primary" onClick={() => void saveWhisperx()} disabled={whisperxBusy || !whisperxEndpoint.trim()}>{whisperxBusy ? "Saving…" : "Save WhisperX"}</button>
                  <button className="btn outline" onClick={() => void testWhisperx()} disabled={whisperxBusy || !whisperxEndpoint.trim()}>Test connection</button>
                </div>
                {whisperxMessage && <p className="settings-message">{whisperxMessage}</p>}
              </section>

              <section className="panel">
                <div className="panel-title"><div><h2>Groq · transcription with timestamps</h2><p className="panel-note">Remote alternative to WhisperX and local faster-whisper. It uses the Groq audio API; the key stays only in the local profile.</p></div><Server size={23} aria-hidden="true" /></div>
                <div className="settings-form-grid">
                  <label className="field"><span>Model</span><input value={groqModel} onChange={(event) => setGroqModel(event.target.value)} placeholder="whisper-large-v3-turbo" autoComplete="off" /></label>
                  <label className="field"><span>Groq API key</span><input type="password" value={groqKey} onChange={(event) => setGroqKey(event.target.value)} placeholder={groqHasKey ? "Key saved · paste another to replace" : "Paste a key from console.groq.com"} /></label>
                </div>
                <div className="settings-actions">
                  <button className="btn primary" onClick={() => void saveGroq()} disabled={groqBusy || !groqModel.trim() || (!groqKey.trim() && !groqHasKey)}>{groqBusy ? "Saving…" : "Save Groq"}</button>
                  <button className="btn outline" onClick={() => void testGroq()} disabled={groqBusy || !groqHasKey}>Test connection</button>
                </div>
                {groqMessage && <p className="settings-message">{groqMessage}</p>}
              </section>

              <section className="panel">
                <div className="panel-title"><div><h2>Production AI</h2><p className="panel-note">Used for research, scripts and video automations. It can stay on DeepSeek or Gemini without affecting general AI.</p></div><KeyRound size={23} aria-hidden="true" /></div>
                <div className="settings-form-grid">
                  <label className="field"><span>Provider</span><select value={provider} onChange={(event) => setProvider(event.target.value)}><option value="gemini">Google Gemini</option><option value="openai">OpenAI</option><option value="deepseek">DeepSeek</option><option value="claude">Claude</option><option value="opencode">OpenCode</option></select></label>
                  <label className="field"><span>Provider API key</span><input type="password" value={providerKey} onChange={(event) => setProviderKey(event.target.value)} placeholder="Paste the key" /></label>
                  <label className="field"><span>YouTube Data API key</span><input type="password" value={youtubeKey} onChange={(event) => setYoutubeKey(event.target.value)} placeholder="Optional for public reads" /></label>
                  <label className="field"><span>Daily quota limit</span><input type="number" min="1" value={quota} onChange={(event) => setQuota(event.target.value)} /></label>
                </div>
                <div className="settings-actions"><button className="btn primary" onClick={() => void saveGeneral()} disabled={savingKey}>{savingKey ? "Saving…" : "Save production AI"}</button></div>
                {generalMessage && <p className="settings-message">{generalMessage}</p>}
              </section>

              <section className="panel">
                <div className="panel-title"><div><h2>Workspace general AI</h2><p className="panel-note">Separate from production AI. Use Claude to analyze files and propose changes without spending the key used to generate videos.</p></div><KeyRound size={23} aria-hidden="true" /></div>
                <div className="settings-form-grid">
                  <label className="field"><span>Provider</span><select value={agentProvider} onChange={(event) => setAgentProvider(event.target.value)}><option value="claude">Claude · Anthropic</option><option value="openai">OpenAI</option><option value="deepseek">DeepSeek</option><option value="gemini">Google Gemini</option></select></label>
                  <label className="field"><span>General AI API key</span><input type="password" value={agentKey} onChange={(event) => setAgentKey(event.target.value)} placeholder={agentHasKey ? "Key saved · paste another to replace" : "Paste a separate key"} /></label>
                </div>
                <div className="settings-actions"><button className="btn primary" onClick={() => void saveAgent()} disabled={agentBusy || !agentKey.trim()}>{agentBusy ? "Saving…" : "Save general AI"}</button></div>
                {agentMessage && <p className="settings-message">{agentMessage}</p>}
              </section>
            </>
          )}

          <div className="settings-note"><strong>Security</strong><span>Lanternist keeps credentials in the local profile and does not send them to the browser or to the repository.</span></div>
        </div>
      </div>
    </div>
  );
}
