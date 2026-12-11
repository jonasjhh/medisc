import { request } from "../api/client";
import { statsQuery } from "../api/statsQuery";
import type { StatsFilters } from "../../shared/contracts/statsFilters";
import {
  headToHeadResponseSchema,
  layoutHoleStatsResponseSchema,
  statsLayoutsResponseSchema,
} from "../../shared/contracts/stats";
import type {
  HeadToHeadResponse,
  LayoutHoleStat,
  LayoutHoleStatsResponse,
  StatsLayout,
  StatsLayoutsResponse,
} from "../../shared/contracts/stats";

export type {
  HeadToHeadResponse,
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

export async function getHeadToHead(
  playerA: number,
  playerB: number,
  layoutId: number,
  filters?: StatsFilters,
): Promise<HeadToHeadResponse> {
  return headToHeadResponseSchema.parse(
    await request(
      `/api/stats/head-to-head${statsQuery(filters, {
        playerA: String(playerA),
        playerB: String(playerB),
        layoutId: String(layoutId),
      })}`,
    ),
  );
}
