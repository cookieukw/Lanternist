import { ArrowRight, FileText } from "lucide-react";
import type { Episode } from "../../../api/types";
import { episodeStageTone } from "../production-utils";
import { displayStage } from "../../../lib/display";
import { presentationTitle, readPresentationPrivacy } from "../../../lib/presentationPrivacy";

export type FilterKey = "all" | "production" | "review" | "complete";

export function EpisodeListPanel({ episodes, allEpisodes, selectedId, filter, onFilter, onSelect, bucket, stageClass: _stageClass }: {
  episodes: Episode[];
  allEpisodes: Episode[];
  selectedId?: string;
  filter: FilterKey;
  onFilter: (filter: FilterKey) => void;
  onSelect: (id: string) => void;
  bucket: (episode: Episode) => Exclude<FilterKey, "all">;
  stageClass: (episode: Episode) => string;
}) {
  const privacy = readPresentationPrivacy();
  const complete = allEpisodes.filter((episode) => bucket(episode) === "complete").length;
  const review = allEpisodes.filter((episode) => bucket(episode) === "review").length;
  const production = allEpisodes.length - complete - review;
  const filters: Array<[FilterKey, string]> = [
    ["all", `All · ${allEpisodes.length}`],
    ["production", `In production · ${production}`],
    ["review", `In review · ${review}`],
    ["complete", `Completed · ${complete}`],
  ];

  return (
    <section className="episode-list-panel" aria-label="List of episodes">
      <div className="episode-filters" role="group" aria-label="Filter episodes">
        {filters.map(([key, label]) => (
          <button key={key} className={`episode-filter ${filter === key ? "active" : ""}`} onClick={() => onFilter(key)}>{label}</button>
        ))}
      </div>
      <div className="episode-list-head">
        <strong>{filter === "all" ? "Episodes" : filter === "review" ? "In review" : filter === "complete" ? "Completed" : "In production"}</strong>
        <span>{episodes.length}</span>
      </div>
      <div className="episode-list-rows" tabIndex={0} aria-label="Scroll through the episode list">
        {episodes.length ? episodes.map((episode) => {
          const index = allEpisodes.findIndex((item) => item.id === episode.id) + 1;
          return (
            <button
              type="button"
              key={episode.id}
              aria-pressed={episode.id === selectedId}
              className={`episode-list-row ${episode.id === selectedId ? "selected" : ""}`}
              onClick={() => onSelect(episode.id)}
            >
              <span className={`episode-thumb ${bucket(episode) === "complete" ? "ready" : ""}`}>{episode.thumbnailUrl ? <img src={episode.thumbnailUrl} alt="" /> : <b>{String(index).padStart(2, "0")}</b>}</span>
               <span className="episode-list-copy"><strong className={privacy.hideTitles ? "privacy-blurred-text" : ""}>{presentationTitle(episode.title, privacy.hideTitles)}</strong><small className={privacy.hideTitles ? "privacy-blurred-text" : ""}>{episode.id}</small></span>
               <span className={`stage-chip stage-chip--${episodeStageTone(episode)}`}><i />{displayStage(episode.stage)}</span>
              <ArrowRight size={15} />
            </button>
          );
        }) : <div className="production-empty"><FileText size={18} /><span>No episodes in this filter.</span></div>}
      </div>
    </section>
  );
}
