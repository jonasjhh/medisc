import { Hono } from "hono";
import type { AppEnv } from "../types";
import { parseIntParam } from "../params";
import {
  SCORE_BUCKET_CASE,
  emptyDistribution,
  parsePlayerIdsParam,
} from "../scoreBuckets";
import { parseStatsFilters, statsFilterSql } from "../statsFilters";
import type { ScoreDistribution } from "../../shared/contracts/players";
import {
  headToHeadResponseSchema,
  layoutHoleStatsResponseSchema,
  statsLayoutsResponseSchema,
} from "../../shared/contracts/stats";

export const statsRoute = new Hono<AppEnv>();

// Every layout with at least one completed, counting round — most
// recently played first, so the first entry is a sensible default.
statsRoute.get("/layouts", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT courses.id AS course_id, courses.name AS course_name,
            layouts.id AS layout_id, layouts.name AS layout_name,
            COUNT(rounds.id) AS round_count
     FROM rounds
     JOIN courses ON courses.id = rounds.course_id
     JOIN layouts ON layouts.id = rounds.layout_id
     WHERE rounds.completed_at IS NOT NULL
       AND rounds.counting = 1
     GROUP BY layouts.id
     ORDER BY MAX(rounds.created_at) DESC, MAX(rounds.id) DESC`,
  ).all<{
    course_id: number;
    course_name: string;
    layout_id: number;
    layout_name: string;
    round_count: number;
  }>();

  return c.json(
    statsLayoutsResponseSchema.parse({
      layouts: results.map((row) => ({
        courseId: row.course_id,
        courseName: row.course_name,
        layoutId: row.layout_id,
        layoutName: row.layout_name,
        roundCount: row.round_count,
      })),
    }),
  );
});

statsRoute.get("/layouts/:layoutId/holes", async (c) => {
  const layoutId = parseIntParam(c.req.param("layoutId"));
  if (layoutId === null) {
    return c.json({ error: "Invalid layout id" }, 400);
  }

  const parsedFilters = parseStatsFilters(c);
  if (!parsedFilters.ok) return parsedFilters.response;
  const filter = statsFilterSql(parsedFilters.filters);

  const playerIds = parsePlayerIdsParam(c.req.query("playerIds"));
  const playerSql =
    playerIds === null || playerIds.length === 0
      ? ""
      : `AND hole_scores.player_id IN (${playerIds.map(() => "?").join(", ")})`;
  const playerBinds = playerSql === "" ? [] : playerIds!;

  const layout = await c.env.DB.prepare("SELECT id FROM layouts WHERE id = ?")
    .bind(layoutId)
    .first();
  if (!layout) {
    return c.json({ error: "Layout not found" }, 404);
  }

  // Same rule as the hole breakdown: only explicitly-entered scores on
  // finished, counting rounds.
  const scoresWhere = `rounds.layout_id = ?
         AND hole_scores.recorded = 1
         AND rounds.completed_at IS NOT NULL
         AND rounds.counting = 1
         ${playerSql}
         ${filter.sql}`;
  const scoresBinds = [layoutId, ...playerBinds, ...filter.binds];

  const [
    { results: holeRows },
    { results: aggregateRows },
    { results: bucketRows },
    roundCountRow,
  ] = await Promise.all([
    c.env.DB.prepare(
      "SELECT id, number, par, distance_meters FROM holes WHERE layout_id = ? ORDER BY number",
    )
      .bind(layoutId)
      .all<{
        id: number;
        number: number;
        par: number;
        distance_meters: number | null;
      }>(),
    c.env.DB.prepare(
      `SELECT hole_scores.hole_id, COUNT(*) AS throws,
                AVG(hole_scores.strokes) AS avg_strokes
         FROM hole_scores
         JOIN rounds ON rounds.id = hole_scores.round_id
         WHERE ${scoresWhere}
         GROUP BY hole_scores.hole_id`,
    )
      .bind(...scoresBinds)
      .all<{ hole_id: number; throws: number; avg_strokes: number }>(),
    c.env.DB.prepare(
      `SELECT hole_scores.hole_id, ${SCORE_BUCKET_CASE} AS bucket,
                COUNT(*) AS count
         FROM hole_scores
         JOIN rounds ON rounds.id = hole_scores.round_id
         JOIN holes ON holes.id = hole_scores.hole_id
         WHERE ${scoresWhere}
         GROUP BY hole_scores.hole_id, bucket`,
    )
      .bind(...scoresBinds)
      .all<{
        hole_id: number;
        bucket: keyof ScoreDistribution;
        count: number;
      }>(),
    c.env.DB.prepare(
      `SELECT COUNT(DISTINCT rounds.id) AS round_count
         FROM hole_scores
         JOIN rounds ON rounds.id = hole_scores.round_id
         WHERE ${scoresWhere}`,
    )
      .bind(...scoresBinds)
      .first<{ round_count: number }>(),
  ]);

  const aggregates = new Map(aggregateRows.map((row) => [row.hole_id, row]));
  const distributions = new Map<number, ScoreDistribution>();
  for (const row of bucketRows) {
    const distribution = distributions.get(row.hole_id) ?? emptyDistribution();
    distribution[row.bucket] = row.count;
    distributions.set(row.hole_id, distribution);
  }

  const holes = holeRows.map((hole) => {
    const aggregate = aggregates.get(hole.id);
    const distribution = distributions.get(hole.id) ?? emptyDistribution();
    const throws = aggregate?.throws ?? 0;
    const rate = (count: number) => (throws > 0 ? count / throws : null);
    return {
      holeId: hole.id,
      number: hole.number,
      par: hole.par,
      distanceMeters: hole.distance_meters,
      throws,
      avgStrokes: aggregate?.avg_strokes ?? null,
      avgVsPar: aggregate ? aggregate.avg_strokes - hole.par : null,
      birdieOrBetterRate: rate(
        distribution.ace +
          distribution.albatross +
          distribution.eagle +
          distribution.birdie,
      ),
      bogeyOrWorseRate: rate(
        distribution.bogey + distribution.doubleBogey + distribution.worse,
      ),
      difficultyRank: null as number | null,
      distribution,
    };
  });

  // Ties share a rank (1, 2, 2, 4), so equally hard holes aren't ordered
  // arbitrarily.
  const ranked = holes
    .filter((hole) => hole.avgVsPar !== null)
    .sort((a, b) => b.avgVsPar! - a.avgVsPar!);
  ranked.forEach((hole, index) => {
    const previous = ranked[index - 1];
    hole.difficultyRank =
      previous && previous.avgVsPar === hole.avgVsPar
        ? previous.difficultyRank
        : index + 1;
  });

  return c.json(
    layoutHoleStatsResponseSchema.parse({
      roundCount: roundCountRow!.round_count,
      holes,
    }),
  );
});

statsRoute.get("/head-to-head", async (c) => {
  const playerA = parseIntParam(c.req.query("playerA"));
  const playerB = parseIntParam(c.req.query("playerB"));
  const layoutId = parseIntParam(c.req.query("layoutId"));
  if (playerA === null || playerB === null || layoutId === null) {
    return c.json({ error: "playerA, playerB and layoutId are required" }, 400);
  }
  if (playerA === playerB) {
    return c.json({ error: "Pick two different players" }, 400);
  }

  const parsedFilters = parseStatsFilters(c);
  if (!parsedFilters.ok) return parsedFilters.response;
  const filter = statsFilterSql(parsedFilters.filters);

  const parRow = await c.env.DB.prepare(
    "SELECT COUNT(*) AS hole_count, SUM(par) AS total_par FROM holes WHERE layout_id = ?",
  )
    .bind(layoutId)
    .first<{ hole_count: number; total_par: number | null }>();
  if (!parRow || parRow.hole_count === 0) {
    return c.json({ error: "Layout not found" }, 404);
  }

  // Each player's total per round, kept only when they recorded every
  // hole (same rule as personal bests) — a half-scored round isn't a fair
  // result to count as a win or loss.
  const { results } = await c.env.DB.prepare(
    `SELECT rounds.id AS round_id, rounds.created_at,
            hole_scores.player_id, SUM(hole_scores.strokes) AS total
     FROM hole_scores
     JOIN rounds ON rounds.id = hole_scores.round_id
     WHERE rounds.layout_id = ?
       AND hole_scores.player_id IN (?, ?)
       AND hole_scores.recorded = 1
       AND rounds.completed_at IS NOT NULL
       AND rounds.counting = 1
       ${filter.sql}
     GROUP BY rounds.id, hole_scores.player_id
     HAVING COUNT(*) = ?
     ORDER BY rounds.created_at DESC, rounds.id DESC`,
  )
    .bind(layoutId, playerA, playerB, ...filter.binds, parRow.hole_count)
    .all<{
      round_id: number;
      created_at: string;
      player_id: number;
      total: number;
    }>();

  const byRound = new Map<number, { date: string; a?: number; b?: number }>();
  for (const row of results) {
    const entry = byRound.get(row.round_id) ?? { date: row.created_at };
    if (row.player_id === playerA) entry.a = row.total;
    else entry.b = row.total;
    byRound.set(row.round_id, entry);
  }

  const rounds = [...byRound.entries()]
    .filter(([, entry]) => entry.a !== undefined && entry.b !== undefined)
    .map(([roundId, entry]) => ({
      roundId,
      date: entry.date,
      aStrokes: entry.a!,
      bStrokes: entry.b!,
    }));

  const record = { aWins: 0, bWins: 0, ties: 0 };
  for (const round of rounds) {
    if (round.aStrokes < round.bStrokes) record.aWins++;
    else if (round.bStrokes < round.aStrokes) record.bWins++;
    else record.ties++;
  }

  return c.json(
    headToHeadResponseSchema.parse({
      totalPar: parRow.total_par ?? 0,
      record,
      rounds,
    }),
  );
});
