import type { ScoreDistribution } from "../shared/contracts/players";

// Mirrors src/rounds/scoreColor.ts's scoreOutcome().
export const SCORE_BUCKET_CASE = `CASE
           WHEN hole_scores.strokes = 1 THEN 'ace'
           WHEN hole_scores.strokes <= holes.par - 3 THEN 'albatross'
           WHEN hole_scores.strokes = holes.par - 2 THEN 'eagle'
           WHEN hole_scores.strokes = holes.par - 1 THEN 'birdie'
           WHEN hole_scores.strokes = holes.par THEN 'par'
           WHEN hole_scores.strokes = holes.par + 1 THEN 'bogey'
           WHEN hole_scores.strokes = holes.par + 2 THEN 'doubleBogey'
           ELSE 'worse'
         END`;

export function emptyDistribution(): ScoreDistribution {
  return {
    ace: 0,
    albatross: 0,
    eagle: 0,
    birdie: 0,
    par: 0,
    bogey: 0,
    doubleBogey: 0,
    worse: 0,
  };
}

// Undefined means "no filter given" (the field is everyone). An explicit,
// possibly-empty list means the caller has chosen exactly who's in the
// field, including choosing nobody.
export function parsePlayerIdsParam(raw: string | undefined): number[] | null {
  if (raw === undefined) {
    return null;
  }
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);
}
