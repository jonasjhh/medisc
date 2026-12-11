import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { seedCourse } from "./test/seed";
import { WEATHER_CONDITION_CASE, statsFilterSql } from "./statsFilters";
import { weatherCondition } from "../shared/weatherCondition";
import {
  mergeStatsFilters,
  statsFiltersQuerySchema,
  statsFiltersToParams,
  type StatsFilters,
} from "../shared/contracts/statsFilters";

// Every yr.no Locationforecast symbol code family, with suffix variants.
const SYMBOL_CODES = [
  "clearsky_day",
  "clearsky_night",
  "clearsky_polartwilight",
  "fair_day",
  "fair_night",
  "partlycloudy_day",
  "cloudy",
  "fog",
  "lightrain",
  "rain",
  "heavyrain",
  "lightrainshowers_day",
  "rainshowers_night",
  "heavyrainshowers_polartwilight",
  "lightrainandthunder",
  "rainshowersandthunder_day",
  "lightsleet",
  "sleetshowers_day",
  "heavysleetandthunder",
  "lightsnow",
  "snow",
  "heavysnowshowers_night",
  "snowandthunder",
  "heavysnowshowersandthunder_night",
];

describe("stats filter query parsing", () => {
  it("parses every filter from query-string form", () => {
    const parsed = statsFiltersQuerySchema.parse({
      from: "2026-01-01",
      to: "2026-06-30",
      season: "winter,summer",
      tempMin: "-5",
      tempMax: "0.5",
      conditions: "rain,snow",
      windMin: "3",
      windMax: "6",
      layoutId: "7",
    });
    expect(parsed).toEqual({
      from: "2026-01-01",
      to: "2026-06-30",
      seasons: ["winter", "summer"],
      tempMin: -5,
      tempMax: 0.5,
      conditions: ["rain", "snow"],
      windMin: 3,
      windMax: 6,
    });
  });

  it("returns an empty filter set for no params", () => {
    expect(statsFiltersQuerySchema.parse({})).toEqual({});
  });

  it("round-trips through statsFiltersToParams", () => {
    const filters: StatsFilters = {
      from: "2026-01-01",
      seasons: ["autumn"],
      tempMax: 0,
      conditions: ["clear"],
      windMin: 6,
    };
    const params = Object.fromEntries(statsFiltersToParams(filters));
    expect(statsFiltersQuerySchema.parse(params)).toEqual(filters);
  });

  it.each([
    { from: "01-01-2026" },
    { tempMin: "cold" },
    { season: "monsoon" },
    { conditions: "rain,hail" },
    { conditions: "" },
  ])("rejects %o", (query) => {
    expect(statsFiltersQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe("mergeStatsFilters", () => {
  it("replaces a whole filter from the override, keeping the rest of the base", () => {
    expect(
      mergeStatsFilters(
        { seasons: ["winter"], tempMin: -10, tempMax: 5, windMin: 6 },
        { tempMax: 0, conditions: ["snow"] },
      ),
    ).toEqual({
      seasons: ["winter"],
      tempMax: 0,
      windMin: 6,
      conditions: ["snow"],
    });
  });

  it("ignores unset and empty overrides", () => {
    expect(
      mergeStatsFilters(
        { tempMax: 0, conditions: ["rain"] },
        { tempMin: undefined, conditions: [] },
      ),
    ).toEqual({ tempMax: 0, conditions: ["rain"] });
  });
});

describe("WEATHER_CONDITION_CASE", () => {
  it.each(SYMBOL_CODES)(
    "buckets %s the same as weatherCondition()",
    async (code) => {
      const row = await env.DB.prepare(
        `SELECT ${WEATHER_CONDITION_CASE} AS condition
       FROM (SELECT ? AS weather_symbol_code) AS rounds`,
      )
        .bind(code)
        .first<{ condition: string }>();
      expect(row!.condition).toBe(weatherCondition(code));
    },
  );
});

describe("statsFilterSql", () => {
  let courseId: number;
  let layoutId: number;

  beforeEach(async () => {
    await env.DB.exec("DELETE FROM hole_scores");
    await env.DB.exec("DELETE FROM round_players");
    await env.DB.exec("DELETE FROM rounds");
    await env.DB.exec("DELETE FROM holes");
    await env.DB.exec("DELETE FROM layouts");
    await env.DB.exec("DELETE FROM courses");
    ({ courseId, layoutId } = await seedCourse(env, {
      holes: [{ number: 1, par: 3 }],
    }));
  });

  async function insertRound(round: {
    createdAt: string;
    temperature?: number;
    wind?: number;
    symbol?: string;
  }) {
    const row = await env.DB.prepare(
      `INSERT INTO rounds (course_id, layout_id, created_at, temperature_celsius,
                           wind_speed_ms, wind_direction_degrees, weather_symbol_code)
       VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    )
      .bind(
        courseId,
        layoutId,
        round.createdAt,
        round.temperature ?? null,
        round.wind ?? null,
        round.temperature === undefined ? null : 180,
        round.symbol ?? null,
      )
      .first<{ id: number }>();
    return row!.id;
  }

  async function matching(filters: StatsFilters): Promise<number[]> {
    const filter = statsFilterSql(filters);
    const { results } = await env.DB.prepare(
      `SELECT id FROM rounds WHERE 1 = 1 ${filter.sql} ORDER BY id`,
    )
      .bind(...filter.binds)
      .all<{ id: number }>();
    return results.map((row) => row.id);
  }

  it("matches everything with no filters", async () => {
    const a = await insertRound({ createdAt: "2026-01-10 12:00:00" });
    const b = await insertRound({
      createdAt: "2026-07-10 12:00:00",
      temperature: 20,
    });
    expect(await matching({})).toEqual([a, b]);
  });

  it("treats the date range as inclusive on both ends", async () => {
    const before = await insertRound({ createdAt: "2026-02-28 23:59:59" });
    const first = await insertRound({ createdAt: "2026-03-01 00:00:00" });
    const last = await insertRound({ createdAt: "2026-03-31 23:59:59" });
    const after = await insertRound({ createdAt: "2026-04-01 00:00:00" });
    expect(await matching({ from: "2026-03-01", to: "2026-03-31" })).toEqual([
      first,
      last,
    ]);
    expect(await matching({ from: "2026-04-01" })).toEqual([after]);
    expect(await matching({ to: "2026-02-28" })).toEqual([before]);
  });

  it("filters by meteorological season, with December in winter", async () => {
    const december = await insertRound({ createdAt: "2025-12-15 12:00:00" });
    const february = await insertRound({ createdAt: "2026-02-15 12:00:00" });
    const march = await insertRound({ createdAt: "2026-03-15 12:00:00" });
    const july = await insertRound({ createdAt: "2026-07-15 12:00:00" });
    expect(await matching({ seasons: ["winter"] })).toEqual([
      december,
      february,
    ]);
    expect(await matching({ seasons: ["spring", "summer"] })).toEqual([
      march,
      july,
    ]);
  });

  it("uses a half-open temperature range, so exactly 0 C is not below zero", async () => {
    const freezing = await insertRound({
      createdAt: "2026-01-01 12:00:00",
      temperature: -0.5,
    });
    const zero = await insertRound({
      createdAt: "2026-01-02 12:00:00",
      temperature: 0,
    });
    const mild = await insertRound({
      createdAt: "2026-01-03 12:00:00",
      temperature: 9.9,
    });
    const warm = await insertRound({
      createdAt: "2026-01-04 12:00:00",
      temperature: 10,
    });
    expect(await matching({ tempMax: 0 })).toEqual([freezing]);
    expect(await matching({ tempMin: 0, tempMax: 10 })).toEqual([zero, mild]);
    expect(await matching({ tempMin: 10 })).toEqual([warm]);
  });

  it("filters by wind speed", async () => {
    const calm = await insertRound({
      createdAt: "2026-01-01 12:00:00",
      temperature: 5,
      wind: 2.9,
    });
    const moderate = await insertRound({
      createdAt: "2026-01-02 12:00:00",
      temperature: 5,
      wind: 3,
    });
    const windy = await insertRound({
      createdAt: "2026-01-03 12:00:00",
      temperature: 5,
      wind: 6,
    });
    expect(await matching({ windMax: 3 })).toEqual([calm]);
    expect(await matching({ windMin: 3, windMax: 6 })).toEqual([moderate]);
    expect(await matching({ windMin: 6 })).toEqual([windy]);
  });

  it("filters by weather condition", async () => {
    const sunny = await insertRound({
      createdAt: "2026-01-01 12:00:00",
      temperature: 5,
      symbol: "clearsky_day",
    });
    const rainy = await insertRound({
      createdAt: "2026-01-02 12:00:00",
      temperature: 5,
      symbol: "lightrain",
    });
    const snowy = await insertRound({
      createdAt: "2026-01-03 12:00:00",
      temperature: -2,
      symbol: "heavysleet",
    });
    expect(await matching({ conditions: ["clear"] })).toEqual([sunny]);
    expect(await matching({ conditions: ["rain", "snow"] })).toEqual([
      rainy,
      snowy,
    ]);
  });

  it("excludes rounds with no weather from every weather filter, but not from date filters", async () => {
    const noWeather = await insertRound({ createdAt: "2026-01-01 12:00:00" });
    expect(await matching({ tempMax: 100 })).toEqual([]);
    expect(await matching({ windMin: 0 })).toEqual([]);
    expect(await matching({ conditions: ["cloudy"] })).toEqual([]);
    expect(await matching({ seasons: ["winter"], from: "2026-01-01" })).toEqual(
      [noWeather],
    );
  });

  it("combines filters with AND", async () => {
    await insertRound({
      createdAt: "2026-01-01 12:00:00",
      temperature: -3,
      wind: 8,
      symbol: "snow",
    });
    const match = await insertRound({
      createdAt: "2026-01-02 12:00:00",
      temperature: -3,
      wind: 1,
      symbol: "snow",
    });
    await insertRound({
      createdAt: "2026-07-02 12:00:00",
      temperature: 18,
      wind: 1,
      symbol: "snow",
    });
    expect(
      await matching({
        tempMax: 0,
        windMax: 3,
        conditions: ["snow"],
        seasons: ["winter"],
      }),
    ).toEqual([match]);
  });
});
