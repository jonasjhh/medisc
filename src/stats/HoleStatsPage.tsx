import { Fragment, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Checkbox from "@mui/material/Checkbox";
import CircularProgress from "@mui/material/CircularProgress";
import Collapse from "@mui/material/Collapse";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Select from "@mui/material/Select";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { listPlayers, type Player } from "../players/api";
import { ScoreDistributionChart } from "../players/ScoreDistributionChart";
import type { Status } from "../shared/status";
import {
  getLayoutHoleStats,
  getStatsLayouts,
  type LayoutHoleStat,
  type StatsLayout,
} from "./api";
import { useStatsFilters } from "./useStatsFilters";

type Order = "number" | "hardest";

function formatVsPar(value: number | null): string {
  if (value === null) return "—";
  const rounded = value.toFixed(1);
  if (rounded === "0.0" || rounded === "-0.0") return "E";
  return value > 0 ? `+${rounded}` : rounded;
}

function formatRate(value: number | null): string {
  return value === null ? "—" : `${Math.round(value * 100)}%`;
}

function sortHoles(holes: LayoutHoleStat[], order: Order): LayoutHoleStat[] {
  if (order === "number") return holes;
  return [...holes].sort(
    (a, b) =>
      (a.difficultyRank ?? Infinity) - (b.difficultyRank ?? Infinity) ||
      a.number - b.number,
  );
}

// /stats/holes: every player's numbers per hole on one layout, so you can
// see which holes are hardest — optionally narrowed to some players.
export function HoleStatsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { filters } = useStatsFilters();

  const [layouts, setLayouts] = useState<StatsLayout[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [playerIds, setPlayerIds] = useState<number[]>([]);
  const [order, setOrder] = useState<Order>("number");
  const [expandedHoleId, setExpandedHoleId] = useState<number | null>(null);
  const [holes, setHoles] = useState<LayoutHoleStat[]>([]);
  const [roundCount, setRoundCount] = useState(0);
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState<string | null>(null);

  const layoutParam = Number(searchParams.get("layout"));
  const layoutId = layouts.some((layout) => layout.layoutId === layoutParam)
    ? layoutParam
    : layouts[0]?.layoutId;

  const setLayoutId = (next: number) => {
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current);
        params.set("layout", String(next));
        return params;
      },
      { replace: true },
    );
    setExpandedHoleId(null);
  };

  useEffect(() => {
    void (async () => {
      try {
        const [{ layouts }, { players }] = await Promise.all([
          getStatsLayouts(),
          listPlayers(),
        ]);
        setLayouts(layouts);
        setPlayers(players);
        setStatus("ready");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load stats");
        setStatus("error");
      }
    })();
  }, []);

  useEffect(() => {
    if (layoutId === undefined) return;
    let cancelled = false;
    void (async () => {
      try {
        const stats = await getLayoutHoleStats(layoutId, filters, playerIds);
        if (cancelled) return;
        setHoles(stats.holes);
        setRoundCount(stats.roundCount);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load stats");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [layoutId, filters, playerIds]);

  if (status === "loading") return <CircularProgress />;
  if (status === "error") return <Alert severity="error">{error}</Alert>;
  if (layouts.length === 0) {
    return (
      <Typography color="text.secondary">No completed rounds yet.</Typography>
    );
  }

  return (
    <>
      <Stack spacing={1.5} sx={{ mb: 1 }}>
        <FormControl fullWidth size="small">
          <InputLabel id="holes-layout-label">Course &amp; layout</InputLabel>
          <Select
            labelId="holes-layout-label"
            label="Course & layout"
            value={layoutId ?? ""}
            onChange={(event) => setLayoutId(Number(event.target.value))}
            sx={{
              "& .MuiSelect-select": {
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              },
            }}
          >
            {layouts.map((layout) => (
              <MenuItem key={layout.layoutId} value={layout.layoutId}>
                {layout.courseName} — {layout.layoutName}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        <Stack direction="row" spacing={1} alignItems="center">
          <FormControl size="small" sx={{ flexGrow: 1, minWidth: 0 }}>
            <InputLabel id="holes-players-label" shrink>
              Players
            </InputLabel>
            <Select
              labelId="holes-players-label"
              label="Players"
              multiple
              displayEmpty
              notched
              value={playerIds}
              onChange={(event) => setPlayerIds(event.target.value as number[])}
              renderValue={(selected) =>
                selected.length === 0
                  ? "Everyone"
                  : players
                      .filter((player) => selected.includes(player.id))
                      .map((player) => player.name)
                      .join(", ")
              }
            >
              {players.map((player) => (
                <MenuItem key={player.id} value={player.id}>
                  <Checkbox
                    checked={playerIds.includes(player.id)}
                    size="small"
                    sx={{ p: 0, mr: 1 }}
                  />
                  <ListItemText primary={player.name} />
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={order}
            onChange={(_, next: Order | null) => next && setOrder(next)}
            aria-label="Order holes"
          >
            <ToggleButton value="number">Hole</ToggleButton>
            <ToggleButton value="hardest">Hardest</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
      </Stack>

      <Typography
        variant="caption"
        color="text.secondary"
        component="p"
        sx={{ mb: 1 }}
      >
        {roundCount === 0
          ? "No rounds on this layout match the filters."
          : `Based on ${roundCount} round${roundCount === 1 ? "" : "s"}. Tap a hole for its score spread.`}
      </Typography>

      <TableContainer component={Paper} variant="outlined">
        <Table
          size="small"
          sx={{ "& td, & th": { px: 0.75, py: 0.5, fontSize: "0.8125rem" } }}
        >
          <TableHead>
            <TableRow>
              <TableCell>Hole</TableCell>
              <TableCell align="right">Par</TableCell>
              <TableCell align="right">Avg</TableCell>
              <TableCell align="right">+/−</TableCell>
              <TableCell align="right">Birdie+</TableCell>
              <TableCell align="right">Bogey+</TableCell>
              <TableCell align="right">Rank</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sortHoles(holes, order).map((hole) => {
              const expanded = expandedHoleId === hole.holeId;
              return (
                <Fragment key={hole.holeId}>
                  <TableRow
                    hover
                    onClick={() =>
                      setExpandedHoleId(expanded ? null : hole.holeId)
                    }
                    sx={{
                      cursor: "pointer",
                      "& > td": { borderBottom: expanded ? "none" : undefined },
                    }}
                  >
                    <TableCell>
                      <ButtonBase
                        aria-expanded={expanded}
                        aria-label={`Hole ${hole.number}`}
                        sx={{ font: "inherit", color: "primary.main" }}
                      >
                        {hole.number}
                      </ButtonBase>
                    </TableCell>
                    <TableCell align="right">{hole.par}</TableCell>
                    <TableCell align="right">
                      {hole.avgStrokes === null
                        ? "—"
                        : hole.avgStrokes.toFixed(1)}
                    </TableCell>
                    <TableCell align="right">
                      {formatVsPar(hole.avgVsPar)}
                    </TableCell>
                    <TableCell align="right">
                      {formatRate(hole.birdieOrBetterRate)}
                    </TableCell>
                    <TableCell align="right">
                      {formatRate(hole.bogeyOrWorseRate)}
                    </TableCell>
                    <TableCell align="right">
                      {hole.difficultyRank ?? "—"}
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      sx={{ py: 0, border: expanded ? undefined : "none" }}
                    >
                      <Collapse in={expanded} unmountOnExit>
                        <Box sx={{ py: 1.5 }}>
                          <Typography
                            variant="body2"
                            color="text.secondary"
                            gutterBottom
                          >
                            Hole {hole.number} · par {hole.par}
                            {hole.distanceMeters
                              ? ` · ${hole.distanceMeters} m`
                              : ""}
                          </Typography>
                          {hole.throws > 0 ? (
                            <ScoreDistributionChart
                              distribution={hole.distribution}
                            />
                          ) : (
                            <Typography variant="body2" color="text.secondary">
                              No throws match.
                            </Typography>
                          )}
                        </Box>
                      </Collapse>
                    </TableCell>
                  </TableRow>
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>

      {error && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {error}
        </Alert>
      )}
    </>
  );
}
