import { useEffect, useState, useMemo } from "react";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import { getRandomNumber } from "src/utils/common";
import MaxLineTypography from "./MaxLineTypography";
import PlayButton from "./PlayButton";
import MoreInfoButton from "./MoreInfoButton";
import MaturityRate from "./MaturityRate";
import { useDetailModal } from "src/providers/DetailModalProvider";
import { MEDIA_TYPE } from "src/types/Common";
import { useGetVideosByMediaTypeAndCustomGenreQuery } from "src/store/slices/discover";
import { Movie } from "src/types/Movie";

interface TopTrailerProps {
  mediaType: MEDIA_TYPE;
}

export default function TopTrailer({ mediaType }: TopTrailerProps) {
  const { data } = useGetVideosByMediaTypeAndCustomGenreQuery({ mediaType, apiString: "popular", page: 1 });
  const [video, setVideo] = useState<Movie | null>(null);
  const { setDetailType } = useDetailModal();
  const maturityRate = useMemo(() => getRandomNumber(20), []);

  useEffect(() => {
    const shows = data?.results.filter((item) => !!item.backdrop_path) ?? [];
    if (shows.length) setVideo(shows[getRandomNumber(shows.length)]);
  }, [data]);

  return (
    <Box sx={{ position: "relative", zIndex: 1 }}>
      <Box sx={{ mb: 3, pb: "40%", top: 0, left: 0, right: 0, position: "relative" }}>
        <Box sx={{ width: "100%", height: "56.25vw", position: "absolute", overflow: "hidden" }}>
          {video && (
            <>
              <Box component="img" src={video.backdrop_path ?? video.poster_path ?? ""} alt={video.title}
                sx={{ width: "100%", height: "100%", objectFit: "cover", position: "absolute", inset: 0 }} />
              <Box sx={{ background: "linear-gradient(77deg,rgba(0,0,0,.6),transparent 85%)", position: "absolute", inset: 0 }} />
              <Box sx={{ backgroundImage: "linear-gradient(180deg,transparent 0%,rgba(20,20,20,.45) 45%,#141414 100%)", position: "absolute", bottom: 0, height: "35%", width: "100%" }} />
              <Stack sx={{ alignItems: "center", position: "absolute", right: 0, bottom: "35%", pr: 2 }}>
                <MaturityRate>{`${maturityRate}+`}</MaturityRate>
              </Stack>
              <Stack spacing={3} sx={{ bottom: "35%", position: "absolute", left: { xs: "4%", md: "60px" }, top: 0, width: "36%", zIndex: 10, justifyContent: "flex-end" }}>
                <MaxLineTypography variant="h2" maxLine={1} color="text.primary">{video.title}</MaxLineTypography>
                <MaxLineTypography variant="h5" maxLine={3} color="text.primary">{video.overview}</MaxLineTypography>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                  <PlayButton size="large" />
                  <MoreInfoButton size="large" onClick={() => setDetailType({ mediaType, id: video.id })} />
                </Stack>
              </Stack>
            </>
          )}
        </Box>
      </Box>
    </Box>
  );
}
