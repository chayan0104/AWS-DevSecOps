import Stack from "@mui/material/Stack";
import Box from "@mui/material/Box";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Typography from "@mui/material/Typography";
import { COMMON_TITLES } from "src/constant";
import HeroSection from "src/components/HeroSection";
import { genreSliceEndpoints, useGetGenresQuery } from "src/store/slices/genre";
import { MEDIA_TYPE } from "src/types/Common";
import { CustomGenre, Genre } from "src/types/Genre";
import SliderRowForGenre from "src/components/VideoSlider";
import store from "src/store";

export async function loader() {
  await store.dispatch(
    genreSliceEndpoints.getGenres.initiate(MEDIA_TYPE.Tv)
  );
  return null;
}
export function Component() {
  const { data: genres = [], isLoading, isError, refetch } = useGetGenresQuery(MEDIA_TYPE.Tv);

  if (isLoading) {
    return (
      <Box sx={{ minHeight: "70vh", display: "grid", placeContent: "center", gap: 2, color: "text.primary", textAlign: "center" }}>
        <CircularProgress sx={{ mx: "auto" }} />
        <Typography>Loading shows…</Typography>
      </Box>
    );
  }

  if (isError) {
    return (
      <Box sx={{ minHeight: "70vh", px: { xs: 2, md: 8 }, pt: 16 }}>
        <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => refetch()}>Retry</Button>}>
          We couldn’t load the show catalog. Check your internet connection and try again.
        </Alert>
        <Typography variant="body2" sx={{ color: "text.secondary", mt: 2 }}>
          Show information is provided by <a href="https://www.tvmaze.com/api" target="_blank" rel="noreferrer">TVMaze</a>.
        </Typography>
      </Box>
    );
  }

  return (
    <Stack spacing={2}>
      <HeroSection mediaType={MEDIA_TYPE.Tv} />
      {[...COMMON_TITLES, ...genres].map((genre: Genre | CustomGenre) => (
        <SliderRowForGenre
          key={genre.id || genre.name}
          genre={genre}
          mediaType={MEDIA_TYPE.Tv}
        />
      ))}
    </Stack>
  );
}

Component.displayName = "HomePage";
