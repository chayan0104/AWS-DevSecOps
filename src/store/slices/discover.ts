import { tvmazeApi } from "./apiSlice";
import { MEDIA_TYPE, PaginatedMovieResult } from "src/types/Common";
import { Movie, MovieDetail } from "src/types/Movie";
import { createSlice, isAnyOf } from "@reduxjs/toolkit";
import { Genre } from "src/types/Genre";

type TvMazeShow = {
  id: number;
  name: string;
  summary?: string | null;
  premiered?: string | null;
  genres?: string[];
  rating?: { average?: number | null };
  image?: { medium?: string; original?: string } | null;
  language?: string;
  runtime?: number | null;
  officialSite?: string | null;
};

const genreId = (name: string) => Array.from(name.toLowerCase()).reduce((id, char) => (id * 31 + char.charCodeAt(0)) >>> 0, 7);
const normalizeShow = (show: TvMazeShow): Movie => {
  const image = show.image?.original ?? show.image?.medium ?? null;
  return {
    id: show.id,
    title: show.name,
    original_title: show.name,
    overview: (show.summary ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(),
    release_date: show.premiered ?? "",
    genre_ids: (show.genres ?? []).map(genreId),
    poster_path: image,
    backdrop_path: image,
    adult: false,
    original_language: show.language ?? "",
    popularity: show.rating?.average ?? 0,
    vote_count: 0,
    video: false,
    vote_average: show.rating?.average ?? 0,
  };
};

const toPage = (shows: TvMazeShow[], page: number): PaginatedMovieResult => ({
  page: page + 1,
  total_pages: shows.length === 250 ? page + 2 : page + 1,
  total_results: shows.length,
  results: shows.map(normalizeShow),
});

const initialState: Record<string, Record<string, PaginatedMovieResult>> = {};
export const initialItemState: PaginatedMovieResult = {
  page: 0,
  results: [],
  total_pages: 0,
  total_results: 0,
};

const discoverSlice = createSlice({
  name: "discover",
  initialState,
  reducers: {
    setNextPage: (state, action) => {
      const { mediaType, itemKey } = action.payload;
      state[mediaType][itemKey].page += 1;
    },
    initiateItem: (state, action) => {
      const { mediaType, itemKey } = action.payload;
      if (!state[mediaType]) state[mediaType] = {};
      if (!state[mediaType][itemKey]) state[mediaType][itemKey] = initialItemState;
    },
  },
  extraReducers(builder) {
    builder.addMatcher(
      isAnyOf(
        extendedApi.endpoints.getVideosByMediaTypeAndCustomGenre.matchFulfilled,
        extendedApi.endpoints.getVideosByMediaTypeAndGenreId.matchFulfilled
      ),
      (state, action) => {
        const { page, results, total_pages, total_results, mediaType, itemKey } = action.payload;
        state[mediaType][itemKey].page = page;
        state[mediaType][itemKey].results.push(...results);
        state[mediaType][itemKey].total_pages = total_pages;
        state[mediaType][itemKey].total_results = total_results;
      }
    );
  },
});

export const { setNextPage, initiateItem } = discoverSlice.actions;
export default discoverSlice.reducer;

const extendedApi = tvmazeApi.injectEndpoints({
  endpoints: (build) => ({
    getVideosByMediaTypeAndGenreId: build.query<
      PaginatedMovieResult & { mediaType: MEDIA_TYPE; itemKey: number | string },
      { mediaType: MEDIA_TYPE; genreId: number; page: number }
    >({
      query: ({ page }) => `shows?page=${Math.max(0, page - 1)}`,
      transformResponse: (shows: TvMazeShow[], _meta, { mediaType, genreId: selectedGenreId, page }) => {
        const filtered = shows.filter((show) =>
          (show.genres ?? []).some((name) => genreId(name) === selectedGenreId)
        );
        const result = toPage(filtered, page - 1);
        result.total_pages = shows.length === 250 ? page + 1 : page;
        return { ...result, mediaType, itemKey: selectedGenreId };
      },
    }),
    getVideosByMediaTypeAndCustomGenre: build.query<
      PaginatedMovieResult & { mediaType: MEDIA_TYPE; itemKey: number | string },
      { mediaType: MEDIA_TYPE; apiString: string; page: number }
    >({
      query: ({ page }) => `shows?page=${Math.max(0, page - 1)}`,
      transformResponse: (shows: TvMazeShow[], _meta, { mediaType, apiString, page }) => {
        const orderedShows = apiString === "top_rated"
          ? [...shows].sort((a, b) => (b.rating?.average ?? 0) - (a.rating?.average ?? 0))
          : shows;
        return { ...toPage(orderedShows, page - 1), mediaType, itemKey: apiString };
      },
    }),
    getAppendedVideos: build.query<MovieDetail, { mediaType: MEDIA_TYPE; id: number }>({
      query: ({ id }) => `shows/${id}`,
      transformResponse: (show: TvMazeShow): MovieDetail => ({
        ...normalizeShow(show),
        name: show.name,
        genres: (show.genres ?? []).map((name): Genre => ({ id: genreId(name), name })),
        videos: { results: [] },
        spoken_languages: [{ iso_639_1: "", english_name: show.language ?? "", name: show.language ?? "" }],
        runtime: show.runtime ?? 0,
        homepage: show.officialSite ?? "",
        status: "",
        tagline: "",
        adult: false,
        belongs_to_collection: null,
        budget: 0,
        imdb_id: "",
        production_companies: [],
        production_countries: [],
        revenue: 0,
      }),
    }),
    getSimilarVideos: build.query<PaginatedMovieResult, { mediaType: MEDIA_TYPE; id: number }>({
      query: ({ id }) => `shows/${id}/recommendations`,
      transformResponse: (items: Array<TvMazeShow | { show: TvMazeShow }>) => {
        const shows = items.map((item) => ("show" in item ? item.show : item));
        return { ...toPage(shows, 0), total_pages: 1 };
      },
    }),
  }),
});

export const {
  useGetVideosByMediaTypeAndGenreIdQuery,
  useLazyGetVideosByMediaTypeAndGenreIdQuery,
  useGetVideosByMediaTypeAndCustomGenreQuery,
  useLazyGetVideosByMediaTypeAndCustomGenreQuery,
  useGetAppendedVideosQuery,
  useLazyGetAppendedVideosQuery,
  useGetSimilarVideosQuery,
  useLazyGetSimilarVideosQuery,
} = extendedApi;
