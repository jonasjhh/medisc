import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import CircularProgress from "@mui/material/CircularProgress";
import Collapse from "@mui/material/Collapse";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import Link from "@mui/material/Link";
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
import {
  mergeStatsFilters,
  statsFiltersToParams,
  type StatsFilters,
} from "../../shared/contracts/statsFilters";
import { useIdentity } from "../identity/useIdentity";
import {
  getHoleBreakdown,
  getPlayerStats,
  getScoreDistribution,
  listPlayers,
  type HoleStat,
  type Player,
  type ScoreDistribution,
} from "../players/api";
import { ScoreDistributionChart } from "../players/ScoreDistributionChart";
import type { Status } from "../shared/status";
import {
  getHeadToHead,
  getStatsLayouts,
  type HeadToHeadResponse,
  type StatsLayout,
} from "./api";
import { describeFilters } from "./filterLabels";
import { LayoutSelect } from "./LayoutSelect";
import { StatsFilterChips } from "./StatsFilterBar";
import { useSelectedLayout } from "./useSelectedLayout";
import { ScoreDistributionComparison } from "./ScoreDistributionComparison";
import { useStatsFilters, withQuery } from "./useStatsFilters";

type Mode = "player" | "self";

interface SideData {
  roundCount: number;
  holes: HoleStat[];
  distribution: ScoreDistribution;
}

interface Side {
  playerId: number;
  filters: StatsFilters;
}

type HoleDetail =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; a: ScoreDistribution; b: ScoreDistribution };

interface Comparison {
  a: SideData;
  b: SideData;
  headToHead: HeadToHeadResponse | null;
}

function signed(value: number): string {
  const rounded = value.toFixed(1);
  if (rounded === "0.0" || rounded === "-0.0") return "0.0";
  return value > 0 ? `+${rounded}` : rounded;
}

function birdieRate(distribution: ScoreDistribution): string {
  const total = Object.values(distribution).reduce((sum, n) => sum + n, 0);
  if (total === 0) return "—";
  const birdies =
    distribution.ace +
    distribution.albatross +
    distribution.eagle +
    distribution.birdie;
  return `${Math.round((birdies / total) * 100)}%`;
}

