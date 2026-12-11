import { z } from "zod";
import { WEATHER_CONDITIONS } from "../weatherCondition";

export const SEASONS = ["winter", "spring", "summer", "autumn"] as const;
export type Season = (typeof SEASONS)[number];

// Meteorological seasons (northern hemisphere).
export const SEASON_MONTHS: Record<Season, number[]> = {
  winter: [12, 1, 2],
  spring: [3, 4, 5],
  summer: [6, 7, 8],
  autumn: [9, 10, 11],
};

// Ranges are half-open: min <= value < max, so adjacent presets
// ("below 0" / "0 to 10") never double-count a reading.
export const statsFiltersSchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  seasons: z.array(z.enum(SEASONS)).optional(),
  tempMin: z.number().optional(),
  tempMax: z.number().optional(),
  conditions: z.array(z.enum(WEATHER_CONDITIONS)).optional(),
  windMin: z.number().optional(),
  windMax: z.number().optional(),
});
export type StatsFilters = z.infer<typeof statsFiltersSchema>;

const dateParam = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");
const numberParam = z
  .string()
  .regex(/^-?\d+(\.\d+)?$/, "Expected a number")
  .transform(Number);
function listParam<T extends readonly [string, ...string[]]>(values: T) {
  return z
    .string()
    .transform((raw) => raw.split(",").filter((part) => part.length > 0))
    .pipe(z.array(z.enum(values)).min(1));
}

// The URL/query-string form of StatsFilters — shared so the frontend's
// links and the worker's parsing can never drift apart.
export const statsFiltersQuerySchema = z
  .object({
    from: dateParam.optional(),
    to: dateParam.optional(),
    season: listParam(SEASONS).optional(),
    tempMin: numberParam.optional(),
    tempMax: numberParam.optional(),
    conditions: listParam(WEATHER_CONDITIONS).optional(),
    windMin: numberParam.optional(),
    windMax: numberParam.optional(),
  })
  .transform(({ season, ...rest }): StatsFilters => {
    const filters: StatsFilters = { ...rest, seasons: season };
    for (const key of Object.keys(filters) as (keyof StatsFilters)[]) {
      if (filters[key] === undefined) delete filters[key];
    }
    return filters;
  });

export const STATS_FILTER_PARAM_KEYS = [
  "from",
  "to",
  "season",
  "tempMin",
  "tempMax",
  "conditions",
  "windMin",
  "windMax",
] as const;

export function statsFiltersToParams(filters: StatsFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.seasons?.length) params.set("season", filters.seasons.join(","));
  if (filters.tempMin !== undefined)
    params.set("tempMin", String(filters.tempMin));
  if (filters.tempMax !== undefined)
    params.set("tempMax", String(filters.tempMax));
  if (filters.conditions?.length)
    params.set("conditions", filters.conditions.join(","));
  if (filters.windMin !== undefined)
    params.set("windMin", String(filters.windMin));
  if (filters.windMax !== undefined)
    params.set("windMax", String(filters.windMax));
  return params;
}

export function hasWeatherFilter(filters: StatsFilters): boolean {
  return (
    filters.tempMin !== undefined ||
    filters.tempMax !== undefined ||
    filters.windMin !== undefined ||
    filters.windMax !== undefined ||
    (filters.conditions?.length ?? 0) > 0
  );
}

export function hasAnyFilter(filters: StatsFilters): boolean {
  return statsFiltersToParams(filters).toString() !== "";
}

const FILTER_GROUPS: (keyof StatsFilters)[][] = [
  ["from", "to"],
  ["seasons"],
  ["tempMin", "tempMax"],
  ["conditions"],
  ["windMin", "windMax"],
];

// Layers `override` on top of `base` one filter at a time: if the override
// sets any part of a filter (say, the temperature range), that whole filter
// comes from the override; filters it leaves unset keep the base's value.
export function mergeStatsFilters(
  base: StatsFilters,
  override: StatsFilters,
): StatsFilters {
  const merged: Record<string, unknown> = { ...base };
  for (const group of FILTER_GROUPS) {
    const overridden = group.some((key) => {
      const value = override[key];
      return value !== undefined && !(Array.isArray(value) && !value.length);
    });
    if (!overridden) continue;
    for (const key of group) {
      if (override[key] === undefined) delete merged[key];
      else merged[key] = override[key];
    }
  }
  return merged as StatsFilters;
}
