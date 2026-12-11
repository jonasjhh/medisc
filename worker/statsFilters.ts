import type { Context } from "hono";
import {
  SEASON_MONTHS,
  statsFiltersQuerySchema,
  type StatsFilters,
} from "../shared/contracts/statsFilters";

// Mirrors shared/weatherCondition.ts's weatherCondition(); a NULL symbol
// code yields NULL so rounds with no weather never match a condition.
export const WEATHER_CONDITION_CASE = `CASE
           WHEN rounds.weather_symbol_code IS NULL THEN NULL
           WHEN rounds.weather_symbol_code IN (
             'clearsky', 'clearsky_day', 'clearsky_night', 'clearsky_polartwilight',
             'fair', 'fair_day', 'fair_night', 'fair_polartwilight'
           ) THEN 'clear'
           WHEN rounds.weather_symbol_code GLOB '*thunder*' THEN 'thunder'
           WHEN rounds.weather_symbol_code GLOB '*snow*'
             OR rounds.weather_symbol_code GLOB '*sleet*' THEN 'snow'
           WHEN rounds.weather_symbol_code GLOB '*rain*' THEN 'rain'
           ELSE 'cloudy'
         END`;

export type StatsFiltersResult =
  { ok: true; filters: StatsFilters } | { ok: false; response: Response };

export function parseStatsFilters(c: Context): StatsFiltersResult {
  const parsed = statsFiltersQuerySchema.safeParse(c.req.query());
  if (!parsed.success) {
    return {
      ok: false,
      response: c.json({ error: parsed.error.flatten() }, 400),
    };
  }
  return { ok: true, filters: parsed.data };
}

// An "AND …" fragment over the `rounds` table, appended to a query's
// existing WHERE clause. Comparisons against a NULL weather column are
// never true, so any weather filter drops rounds that have no weather.
export function statsFilterSql(filters: StatsFilters): {
  sql: string;
  binds: (string | number)[];
} {
  const clauses: string[] = [];
  const binds: (string | number)[] = [];

  if (filters.from) {
    clauses.push("date(rounds.created_at) >= ?");
    binds.push(filters.from);
  }
  if (filters.to) {
    clauses.push("date(rounds.created_at) <= ?");
    binds.push(filters.to);
  }
  if (filters.seasons?.length) {
    const months = filters.seasons.flatMap((season) => SEASON_MONTHS[season]);
    clauses.push(
      `CAST(strftime('%m', rounds.created_at) AS INTEGER) IN (${months.map(() => "?").join(", ")})`,
    );
    binds.push(...months);
  }
  if (filters.tempMin !== undefined) {
    clauses.push("rounds.temperature_celsius >= ?");
    binds.push(filters.tempMin);
  }
  if (filters.tempMax !== undefined) {
    clauses.push("rounds.temperature_celsius < ?");
    binds.push(filters.tempMax);
  }
  if (filters.windMin !== undefined) {
    clauses.push("rounds.wind_speed_ms >= ?");
    binds.push(filters.windMin);
  }
  if (filters.windMax !== undefined) {
    clauses.push("rounds.wind_speed_ms < ?");
    binds.push(filters.windMax);
  }
  if (filters.conditions?.length) {
    clauses.push(
      `(${WEATHER_CONDITION_CASE}) IN (${filters.conditions.map(() => "?").join(", ")})`,
    );
    binds.push(...filters.conditions);
  }

  return { sql: clauses.map((clause) => `AND ${clause}`).join("\n"), binds };
}
