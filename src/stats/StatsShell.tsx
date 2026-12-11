import { Link as RouterLink, Outlet, useLocation } from "react-router-dom";
import Container from "@mui/material/Container";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import { hasWeatherFilter } from "../../shared/contracts/statsFilters";
import { StatsFilterBar } from "./StatsFilterBar";
import { useStatsFilters, withQuery } from "./useStatsFilters";

const TABS = [
  { value: "holes", label: "Holes", path: "/stats/holes" },
  { value: "players", label: "Player", path: "/stats/players" },
];

export function StatsShell() {
  const { pathname } = useLocation();
  const { filters, filterQuery } = useStatsFilters();
  const current =
    TABS.find((tab) => pathname.startsWith(tab.path))?.value ?? false;

  return (
    <Container maxWidth="sm" sx={{ py: 3 }}>
      <Typography variant="h4" component="h1" gutterBottom>
        Stats
      </Typography>
      <Tabs value={current} variant="fullWidth" sx={{ mb: 1 }}>
        {TABS.map((tab) => (
          <Tab
            key={tab.value}
            value={tab.value}
            label={tab.label}
            component={RouterLink}
            to={withQuery(tab.path, filterQuery)}
          />
        ))}
      </Tabs>
      <StatsFilterBar />
      {hasWeatherFilter(filters) && (
        <Typography
          variant="caption"
          color="text.secondary"
          component="p"
          sx={{ mb: 1 }}
        >
          Rounds without recorded weather are left out.
        </Typography>
      )}
      <Outlet />
    </Container>
  );
}
