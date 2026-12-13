import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useTheme } from "@mui/material/styles";
import { SCORE_OUTCOME_ROWS, badgeColors } from "../rounds/scoreColor";
import type { ScoreDistribution } from "../players/api";

function totalOf(distribution: ScoreDistribution): number {
  return Object.values(distribution).reduce((sum, n) => sum + n, 0);
}

function throwsLabel(side: string, total: number): string {
  if (total === 0) return `${side}: no throws match`;
  return `${side}: ${total} throw${total === 1 ? "" : "s"}`;
}

// Two sides' score spread as paired bars per outcome (A above B). Bars are
// scaled by each side's share, not raw count, because the sides rarely have
// the same number of throws. Outcomes neither side has are left out.
export function ScoreDistributionComparison({
  a,
  b,
}: {
  a: ScoreDistribution;
  b: ScoreDistribution;
}) {
  const theme = useTheme();
  const mode = theme.palette.mode;
  const totals = { A: totalOf(a), B: totalOf(b) };
  const share = (count: number, total: number) =>
    total > 0 ? count / total : 0;

  const rows = SCORE_OUTCOME_ROWS.filter(
    ({ outcome }) => a[outcome] > 0 || b[outcome] > 0,
  );
  const maxShare = Math.max(
    ...rows.flatMap(({ outcome }) => [
      share(a[outcome], totals.A),
      share(b[outcome], totals.B),
    ]),
    0.01,
  );

  return (
    <Stack spacing={1} aria-label="Score spread comparison">
      {rows.map(({ outcome, label }) => {
        const barColor =
          outcome === "par"
            ? theme.palette.grey[500]
            : badgeColors[outcome][mode].background;
        return (
          <Stack key={outcome} direction="row" alignItems="center" spacing={1}>
            <Typography variant="body2" sx={{ width: 92, flexShrink: 0 }}>
              {label}
            </Typography>
            <Stack spacing={0.5} sx={{ flexGrow: 1, minWidth: 0 }}>
              {(
                [
                  ["A", a[outcome], totals.A],
                  ["B", b[outcome], totals.B],
                ] as const
              ).map(([side, count, total]) => {
                const value = share(count, total);
                return (
                  <Stack
                    key={side}
                    direction="row"
                    alignItems="center"
                    spacing={0.75}
                    aria-label={`${label}, ${side}: ${Math.round(value * 100)}% (${count})`}
                  >
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      aria-hidden="true"
                      sx={{ width: 10, flexShrink: 0 }}
                    >
                      {side}
                    </Typography>
                    <Box
                      aria-hidden="true"
                      sx={{
                        flexGrow: 1,
                        height: 10,
                        borderRadius: 1,
                        bgcolor: "action.hover",
                        overflow: "hidden",
                      }}
                    >
                      <Box
                        data-testid={`bar-${outcome}-${side}`}
                        sx={{
                          width: `${(value / maxShare) * 100}%`,
                          height: "100%",
                          borderRadius: 1,
                          bgcolor: count > 0 ? barColor : "transparent",
                        }}
                      />
                    </Box>
                    <Typography
                      variant="caption"
                      fontWeight={600}
                      aria-hidden="true"
                      sx={{ width: 64, textAlign: "right", flexShrink: 0 }}
                    >
                      {Math.round(value * 100)}% ({count})
                    </Typography>
                  </Stack>
                );
              })}
            </Stack>
          </Stack>
        );
      })}
      <Typography variant="caption" color="text.secondary">
        {throwsLabel("A", totals.A)} · {throwsLabel("B", totals.B)}
      </Typography>
    </Stack>
  );
}