function PlayerSelect({
  id,
  label,
  players,
  value,
  onChange,
}: {
  id: string;
  label: string;
  players: Player[];
  value: number | "";
  onChange: (playerId: number) => void;
}) {
  return (
    <FormControl fullWidth size="small">
      <InputLabel id={id}>{label}</InputLabel>
      <Select
        labelId={id}
        label={label}
        value={players.some((p) => p.id === value) ? value : ""}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {players.map((player) => (
          <MenuItem key={player.id} value={player.id}>
            {player.name}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}

// /stats/compare: two sides, each a player plus (in "vs myself" mode) its
// own conditions, compared hole by hole on one layout. The shared filter bar
// applies to both sides; a side's own conditions win where they overlap.
export function HeadToHeadPage() {
  const { filters } = useStatsFilters();
  const { user } = useIdentity();

  const [layouts, setLayouts] = useState<StatsLayout[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [layoutId, setLayoutId] = useSelectedLayout(layouts);
  const [mode, setMode] = useState<Mode>("player");
  const [playerA, setPlayerA] = useState<number | "">("");
  const [playerB, setPlayerB] = useState<number | "">("");
  const [conditionsA, setConditionsA] = useState<StatsFilters>({
    tempMax: 0,
  });
  const [conditionsB, setConditionsB] = useState<StatsFilters>({
    tempMin: 0,
  });
  const [status, setStatus] = useState<Status>("loading");
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [error, setError] = useState<string | null>(null);

  const claimedPlayerId = user?.claimedPlayer?.id;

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

  // Default side A to your own player (else the first), side B to someone
  // else — only until a choice has been made.
  useEffect(() => {
    if (players.length === 0) return;
    const a =
      playerA !== ""
        ? playerA
        : (players.find((p) => p.id === claimedPlayerId)?.id ?? players[0].id);
    if (playerA === "") setPlayerA(a);
    if (playerB === "") {
      const other = players.find((p) => p.id !== a);
      if (other) setPlayerB(other.id);
    }
  }, [players, claimedPlayerId, playerA, playerB]);

  const sideBPlayer = mode === "self" ? playerA : playerB;
  const filtersA = useMemo(
    () => (mode === "self" ? mergeStatsFilters(filters, conditionsA) : filters),
    [mode, filters, conditionsA],
  );
  const filtersB = useMemo(
    () => (mode === "self" ? mergeStatsFilters(filters, conditionsB) : filters),
    [mode, filters, conditionsB],
  );
  const samePlayer = mode === "player" && playerA !== "" && playerA === playerB;

  useEffect(() => {
    if (
      layoutId === undefined ||
      playerA === "" ||
      sideBPlayer === "" ||
      samePlayer
    ) {
      setComparison(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const side = async (playerId: number, sideFilters: StatsFilters) => {
          const [stats, { distribution }] = await Promise.all([
            getPlayerStats(playerId, layoutId, sideFilters),
            getScoreDistribution(playerId, sideFilters, layoutId),
          ]);
          return { ...stats, distribution };
        };
        const [a, b, headToHead] = await Promise.all([
          side(playerA, filtersA),
          side(sideBPlayer, filtersB),
          mode === "player"
            ? getHeadToHead(playerA, sideBPlayer, layoutId, filters)
            : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setComparison({ a, b, headToHead });
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to compare");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    layoutId,
    playerA,
    sideBPlayer,
    samePlayer,
    mode,
    filters,
    filtersA,
    filtersB,
  ]);

  if (status === "loading") return <CircularProgress />;
  if (status === "error") return <Alert severity="error">{error}</Alert>;
  if (layouts.length === 0) {
    return (
      <Typography color="text.secondary">No completed rounds yet.</Typography>
    );
  }

  const nameOf = (id: number | "") =>
    players.find((p) => p.id === id)?.name ?? "—";
  const labelA =
    mode === "self" ? describeFilters(conditionsA) : nameOf(playerA);
  const labelB =
    mode === "self" ? describeFilters(conditionsB) : nameOf(playerB);

  return (
    <>
      <Stack spacing={1.5} sx={{ mb: 2 }}>
        <LayoutSelect
          layouts={layouts}
          value={layoutId}
          onChange={setLayoutId}
        />
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          value={mode}
          onChange={(_, next: Mode | null) => next && setMode(next)}
          aria-label="Compare against"
        >
          <ToggleButton value="player">vs another player</ToggleButton>
          <ToggleButton value="self">vs myself</ToggleButton>
        </ToggleButtonGroup>

        {mode === "player" ? (
          <Stack direction="row" spacing={1} alignItems="center">
            <PlayerSelect
              id="side-a-player"
              label="Player A"
              players={players}
              value={playerA}
              onChange={setPlayerA}
            />
            <Typography color="text.secondary">vs</Typography>
            <PlayerSelect
              id="side-b-player"
              label="Player B"
              players={players}
              value={playerB}
              onChange={setPlayerB}
            />
          </Stack>
        ) : (
          <>
            <PlayerSelect
              id="self-player"
              label="Player"
              players={players}
              value={playerA}
              onChange={setPlayerA}
            />
            {(
              [
                ["A", conditionsA, setConditionsA],
                ["B", conditionsB, setConditionsB],
              ] as const
            ).map(([side, conditions, setConditions]) => (
              <Paper key={side} variant="outlined" sx={{ px: 1.5, py: 1 }}>
                <Typography variant="subtitle2" component="h2">
                  Side {side}: {describeFilters(conditions)}
                </Typography>
                <StatsFilterChips
                  label={`Side ${side} conditions`}
                  showDate={false}
                  filters={conditions}
                  onChange={setConditions}
                />
              </Paper>
            ))}
          </>
        )}
      </Stack>

      {samePlayer && (
        <Alert severity="info">
          Pick two different players, or switch to “vs myself”.
        </Alert>
      )}

      {comparison && (
        <ComparisonView
          comparison={comparison}
          sideA={{ playerId: Number(playerA), filters: filtersA }}
          sideB={{ playerId: Number(sideBPlayer), filters: filtersB }}
          labelA={labelA}
          labelB={labelB}
          nameA={nameOf(playerA)}
          nameB={nameOf(playerB)}
        />
      )}

      {error && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {error}
        </Alert>
      )}
    </>
  );
}

function ComparisonView({
  comparison,
  sideA,
  sideB,
  labelA,
  labelB,
  nameA,
  nameB,
}: {
  comparison: Comparison;
  sideA: Side;
  sideB: Side;
  labelA: string;
  labelB: string;
  nameA: string;
  nameB: string;
}) {
  const { a, b, headToHead } = comparison;
  const [expandedHoleId, setExpandedHoleId] = useState<number | null>(null);
  // Per-hole score spreads, fetched when a hole is first opened. Keyed by
  // the sides too, so changing a player or filter never shows stale
  // numbers — the open hole just loads again.
  const [holeDetails, setHoleDetails] = useState<Map<string, HoleDetail>>(
    new Map(),
  );
  const requested = useRef(new Set<string>());
  const sidesKey = JSON.stringify([sideA, sideB]);
  const detailKey = (holeId: number) => `${sidesKey}|${holeId}`;

  useEffect(() => {
    if (expandedHoleId === null) return;
    const key = `${sidesKey}|${expandedHoleId}`;
    if (requested.current.has(key)) return;
    requested.current.add(key);
    const store = (detail: HoleDetail) =>
      setHoleDetails((current) => new Map(current).set(key, detail));
    store({ status: "loading" });
    const [aSide, bSide] = JSON.parse(sidesKey) as [Side, Side];
    Promise.all([
      getHoleBreakdown(aSide.playerId, expandedHoleId, [], aSide.filters),
      getHoleBreakdown(bSide.playerId, expandedHoleId, [], bSide.filters),
    ])
      .then(([resultA, resultB]) =>
        store({
          status: "ready",
          a: resultA.breakdown.playerDistribution,
          b: resultB.breakdown.playerDistribution,
        }),
      )
      .catch((err) => {
        requested.current.delete(key);
        store({
          status: "error",
          message: err instanceof Error ? err.message : "Failed to load hole",
        });
      });
  }, [expandedHoleId, sidesKey]);

  const historyLink = (side: Side, holeId: number) =>
    withQuery(
      `/stats/players/${side.playerId}/holes/${holeId}`,
      statsFiltersToParams(side.filters).toString(),
    );
  const holeNumbers = [
    ...new Set([...a.holes, ...b.holes].map((hole) => hole.number)),
  ].sort((x, y) => x - y);
  const rows = holeNumbers.map((number) => ({
    number,
    a: a.holes.find((hole) => hole.number === number),
    b: b.holes.find((hole) => hole.number === number),
  }));
  // Expected score vs par: the sum of per-hole averages vs par, over the
  // holes both sides have played so the two totals are comparable.
  const shared = rows.filter((row) => row.a && row.b);
  const expectedA = shared.reduce(
    (sum, row) => sum + row.a!.avgStrokes - row.a!.par,
    0,
  );
  const expectedB = shared.reduce(
    (sum, row) => sum + row.b!.avgStrokes - row.b!.par,
    0,
  );
  const cellSx = { px: 0.75, py: 0.5, fontSize: "0.8125rem" };

  return (
    <Stack spacing={2}>
      {headToHead && (
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Typography variant="subtitle1" component="h2" fontWeight={600}>
            Head-to-head record
          </Typography>
          {headToHead.rounds.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No fully recorded rounds played together match.
            </Typography>
          ) : (
            <>
              <Typography variant="h5" component="p" sx={{ my: 0.5 }}>
                {nameA} {headToHead.record.aWins} – {headToHead.record.bWins}{" "}
                {nameB}
                {headToHead.record.ties > 0 &&
                  ` (${headToHead.record.ties} tied)`}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                From {headToHead.rounds.length} fully recorded round
                {headToHead.rounds.length === 1 ? "" : "s"} played together.
              </Typography>
            </>
          )}
        </Paper>
      )}

      <TableContainer component={Paper} variant="outlined">
        <Table size="small" sx={{ "& td, & th": cellSx }}>
          <TableHead>
            <TableRow>
              <TableCell />
              <TableCell align="right">{labelA}</TableCell>
              <TableCell align="right">{labelB}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            <TableRow>
              <TableCell component="th" scope="row">
                Rounds
              </TableCell>
              <TableCell align="right">{a.roundCount}</TableCell>
              <TableCell align="right">{b.roundCount}</TableCell>
            </TableRow>
            <TableRow>
              <TableCell component="th" scope="row">
                Expected score vs par
                {shared.length > 0 &&
                  shared.length < holeNumbers.length &&
                  ` (${shared.length} holes)`}
              </TableCell>
              <TableCell align="right">
                {shared.length > 0 ? signed(expectedA) : "—"}
              </TableCell>
              <TableCell align="right">
                {shared.length > 0 ? signed(expectedB) : "—"}
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell component="th" scope="row">
                Birdie or better
              </TableCell>
              <TableCell align="right">{birdieRate(a.distribution)}</TableCell>
              <TableCell align="right">{birdieRate(b.distribution)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </TableContainer>

      {rows.length > 0 && (
        <TableContainer component={Paper} variant="outlined">
          <Table
            size="small"
            aria-label="Average per hole"
            sx={{ "& td, & th": cellSx }}
          >
            <TableHead>
              <TableRow>
                <TableCell>Hole</TableCell>
                <TableCell align="right">Par</TableCell>
                <TableCell align="right">A avg</TableCell>
                <TableCell align="right">B avg</TableCell>
                <TableCell align="right">A − B</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => {
                const diff =
                  row.a && row.b ? row.a.avgStrokes - row.b.avgStrokes : null;
                // The better (lower) average is bold, so it reads without
                // relying on colour.
                const aBetter = diff !== null && diff < -0.05;
                const bBetter = diff !== null && diff > 0.05;
                const holeId = (row.a ?? row.b)!.holeId;
                const par = (row.a ?? row.b)!.par;
                const expanded = expandedHoleId === holeId;
                const detail = holeDetails.get(detailKey(holeId));
                return (
                  <Fragment key={row.number}>
                    <TableRow
                      hover
                      onClick={() =>
                        setExpandedHoleId(expanded ? null : holeId)
                      }
                      sx={{
                        cursor: "pointer",
                        "& > td": {
                          borderBottom: expanded ? "none" : undefined,
                        },
                      }}
                    >
                      <TableCell>
                        <ButtonBase
                          aria-expanded={expanded}
                          aria-label={`Hole ${row.number}`}
                          sx={{ font: "inherit", color: "primary.main" }}
                        >
                          {row.number}
                        </ButtonBase>
                      </TableCell>
                      <TableCell align="right">
                        {(row.a ?? row.b)!.par}
                      </TableCell>
                      <TableCell
                        align="right"
                        sx={{ fontWeight: aBetter ? 700 : undefined }}
                      >
                        {row.a ? row.a.avgStrokes.toFixed(1) : "—"}
                      </TableCell>
                      <TableCell
                        align="right"
                        sx={{ fontWeight: bBetter ? 700 : undefined }}
                      >
                        {row.b ? row.b.avgStrokes.toFixed(1) : "—"}
                      </TableCell>
                      <TableCell align="right">
                        {diff === null ? "—" : signed(diff)}
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        sx={{ py: 0, border: expanded ? undefined : "none" }}
                      >
                        <Collapse in={expanded} unmountOnExit>
                          <Box sx={{ py: 1.5 }}>
                            <Typography
                              variant="body2"
                              color="text.secondary"
                              gutterBottom
                            >
                              Hole {row.number} · par {par}
                            </Typography>
                            {(!detail || detail.status === "loading") && (
                              <CircularProgress size={20} />
                            )}
                            {detail?.status === "error" && (
                              <Alert severity="error">{detail.message}</Alert>
                            )}
                            {detail?.status === "ready" && (
                              <ScoreDistributionComparison
                                a={detail.a}
                                b={detail.b}
                              />
                            )}
                            <Typography
                              variant="caption"
                              component="p"
                              sx={{ mt: 1 }}
                            >
                              Throw history:{" "}
                              <Link
                                component={RouterLink}
                                to={historyLink(sideA, holeId)}
                                onClick={(event) => event.stopPropagation()}
                              >
                                A: {labelA}
                              </Link>
                              {" · "}
                              <Link
                                component={RouterLink}
                                to={historyLink(sideB, holeId)}
                                onClick={(event) => event.stopPropagation()}
                              >
                                B: {labelB}
                              </Link>
                            </Typography>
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
      )}
      <Typography variant="caption" color="text.secondary">
        A = {labelA}, B = {labelB}. Lower is better; the better average on each
        hole is in bold. Tap a hole to compare score spreads.
      </Typography>

      {(
        [
          [labelA, a],
          [labelB, b],
        ] as const
      ).map(([label, side], index) => (
        <Paper key={index} variant="outlined" sx={{ p: 2 }}>
          <Typography
            variant="subtitle1"
            component="h2"
            fontWeight={600}
            gutterBottom
          >
            {index === 0 ? "A" : "B"}: {label}
          </Typography>
          <Box>
            <ScoreDistributionChart distribution={side.distribution} />
          </Box>
        </Paper>
      ))}
    </Stack>
  );
}
