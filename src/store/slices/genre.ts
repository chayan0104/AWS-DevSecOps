import { Genre } from "src/types/Genre";
import { tvmazeApi } from "./apiSlice";

const toGenreId = (name: string) => Array.from(name.toLowerCase()).reduce((id, char) => (id * 31 + char.charCodeAt(0)) >>> 0, 7);

const names = ["Action", "Comedy", "Crime", "Drama", "Fantasy", "Science-Fiction", "Thriller"];
const genres = names.map((name) => ({ id: toGenreId(name), name }));

const extendedApi = tvmazeApi.injectEndpoints({
  endpoints: (build) => ({
    getGenres: build.query<Genre[], string>({
      queryFn: () => ({ data: genres }),
    }),
  }),
});

export const { useGetGenresQuery, endpoints: genreSliceEndpoints } = extendedApi;
