import { Activity, AudioLines, Bookmark, Bot, ChartColumn, Clapperboard, FileText, HardDrive, LayoutDashboard, Search, Settings2, Upload } from "lucide-react";

export type NavLabel = "Workspace" | "Research" | "References" | "Scripts" | "Production" | "Audio editor" | "Publishing" | "Results" | "Storage" | "General AI" | "Preferences";

const primary: Array<{ label: NavLabel; icon: typeof LayoutDashboard }> = [
  { label: "Workspace", icon: LayoutDashboard },
];

const creation: Array<{ label: NavLabel; icon: typeof LayoutDashboard }> = [
  { label: "Research", icon: Search },
  { label: "References", icon: Bookmark },
  { label: "Scripts", icon: FileText },
  { label: "Production", icon: Clapperboard },
  { label: "Audio editor", icon: AudioLines },
  { label: "Publishing", icon: Upload },
];

const tools: Array<{ label: NavLabel; icon: typeof LayoutDashboard }> = [
  { label: "Results", icon: Activity },
  { label: "Storage", icon: HardDrive },
  { label: "General AI", icon: Bot },
];

function NavButton({ item, active, episodeCount, onNavigate }: {
  item: { label: NavLabel; icon: typeof LayoutDashboard };
  active: NavLabel;
  episodeCount: number;
  onNavigate: (label: NavLabel) => void;
}) {
  const { label, icon: Icon } = item;
  return (
    <button
      type="button"
      className={`nav-link ${active === label ? "active" : ""}`}
      onClick={() => onNavigate(label)}
      title={label}
      aria-current={active === label ? "page" : undefined}
    >
      <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
      <span className="nav-label">{label}</span>
      {label === "Production" && <span className="counter">{episodeCount}</span>}
    </button>
  );
}

export function Sidebar({ active, episodeCount, onNavigate, mobileOpen = false }: {
  active: NavLabel;
  episodeCount: number;
  onNavigate: (label: NavLabel) => void;
  mobileOpen?: boolean;
}) {
  return (
    <aside id="sidebar" className={mobileOpen ? "open" : ""} aria-label="Main navigation">
      <div className="brand">
        <span className="brandmark"><ChartColumn size={20} strokeWidth={2.2} aria-hidden="true" /></span>
        <span className="brand-name">lanternist</span>
      </div>

      {primary.map((item) => <NavButton key={item.label} item={item} active={active} episodeCount={episodeCount} onNavigate={onNavigate} />)}

      <div className="nav-section">Create</div>
      {creation.map((item) => <NavButton key={item.label} item={item} active={active} episodeCount={episodeCount} onNavigate={onNavigate} />)}

      <div className="nav-section">Tools</div>
      {tools.map((item) => <NavButton key={item.label} item={item} active={active} episodeCount={episodeCount} onNavigate={onNavigate} />)}

      <div className="nav-bottom">
        <NavButton item={{ label: "Preferences", icon: Settings2 }} active={active} episodeCount={episodeCount} onNavigate={onNavigate} />
      </div>
    </aside>
  );
}
