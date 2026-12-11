import type { Season, StatsFilters } from "../../shared/contracts/statsFilters";
import type { WeatherCondition } from "../../shared/weatherCondition";

export const SEASON_LABELS: Record<Season, string> = {
  winter: "Winter",
  spring: "Spring",
  summer: "Summer",
  autumn: "Autumn",
};

export const CONDITION_LABELS: Record<WeatherCondition, string> = {
  clear: "Clear",
  cloudy: "Cloudy",
  rain: "Rain",
  snow: "Snow",
  thunder: "Thunder",
};

export function rangeLabel(
  min: number | undefined,
  max: number | undefined,
  unit: string,
): string | null {
  if (min !== undefined && max !== undefined) return `${min}–${max} ${unit}`;
  if (min !== undefined) return `≥ ${min} ${unit}`;
  if (max !== undefined) return `< ${max} ${unit}`;
  return null;
}

export function listLabel<T extends string>(
  values: T[] | undefined,
  labels: Record<T, string>,
  noun: string,
): string | null {
  if (!values?.length) return null;
  if (values.length <= 2) return values.map((v) => labels[v]).join(", ");
  return `${values.length} ${noun}`;
}

function isoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function startOfThisYear(): string {
  return `${new Date().getFullYear()}-01-01`;
}

export function oneYearAgo(): string {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 1);
  return isoDate(date);
}

export function dateLabel(from?: string, to?: string): string | null {
  if (from && !to && from === startOfThisYear()) return "This year";
  if (from && !to && from === oneYearAgo()) return "Last 12 months";
  if (from && to) return `${from} – ${to}`;
  if (from) return `From ${from}`;
  if (to) return `Until ${to}`;
  return null;
}

// One line summing up a filter set, e.g. "Winter · < 0 °C · Snow".
export function describeFilters(filters: StatsFilters): string {
  const parts = [
    dateLabel(filters.from, filters.to),
    listLabel(filters.seasons, SEASON_LABELS, "seasons"),
    rangeLabel(filters.tempMin, filters.tempMax, "°C"),
    listLabel(filters.conditions, CONDITION_LABELS, "conditions"),
    rangeLabel(filters.windMin, filters.windMax, "m/s"),
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(" · ") : "Any conditions";
}
