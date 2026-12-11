import { deleteRequest, patchJson, postJson, request } from "../api/client";
import {
  holeBreakdownResponseSchema,
  holeStatsResponseSchema,
  personalBestsResponseSchema,
  playedLayoutsResponseSchema,
  playerListResponseSchema,
  playerSchema,
  recentCoursesResponseSchema,
  scoreDistributionResponseSchema,
} from "../../shared/contracts/players";
import type {
  HoleBreakdown,
  HoleBreakdownResponse,
  HoleStat,
  HoleStatsResponse,
  HoleThrow,
  PersonalBest,
  PersonalBestsResponse,
  PlayedLayout,
  PlayedLayoutsResponse,
  Player,
  PlayerListResponse,
  RecentCoursesResponse,
  ScoreDistribution,
  ScoreDistributionResponse,
} from "../../shared/contracts/players";
import {
  statsFiltersToParams,
  type StatsFilters,
} from "../../shared/contracts/statsFilters";

export type {
  HoleBreakdown,
  HoleBreakdownResponse,
  HoleStat,
  HoleStatsResponse,
  HoleThrow,
  PersonalBest,
  PersonalBestsResponse,
  PlayedLayout,
  PlayedLayoutsResponse,
  Player,
  PlayerListResponse,
  RecentCoursesResponse,
  ScoreDistribution,
  ScoreDistributionResponse,
};

export async function listPlayers(options?: {
  unclaimed?: boolean;
}): Promise<PlayerListResponse> {
  return playerListResponseSchema.parse(
    await request(
      options?.unclaimed ? "/api/players?unclaimed=true" : "/api/players",
    ),
  );
}

export async function createPlayer(name: string): Promise<Player> {
  return playerSchema.parse(await postJson("/api/players", { name }));
}

export async function claimPlayer(playerId: number): Promise<Player> {
  return playerSchema.parse(
    await postJson(`/api/players/${playerId}/claim`, {}),
  );
}

export async function updatePlayer(
  playerId: number,
  name: string,
): Promise<Player> {
  return playerSchema.parse(
    await patchJson(`/api/players/${playerId}`, { name }),
  );
}

export function deletePlayer(playerId: number): Promise<void> {
  return deleteRequest(`/api/players/${playerId}`);
}

export async function getPlayerLayouts(
  playerId: number,
): Promise<PlayedLayoutsResponse> {
  return playedLayoutsResponseSchema.parse(
    await request(`/api/players/${playerId}/layouts`),
  );
}

export async function getRecentCourses(
  playerId: number,
): Promise<RecentCoursesResponse> {
  return recentCoursesResponseSchema.parse(
    await request(`/api/players/${playerId}/recent-courses`),
  );
}

// Builds "?a=1&b=2" from fixed params plus the stats filters, or "" when
// there's nothing to send.
function statsQuery(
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

export async function getPlayerStats(
  playerId: number,
  layoutId: number,
  filters?: StatsFilters,
): Promise<HoleStatsResponse> {
  return holeStatsResponseSchema.parse(
    await request(
      `/api/players/${playerId}/stats${statsQuery(filters, { layoutId: String(layoutId) })}`,
    ),
  );
}

export async function getScoreDistribution(
  playerId: number,
  filters?: StatsFilters,
  layoutId?: number,
): Promise<ScoreDistributionResponse> {
  const extra: Record<string, string> =
    layoutId === undefined ? {} : { layoutId: String(layoutId) };
  return scoreDistributionResponseSchema.parse(
    await request(
      `/api/players/${playerId}/score-distribution${statsQuery(filters, extra)}`,
    ),
  );
}

export async function getPersonalBests(
  playerId: number,
  filters?: StatsFilters,
): Promise<PersonalBestsResponse> {
  return personalBestsResponseSchema.parse(
    await request(
      `/api/players/${playerId}/personal-bests${statsQuery(filters)}`,
    ),
  );
}

export async function getHoleBreakdown(
  playerId: number,
  holeId: number,
  fieldPlayerIds?: number[],
  filters?: StatsFilters,
): Promise<HoleBreakdownResponse> {
  const extra: Record<string, string> =
    fieldPlayerIds === undefined
      ? {}
      : { fieldPlayerIds: fieldPlayerIds.join(",") };
  return holeBreakdownResponseSchema.parse(
    await request(
      `/api/players/${playerId}/holes/${holeId}/breakdown${statsQuery(filters, extra)}`,
    ),
  );
}
