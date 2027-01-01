import { CustomGenre } from "src/types/Genre";

export const API_ENDPOINT_URL = "https://api.tvmaze.com/";

export const MAIN_PATH = {
  root: "",
  browse: "browse",
  genreExplore: "genre",
};

export const ARROW_MAX_WIDTH = 60;
export const COMMON_TITLES: CustomGenre[] = [
  { name: "TVMaze Catalog", apiString: "all" },
  { name: "Top Rated", apiString: "top_rated" },
];

export const APP_BAR_HEIGHT = 70;

export const INITIAL_DETAIL_STATE = {
  id: undefined,
  mediaType: undefined,
  mediaDetail: undefined,
};
