import {
  statsFiltersToParams,
  type StatsFilters,
} from "../../shared/contracts/statsFilters";

// Builds "?a=1&b=2" from fixed params plus the stats filters, or "" when
// there's nothing to send.
export function statsQuery(
  filters: StatsFilters | undefined,
  extra: Record<string, string> = {},
): string {
  const params = statsFiltersToParams(filters ?? {});
  for (const [key, value] of Object.entries(extra)) {
    params.set(key, value);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}
