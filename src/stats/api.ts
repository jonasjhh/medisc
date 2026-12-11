import { request } from "../api/client";
import { statsQuery } from "../api/statsQuery";
import type { StatsFilters } from "../../shared/contracts/statsFilters";
import {
  layoutHoleStatsResponseSchema,
  statsLayoutsResponseSchema,
} from "../../shared/contracts/stats";
import type {
  LayoutHoleStat,
  LayoutHoleStatsResponse,
  StatsLayout,
  StatsLayoutsResponse,
} from "../../shared/contracts/stats";

export type {
  LayoutHoleStat,
  LayoutHoleStatsResponse,
  StatsLayout,
  StatsLayoutsResponse,
};

export async function getStatsLayouts(): Promise<StatsLayoutsResponse> {
  return statsLayoutsResponseSchema.parse(await request("/api/stats/layouts"));
}

// An empty or missing playerIds means everyone.
export async function getLayoutHoleStats(
  layoutId: number,
  filters?: StatsFilters,
  playerIds?: number[],
): Promise<LayoutHoleStatsResponse> {
  const extra: Record<string, string> = playerIds?.length
    ? { playerIds: playerIds.join(",") }
    : {};
  return layoutHoleStatsResponseSchema.parse(
    await request(
      `/api/stats/layouts/${layoutId}/holes${statsQuery(filters, extra)}`,
    ),
  );
}
