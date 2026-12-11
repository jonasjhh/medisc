import { useEffect, useState } from "react";
import { Link as RouterLink, useNavigate, useParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import CircularProgress from "@mui/material/CircularProgress";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import Link from "@mui/material/Link";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import {
  getPersonalBests,
  getPlayerLayouts,
  getPlayerStats,
  getScoreDistribution,
  listPlayers,
} from "./api";
import type {
  HoleStat,
  PersonalBest,
  Player,
  PlayedLayout,
  ScoreDistribution,
} from "./api";
import { ClaimedStatusChip } from "./ClaimedStatusChip";
import { ScoreDistributionChart } from "./ScoreDistributionChart";
import { useIdentity } from "../identity/useIdentity";
import { relativeToPar } from "../rounds/scoreColor";
import { formatDateTime } from "../shared/formatDateTime";
import type { Status } from "../shared/status";
import { useStatsFilters, withQuery } from "../stats/useStatsFilters";

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function PlayerStatsPage() {
  const { playerId } = useParams();
  const id = Number(playerId);
  const navigate = useNavigate();
  const { user } = useIdentity();
  const { filters, filterQuery } = useStatsFilters();

  const [players, setPlayers] = useState<Player[]>([]);
  const [layouts, setLayouts] = useState<PlayedLayout[]>([]);
  const [layoutId, setLayoutId] = useState<number | "">("");
  const [holes, setHoles] = useState<HoleStat[]>([]);
  const [roundCount, setRoundCount] = useState(0);
  const [distribution, setDistribution] = useState<ScoreDistribution | null>(
    null,
  );
  const [personalBests, setPersonalBests] = useState<PersonalBest[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState<string | null>(null);

  const player = players.find((candidate) => candidate.id === id) ?? null;

  useEffect(() => {
    setStatus("loading");
    void (async () => {
      try {
        const [{ players }, { layouts }] = await Promise.all([
          listPlayers(),
          getPlayerLayouts(id),
        ]);
        setPlayers(players);
        setLayouts(layouts);
        setLayoutId(layouts.length > 0 ? layouts[0].layoutId : "");
        setStatus("ready");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load player");
        setStatus("error");
      }
    })();
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [{ distribution }, { personalBests }] = await Promise.all([
          getScoreDistribution(id, filters),
          getPersonalBests(id, filters),
        ]);
        if (cancelled) return;
        setDistribution(distribution);
        setPersonalBests(personalBests);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load stats");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, filters]);

  useEffect(() => {
    if (layoutId === "") {
      setHoles([]);
      setRoundCount(0);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const stats = await getPlayerStats(id, layoutId, filters);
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
  }, [id, layoutId, filters]);

  const throwCount = distribution
    ? Object.values(distribution).reduce((sum, count) => sum + count, 0)
    : 0;

  if (status === "loading") return <CircularProgress />;
  if (status === "error") return <Alert severity="error">{error}</Alert>;

  return (
    <>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
        <FormControl size="small" sx={{ flexGrow: 1 }}>
          <InputLabel id="player-select-label">Player</InputLabel>
          <Select
            labelId="player-select-label"
            label="Player"
            value={player ? id : ""}
            onChange={(event) =>
              navigate(
                withQuery(`/stats/players/${event.target.value}`, filterQuery),
              )
            }
          >
            {players.map((candidate) => (
              <MenuItem key={candidate.id} value={candidate.id}>
                {candidate.name}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        {player && (
          <ClaimedStatusChip
            claimedByUserId={player.claimedByUserId}
            currentUserId={user?.id}
          />
        )}
      </Stack>

      {personalBests.length > 0 && (
        <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
          <Typography
            variant="subtitle1"
            component="h2"
            fontWeight={600}
            gutterBottom
          >
            Personal bests
          </Typography>
          <Stack spacing={1}>
            {personalBests.map((best) => (
              <Stack
                key={best.layoutId}
                direction="row"
                justifyContent="space-between"
                alignItems="baseline"
              >
                <Stack>
                  <Typography variant="body2">
                    {best.courseName} — {best.layoutName}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {formatDateTime(best.achievedAt)}
                  </Typography>
                </Stack>
                <Link
                  component={RouterLink}
                  to={`/rounds/${best.roundId}`}
                  underline="hover"
                >
                  {best.totalStrokes} (
                  {relativeToPar(best.totalStrokes, best.totalPar)})
                </Link>
              </Stack>
            ))}
          </Stack>
        </Paper>
      )}

      {throwCount > 0 && distribution && (
        <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="baseline"
          >
            <Typography
              variant="subtitle1"
              component="h2"
              fontWeight={600}
              gutterBottom
            >
              Throw distribution
            </Typography>
            <Typography variant="caption" color="text.secondary">
              All courses
            </Typography>
          </Stack>
          <ScoreDistributionChart distribution={distribution} />
        </Paper>
      )}

      {layouts.length === 0 ? (
        <Typography color="text.secondary">No completed rounds yet.</Typography>
      ) : (
        <>
          <FormControl fullWidth size="small" sx={{ mb: 1 }}>
            <InputLabel id="layout-filter-label">
              Course &amp; layout
            </InputLabel>
            <Select
              labelId="layout-filter-label"
              label="Course & layout"
              value={layoutId}
              onChange={(event) => setLayoutId(event.target.value as number)}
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

          <Typography
            variant="caption"
            color="text.secondary"
            component="p"
            sx={{ mb: 1 }}
          >
            {roundCount === 0
              ? "No rounds on this layout match the filters."
              : `Based on ${plural(roundCount, "round")} on this layout.`}
          </Typography>

          {holes.length > 0 && (
            <TableContainer component={Paper} variant="outlined">
              <Table
                size="small"
                sx={{
                  "& td, & th": { px: 0.75, py: 0.5, fontSize: "0.8125rem" },
                }}
              >
                <TableHead>
                  <TableRow>
                    <TableCell>Hole</TableCell>
                    <TableCell align="right">Par</TableCell>
                    <TableCell align="right">Played</TableCell>
                    <TableCell align="right">Avg</TableCell>
                    <TableCell align="right">Best</TableCell>
                    <TableCell align="right">Worst</TableCell>
                    <TableCell align="right">Avg pen.</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {holes.map((hole) => (
                    <TableRow key={hole.holeId} hover>
                      <TableCell>
                        <Link
                          component={RouterLink}
                          to={withQuery(
                            `/stats/players/${id}/holes/${hole.holeId}`,
                            filterQuery,
                          )}
                          underline="hover"
                        >
                          {hole.number}
                        </Link>
                      </TableCell>
                      <TableCell align="right">{hole.par}</TableCell>
                      <TableCell align="right">{hole.timesPlayed}</TableCell>
                      <TableCell align="right">
                        {hole.avgStrokes.toFixed(1)}
                      </TableCell>
                      <TableCell align="right">{hole.bestStrokes}</TableCell>
                      <TableCell align="right">{hole.worstStrokes}</TableCell>
                      <TableCell align="right">
                        {hole.avgPenalties.toFixed(1)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </>
      )}

      {error && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {error}
        </Alert>
      )}
    </>
  );
}
