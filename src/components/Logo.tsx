import Box, { BoxProps } from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { Link as RouterLink } from "react-router-dom";
import { MAIN_PATH } from "src/constant";

export default function Logo({ sx }: BoxProps) {
  return (
    <RouterLink to={`/${MAIN_PATH.browse}`}>
      <Typography component="span" aria-label="ShowShelf home" sx={{ color: "#f0445e", fontSize: 22, fontWeight: 900, letterSpacing: "-1.2px", whiteSpace: "nowrap", ...sx }}>
        SHOWSHELF
      </Typography>
    </RouterLink>
  );
}
