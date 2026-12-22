import { CheckCircle2, ChevronDown, CircleHelp, FolderOpen, Menu } from "lucide-react";
import type { NavLabel } from "./Sidebar";

export function Topbar({ active, workspaceName, workspaceConfigured, workspaceCanConfigure, onOpenWorkspace, onToggleMobile }: {
  active: NavLabel;
  workspaceName: string;
  workspaceConfigured: boolean;
  workspaceCanConfigure: boolean;
  onOpenWorkspace: () => void;
  onToggleMobile: () => void;
}) {
  return (
    <header id="topbar">
      <button type="button" className="icon-btn mobile-menu" onClick={onToggleMobile} aria-label="Open navigation" title="Navigation">
        <Menu size={21} aria-hidden="true" />
      </button>

      <button
        type="button"
        className="workspace-select"
        onClick={onOpenWorkspace}
        disabled={!workspaceCanConfigure}
        title={workspaceCanConfigure ? "Switch workspace" : "Workspace fixed by the environment"}
        aria-label="Select workspace"
      >
        <span className="folder-ic"><FolderOpen size={18} aria-hidden="true" /></span>
        <span className="name">{workspaceConfigured ? workspaceName : "Select workspace"}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>

      <span className="bar-sep" aria-hidden="true" />
      <span className="muted top-section">{active}</span>

      <div className="spacer" />
      <span className="local"><CheckCircle2 size={16} aria-hidden="true" /> Local read</span>
      <button type="button" className="icon-btn" aria-label="Help" title="Help" onClick={() => window.alert("Lanternist is a local-first production workbench. Open the README for setup, keys and workflow details.")}>
        <CircleHelp size={20} aria-hidden="true" />
      </button>
    </header>
  );
}
