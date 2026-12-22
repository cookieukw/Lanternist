export type Channel = {
  channelId: string;
  title: string;
  customUrl?: string;
  thumbnailUrl?: string;
  canUpload?: boolean;
};

export type Episode = {
  id: string;
  title: string;
  stage: string;
  hasMaster: boolean;
  hasRoughcut?: boolean;
  hasTtsReview?: boolean;
  hasKokoroMini?: boolean;
  gates: Record<string, boolean>;
  phase: string;
  isSeries: boolean;
  error?: string;
  thumbnailUrl?: string;
  alignmentReady?: boolean;
  alignmentMeanSimilarity?: number;
  alignmentLowSimilarity?: string[];
  alignmentEmptySegments?: string[];
  alignmentWarnings?: string[];
  alignmentCaptionCount?: number;
  alignmentCaptionIssues?: string[];
  ttsProcessing?: boolean;
  ttsDone?: number;
  ttsTotal?: number;
  kokoroReady?: boolean;
  roteiroAprovado?: boolean;
};

export type WorkspaceResponse = {
  configured: boolean;
  canConfigure: boolean;
  workspaceName: string;
  episodes: Episode[];
};

export type RenderJob = { jobId: string; status: string; log: string[]; error?: string; exitCode?: number | null; progress?: number; stage?: string };

export type SubtitleCue = { inicio: number; fim: number; texto: string; segment_id?: string };
export type SubtitleResponse = { cues: SubtitleCue[]; meta: Record<string, unknown>; words: number; meanSimilarity: number };
