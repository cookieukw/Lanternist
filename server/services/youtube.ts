import { dataDir } from "../config.js";
import { YouTubeDataService } from "../youtube-data.js";

export const youtubeData = new YouTubeDataService(dataDir);
