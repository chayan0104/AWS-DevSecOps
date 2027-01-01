import { Genre } from "src/types/Genre";
import { tvmazeApi } from "./apiSlice";

const toGenreId = (name: string) => Array.from(name.toLowerCase()).reduce((id, char) => (id * 31 + char.charCodeAt(0)) >>> 0, 7);

const extendedApi = tvmazeApi.injectEndpoints({
  endpoints: (build) => ({
    getGenres: build.query<Genre[], string>({
      query: () => "shows?page=0",
      transformResponse: (shows: Array<{ genres?: string[] }>) => {
        const names = new Set(shows.flatMap((show) => show.genres ?? []));
        return Array.from(names).sort().map((name) => ({ id: toGenreId(name), name }));
      },
    }),
  }),
});

export const { useGetGenresQuery, endpoints: genreSliceEndpoints } = extendedApi;
