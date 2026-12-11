import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import {
  STATS_FILTER_PARAM_KEYS,
  statsFiltersQuerySchema,
  statsFiltersToParams,
  type StatsFilters,
} from "../../shared/contracts/statsFilters";

function parseFilters(params: URLSearchParams): StatsFilters {
  const raw = Object.fromEntries(
    [...params].filter(([key]) =>
      (STATS_FILTER_PARAM_KEYS as readonly string[]).includes(key),
    ),
  );
  const parsed = statsFiltersQuerySchema.safeParse(raw);
  return parsed.success ? parsed.data : {};
}

// The stats filters live in the URL so a filtered view can be bookmarked or
// shared and survives switching tabs. `filterQuery` is the canonical
// query-string form — a stable string, so effects can depend on it rather
// than on the (re-created every render) filters object.
export function useStatsFilters() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filterQuery = statsFiltersToParams(
    parseFilters(searchParams),
  ).toString();
  const filters = useMemo(
    () => parseFilters(new URLSearchParams(filterQuery)),
    [filterQuery],
  );

  const setFilters = useCallback(
    (next: StatsFilters) => {
      setSearchParams(
        (current) => {
          const params = new URLSearchParams(current);
          for (const key of STATS_FILTER_PARAM_KEYS) params.delete(key);
          for (const [key, value] of statsFiltersToParams(next)) {
            params.set(key, value);
          }
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  return { filters, filterQuery, setFilters };
}

export function withQuery(path: string, query: string): string {
  return query ? `${path}?${query}` : path;
}
