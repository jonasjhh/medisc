import { z } from "zod";
import { scoreDistributionSchema } from "./players";

export const statsLayoutSchema = z.object({
  courseId: z.number(),
  courseName: z.string(),
  layoutId: z.number(),
  layoutName: z.string(),
  roundCount: z.number(),
});
export type StatsLayout = z.infer<typeof statsLayoutSchema>;

export const statsLayoutsResponseSchema = z.object({
  layouts: z.array(statsLayoutSchema),
});
export type StatsLayoutsResponse = z.infer<typeof statsLayoutsResponseSchema>;

// Rates are fractions (0–1). Every stat is null for a hole with no
// matching throws, and difficultyRank (1 = hardest, by average vs par)
// only ranks holes that have throws.
export const layoutHoleStatSchema = z.object({
  holeId: z.number(),
  number: z.number(),
  par: z.number(),
  distanceMeters: z.number().nullable(),
  throws: z.number(),
  avgStrokes: z.number().nullable(),
  avgVsPar: z.number().nullable(),
  birdieOrBetterRate: z.number().nullable(),
  bogeyOrWorseRate: z.number().nullable(),
  difficultyRank: z.number().nullable(),
  distribution: scoreDistributionSchema,
});
export type LayoutHoleStat = z.infer<typeof layoutHoleStatSchema>;

export const layoutHoleStatsResponseSchema = z.object({
  roundCount: z.number(),
  holes: z.array(layoutHoleStatSchema),
});
export type LayoutHoleStatsResponse = z.infer<
  typeof layoutHoleStatsResponseSchema
>;

export const headToHeadRoundSchema = z.object({
  roundId: z.number(),
  date: z.string(),
  aStrokes: z.number(),
  bStrokes: z.number(),
});
export type HeadToHeadRound = z.infer<typeof headToHeadRoundSchema>;

// Only rounds both players finished together with every hole recorded,
// newest first; lower strokes wins.
export const headToHeadResponseSchema = z.object({
  totalPar: z.number(),
  record: z.object({ aWins: z.number(), bWins: z.number(), ties: z.number() }),
  rounds: z.array(headToHeadRoundSchema),
});
export type HeadToHeadResponse = z.infer<typeof headToHeadResponseSchema>;
