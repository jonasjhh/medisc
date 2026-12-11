export const WEATHER_CONDITIONS = [
  "clear",
  "cloudy",
  "rain",
  "snow",
  "thunder",
] as const;
export type WeatherCondition = (typeof WEATHER_CONDITIONS)[number];

// yr.no symbol codes look like "partlycloudy_day" / "lightrain" /
// "heavysnowshowersandthunder_night" — strip the day/night/twilight suffix,
// then bucket by keyword rather than enumerating all ~40 codes. The order
// matters ("rainandthunder" is thunder, "sleet" is snow). Mirrored in SQL by
// worker/statsFilters.ts's WEATHER_CONDITION_CASE.
export function weatherCondition(symbolCode: string): WeatherCondition {
  const base = symbolCode.replace(/_(day|night|polartwilight)$/, "");
  if (base === "clearsky" || base === "fair") return "clear";
  if (base.includes("thunder")) return "thunder";
  if (base.includes("snow") || base.includes("sleet")) return "snow";
  if (base.includes("rain")) return "rain";
  return "cloudy";
}
