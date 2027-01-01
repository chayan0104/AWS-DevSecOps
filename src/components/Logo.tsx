import { BoxProps } from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { Link as RouterLink } from "react-router-dom";
import { MAIN_PATH } from "src/constant";

export default function Logo({ sx }: BoxProps) {
  return (
    <RouterLink to={`/${MAIN_PATH.browse}`} style={{ textDecoration: "none" }}>
      <Typography component="span" aria-label="BingeBox home" sx={{ color: "#f0445e", fontSize: 22, fontWeight: 900, letterSpacing: "-1.2px", whiteSpace: "nowrap", ...sx }}>
        BINGEBOX
      </Typography>
    </RouterLink>
  );
}
