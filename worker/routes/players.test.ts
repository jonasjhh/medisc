import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import type { ZodTypeAny, z } from "zod";
import app from "../index";
import { seedCourse, seedUser } from "../test/seed";
import {
  holeBreakdownResponseSchema,
  personalBestsResponseSchema,
  playedLayoutsResponseSchema,
  playerListResponseSchema,
  playerSchema,
  recentCoursesResponseSchema,
  holeStatsResponseSchema,
  scoreDistributionResponseSchema,
} from "../../shared/contracts/players";
import { roundDetailSchema } from "../../shared/contracts/rounds";

async function json<S extends ZodTypeAny>(
  response: Response,
  schema: S,
): Promise<z.infer<S>> {
  return schema.parse(await response.json());
}

async function errorOf(response: Response): Promise<{ error: string }> {
  return (await response.json()) as { error: string };
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  return app.request(path, init, env);
}

describe("players API", () => {
  beforeEach(async () => {
    await env.DB.exec("DELETE FROM hole_scores");
    await env.DB.exec("DELETE FROM round_players");
    await env.DB.exec("DELETE FROM rounds");
    await env.DB.exec("DELETE FROM holes");
    await env.DB.exec("DELETE FROM layouts");
    await env.DB.exec("DELETE FROM courses");
    await env.DB.exec("DELETE FROM device_link_codes");
    await env.DB.exec("DELETE FROM device_tokens");
    await env.DB.exec("DELETE FROM players");
    await env.DB.exec("DELETE FROM users");
  });

  it("creates and lists players", async () => {
    const createRes = await request("/api/players", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Jonas" }),
    });
    expect(createRes.status).toBe(201);
    const created = await json(createRes, playerSchema);
    expect(created).toMatchObject({
      name: "Jonas",
      roundCount: 0,
      claimedByUserId: null,
    });

    const listRes = await request("/api/players");
    const { players } = await json(listRes, playerListResponseSchema);
    expect(players).toEqual([
      {
        id: created.id,
        name: "Jonas",
        createdAt: created.createdAt,
        roundCount: 0,
        claimedByUserId: null,
      },
    ]);
  });

  it("rejects an empty name", async () => {
    const res = await request("/api/players", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "" }),
    });
    expect(res.status).toBe(400);
  });

  it("renames a player", async () => {
    const created = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Jonas" }),
      }),
      playerSchema,
    );

    const res = await request(`/api/players/${created.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Jon" }),
    });
    expect(res.status).toBe(200);
    const updated = await json(res, playerSchema);
    expect(updated).toMatchObject({ id: created.id, name: "Jon" });

    const listRes = await request("/api/players");
    const { players } = await json(listRes, playerListResponseSchema);
    expect(players[0].name).toBe("Jon");
  });

  it("404s when renaming a player that doesn't exist", async () => {
    const res = await request("/api/players/999", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Jon" }),
    });
    expect(res.status).toBe(404);
  });

  it("rejects an empty name on rename", async () => {
    const created = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Jonas" }),
      }),
      playerSchema,
    );

    const res = await request(`/api/players/${created.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "" }),
    });
    expect(res.status).toBe(400);
  });

  it("deletes a player with no recorded rounds", async () => {
    const created = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Jonas" }),
      }),
      playerSchema,
    );

    const res = await request(`/api/players/${created.id}`, {
      method: "DELETE",
    });
    expect(res.status).toBe(204);

    const { players } = await json(
      await request("/api/players"),
      playerListResponseSchema,
    );
    expect(players).toHaveLength(0);
  });

  it("404s when deleting a player that doesn't exist", async () => {
    const res = await request("/api/players/999", { method: "DELETE" });
    expect(res.status).toBe(404);
  });

  it("refuses to delete a player with recorded rounds", async () => {
    const { courseId, layoutId } = await seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [{ number: 1, par: 3 }],
    });
    const player = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      }),
      playerSchema,
    );
    await request("/api/rounds", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ courseId, layoutId, playerIds: [player.id] }),
    });

    const listRes = await json(
      await request("/api/players"),
      playerListResponseSchema,
    );
    expect(listRes.players[0].roundCount).toBe(1);

    const res = await request(`/api/players/${player.id}`, {
      method: "DELETE",
    });
    expect(res.status).toBe(409);
  });

  it("refuses to delete a claimed player even with zero recorded rounds", async () => {
    const { userId, deviceToken } = await seedUser(env);
    const player = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      }),
      playerSchema,
    );
    const claimRes = await request(`/api/players/${player.id}/claim`, {
      method: "POST",
      headers: { "X-Device-Token": deviceToken },
    });
    expect(claimRes.status).toBe(200);
    expect((await json(claimRes, playerSchema)).claimedByUserId).toBe(userId);

    const res = await request(`/api/players/${player.id}`, {
      method: "DELETE",
    });
    expect(res.status).toBe(409);
    expect((await errorOf(res)).error).toBe("Cannot delete a claimed player");
  });
});

describe("claiming players", () => {
  beforeEach(async () => {
    await env.DB.exec("DELETE FROM hole_scores");
    await env.DB.exec("DELETE FROM round_players");
    await env.DB.exec("DELETE FROM rounds");
    await env.DB.exec("DELETE FROM holes");
    await env.DB.exec("DELETE FROM layouts");
    await env.DB.exec("DELETE FROM courses");
    await env.DB.exec("DELETE FROM device_link_codes");
    await env.DB.exec("DELETE FROM device_tokens");
    await env.DB.exec("DELETE FROM players");
    await env.DB.exec("DELETE FROM users");
  });

  async function createPlayer(name: string) {
    return json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      }),
      playerSchema,
    );
  }

  it("401s claiming without a resolved device identity", async () => {
    const player = await createPlayer("Alice");
    const res = await request(`/api/players/${player.id}/claim`, {
      method: "POST",
    });
    expect(res.status).toBe(401);
  });

  it("404s claiming a player that doesn't exist", async () => {
    const { deviceToken } = await seedUser(env);
    const res = await request("/api/players/999/claim", {
      method: "POST",
      headers: { "X-Device-Token": deviceToken },
    });
    expect(res.status).toBe(404);
  });

  it("claims an unclaimed player and reflects it on the list", async () => {
    const { userId, deviceToken } = await seedUser(env);
    const player = await createPlayer("Alice");

    const res = await request(`/api/players/${player.id}/claim`, {
      method: "POST",
      headers: { "X-Device-Token": deviceToken },
    });
    expect(res.status).toBe(200);
    expect(await json(res, playerSchema)).toMatchObject({
      id: player.id,
      claimedByUserId: userId,
    });

    const { players } = await json(
      await request("/api/players"),
      playerListResponseSchema,
    );
    expect(players[0].claimedByUserId).toBe(userId);
  });

  it("409s claiming a player that's already claimed", async () => {
    const { deviceToken: tokenA } = await seedUser(env);
    const { deviceToken: tokenB } = await seedUser(env);
    const player = await createPlayer("Alice");

    await request(`/api/players/${player.id}/claim`, {
      method: "POST",
      headers: { "X-Device-Token": tokenA },
    });

    const res = await request(`/api/players/${player.id}/claim`, {
      method: "POST",
      headers: { "X-Device-Token": tokenB },
    });
    expect(res.status).toBe(409);
  });

  it("409s claiming a second player once you already have one", async () => {
    const { deviceToken } = await seedUser(env);
    const first = await createPlayer("Alice");
    const second = await createPlayer("Bob");

    await request(`/api/players/${first.id}/claim`, {
      method: "POST",
      headers: { "X-Device-Token": deviceToken },
    });

    const res = await request(`/api/players/${second.id}/claim`, {
      method: "POST",
      headers: { "X-Device-Token": deviceToken },
    });
    expect(res.status).toBe(409);
  });

  it("filters the unclaimed player list", async () => {
    const { deviceToken } = await seedUser(env);
    const claimed = await createPlayer("Alice");
    const unclaimed = await createPlayer("Bob");
    await request(`/api/players/${claimed.id}/claim`, {
      method: "POST",
      headers: { "X-Device-Token": deviceToken },
    });

    const { players } = await json(
      await request("/api/players?unclaimed=true"),
      playerListResponseSchema,
    );
    expect(players.map((p) => p.id)).toEqual([unclaimed.id]);
  });

  it("lets anyone rename an unclaimed player", async () => {
    const player = await createPlayer("Alice");
    const res = await request(`/api/players/${player.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Ally" }),
    });
    expect(res.status).toBe(200);
  });

  it("lets the claiming user rename their claimed player", async () => {
    const { deviceToken } = await seedUser(env);
    const player = await createPlayer("Alice");
    await request(`/api/players/${player.id}/claim`, {
      method: "POST",
      headers: { "X-Device-Token": deviceToken },
    });

    const res = await request(`/api/players/${player.id}`, {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        "X-Device-Token": deviceToken,
      },
      body: JSON.stringify({ name: "Ally" }),
    });
    expect(res.status).toBe(200);
    expect((await json(res, playerSchema)).name).toBe("Ally");
  });

  it("403s renaming a claimed player as a different user", async () => {
    const { deviceToken: ownerToken } = await seedUser(env);
    const { deviceToken: otherToken } = await seedUser(env);
    const player = await createPlayer("Alice");
    await request(`/api/players/${player.id}/claim`, {
      method: "POST",
      headers: { "X-Device-Token": ownerToken },
    });

    const res = await request(`/api/players/${player.id}`, {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        "X-Device-Token": otherToken,
      },
      body: JSON.stringify({ name: "Ally" }),
    });
    expect(res.status).toBe(403);
    expect((await errorOf(res)).error).toBe(
      "Only the player who claimed this profile can edit it",
    );
  });

  it("403s renaming a claimed player with no device identity at all", async () => {
    const { deviceToken } = await seedUser(env);
    const player = await createPlayer("Alice");
    await request(`/api/players/${player.id}/claim`, {
      method: "POST",
      headers: { "X-Device-Token": deviceToken },
    });

    const res = await request(`/api/players/${player.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Ally" }),
    });
    expect(res.status).toBe(403);
  });
});

describe("player stats", () => {
  beforeEach(async () => {
    await env.DB.exec("DELETE FROM hole_scores");
    await env.DB.exec("DELETE FROM round_players");
    await env.DB.exec("DELETE FROM rounds");
    await env.DB.exec("DELETE FROM holes");
    await env.DB.exec("DELETE FROM layouts");
    await env.DB.exec("DELETE FROM courses");
    await env.DB.exec("DELETE FROM device_link_codes");
    await env.DB.exec("DELETE FROM device_tokens");
    await env.DB.exec("DELETE FROM players");
    await env.DB.exec("DELETE FROM users");
  });

  function setUpCourseWithOneHole() {
    return seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [{ number: 1, par: 3 }],
    });
  }

  async function playRound(
    courseId: number,
    layoutId: number,
    playerId: number,
    strokes: number,
    options?: { counting?: boolean },
  ) {
    const round = await json(
      await request("/api/rounds", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId, layoutId, playerIds: [playerId] }),
      }),
      roundDetailSchema,
    );
    await request(`/api/hole-scores/${round.scores[0].id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ strokes }),
    });
    if (options?.counting === false) {
      await request(`/api/rounds/${round.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ counting: false }),
      });
    }
    await request(`/api/rounds/${round.id}/complete`, { method: "POST" });
  }

  it("lists the layouts a player has completed rounds on", async () => {
    const { courseId, layoutId } = await setUpCourseWithOneHole();
    const player = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      }),
      playerSchema,
    );

    expect(
      (
        await json(
          await request(`/api/players/${player.id}/layouts`),
          playedLayoutsResponseSchema,
        )
      ).layouts,
    ).toHaveLength(0);

    await playRound(courseId, layoutId, player.id, 4);

    const { layouts } = await json(
      await request(`/api/players/${player.id}/layouts`),
      playedLayoutsResponseSchema,
    );
    expect(layouts).toEqual([
      { courseId, courseName: "Maple Hill", layoutId, layoutName: "Blue" },
    ]);
  });

  async function playFullRound(
    courseId: number,
    layoutId: number,
    playerId: number,
    strokesByHoleNumber: Record<number, number>,
    options?: { counting?: boolean },
  ) {
    const round = await json(
      await request("/api/rounds", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId, layoutId, playerIds: [playerId] }),
      }),
      roundDetailSchema,
    );
    for (const hole of round.holes) {
      const strokes = strokesByHoleNumber[hole.number];
      const score = round.scores.find((s) => s.holeId === hole.id)!;
      await request(`/api/hole-scores/${score.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ strokes }),
      });
    }
    if (options?.counting === false) {
      await request(`/api/rounds/${round.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ counting: false }),
      });
    }
    await request(`/api/rounds/${round.id}/complete`, { method: "POST" });
    return round;
  }

  it("returns no personal bests before any fully-recorded round", async () => {
    const player = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      }),
      playerSchema,
    );

    const { personalBests } = await json(
      await request(`/api/players/${player.id}/personal-bests`),
      personalBestsResponseSchema,
    );
    expect(personalBests).toEqual([]);
  });

  it("records a personal best after a fully-recorded round", async () => {
    const { courseId, layoutId } = await seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [
        { number: 1, par: 3 },
        { number: 2, par: 4 },
      ],
    });
    const player = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      }),
      playerSchema,
    );

    const round = await playFullRound(courseId, layoutId, player.id, {
      1: 3,
      2: 4,
    });

    const { personalBests } = await json(
      await request(`/api/players/${player.id}/personal-bests`),
      personalBestsResponseSchema,
    );
    expect(personalBests).toEqual([
      {
        courseId,
        courseName: "Maple Hill",
        layoutId,
        layoutName: "Blue",
        roundId: round.id,
        achievedAt: expect.any(String),
        totalStrokes: 7,
        totalPar: 7,
      },
    ]);
  });

  it("replaces the personal best when a later round scores lower", async () => {
    const { courseId, layoutId } = await seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [{ number: 1, par: 3 }],
    });
    const player = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      }),
      playerSchema,
    );

    await playFullRound(courseId, layoutId, player.id, { 1: 4 });
    const better = await playFullRound(courseId, layoutId, player.id, {
      1: 2,
    });

    const { personalBests } = await json(
      await request(`/api/players/${player.id}/personal-bests`),
      personalBestsResponseSchema,
    );
    expect(personalBests).toHaveLength(1);
    expect(personalBests[0].roundId).toBe(better.id);
    expect(personalBests[0].totalStrokes).toBe(2);
  });

  it("keeps the personal best when a later round scores worse", async () => {
    const { courseId, layoutId } = await seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [{ number: 1, par: 3 }],
    });
    const player = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      }),
      playerSchema,
    );

    const best = await playFullRound(courseId, layoutId, player.id, {
      1: 2,
    });
    await playFullRound(courseId, layoutId, player.id, { 1: 4 });

    const { personalBests } = await json(
      await request(`/api/players/${player.id}/personal-bests`),
      personalBestsResponseSchema,
    );
    expect(personalBests).toHaveLength(1);
    expect(personalBests[0].roundId).toBe(best.id);
    expect(personalBests[0].totalStrokes).toBe(2);
  });

  it("excludes a round where not every hole was recorded", async () => {
    const { courseId, layoutId } = await seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [
        { number: 1, par: 3 },
        { number: 2, par: 3 },
      ],
    });
    const player = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      }),
      playerSchema,
    );

    // Only hole 1 gets scored; hole 2 is left unrecorded.
    const round = await json(
      await request("/api/rounds", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId, layoutId, playerIds: [player.id] }),
      }),
      roundDetailSchema,
    );
    await request(`/api/hole-scores/${round.scores[0].id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ strokes: 3 }),
    });
    await request(`/api/rounds/${round.id}/complete`, { method: "POST" });

    const { personalBests } = await json(
      await request(`/api/players/${player.id}/personal-bests`),
      personalBestsResponseSchema,
    );
    expect(personalBests).toEqual([]);
  });

  it("excludes non-counting rounds", async () => {
    const { courseId, layoutId } = await seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [{ number: 1, par: 3 }],
    });
    const player = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      }),
      playerSchema,
    );

    await playFullRound(
      courseId,
      layoutId,
      player.id,
      { 1: 2 },
      { counting: false },
    );

    const { personalBests } = await json(
      await request(`/api/players/${player.id}/personal-bests`),
      personalBestsResponseSchema,
    );
    expect(personalBests).toEqual([]);
  });

  it("aggregates hole stats across completed rounds only", async () => {
    const { courseId, layoutId } = await setUpCourseWithOneHole();
    const player = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      }),
      playerSchema,
    );

    await playRound(courseId, layoutId, player.id, 4);
    await playRound(courseId, layoutId, player.id, 2);
    // An in-progress (not completed) round shouldn't count towards stats.
    await request("/api/rounds", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ courseId, layoutId, playerIds: [player.id] }),
    });

    const { holes, roundCount } = await json(
      await request(`/api/players/${player.id}/stats?layoutId=${layoutId}`),
      holeStatsResponseSchema,
    );

    expect(roundCount).toBe(2);
    expect(holes).toEqual([
      {
        number: 1,
        timesPlayed: 2,
        avgStrokes: 3,
        bestStrokes: 2,
        worstStrokes: 4,
        avgPenalties: 0,
        holeId: expect.any(Number),
        par: 3,
      },
    ]);
  });

  it("excludes non-counting rounds from both stats and the layouts list", async () => {
    const { courseId, layoutId } = await setUpCourseWithOneHole();
    const player = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      }),
      playerSchema,
    );

    await playRound(courseId, layoutId, player.id, 4, { counting: false });

    const { layouts } = await json(
      await request(`/api/players/${player.id}/layouts`),
      playedLayoutsResponseSchema,
    );
    expect(layouts).toHaveLength(0);

    const { holes } = await json(
      await request(`/api/players/${player.id}/stats?layoutId=${layoutId}`),
      holeStatsResponseSchema,
    );
    expect(holes).toHaveLength(0);
  });

  it("returns the 3 most recently played courses, most recent first", async () => {
    const player = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      }),
      playerSchema,
    );

    const courseA = await setUpCourseWithOneHole();
    const courseB = await seedCourse(env, {
      courseName: "Pine Ridge",
      layoutName: "Red",
      holes: [{ number: 1, par: 3 }],
    });
    const courseC = await seedCourse(env, {
      courseName: "Oak Grove",
      layoutName: "Gold",
      holes: [{ number: 1, par: 3 }],
    });
    const courseD = await seedCourse(env, {
      courseName: "Cedar Park",
      layoutName: "White",
      holes: [{ number: 1, par: 3 }],
    });

    // Played in this order: A (oldest), B, C, D (most recent).
    await playRound(courseA.courseId, courseA.layoutId, player.id, 3);
    await playRound(courseB.courseId, courseB.layoutId, player.id, 3);
    await playRound(courseC.courseId, courseC.layoutId, player.id, 3);
    await playRound(courseD.courseId, courseD.layoutId, player.id, 3);

    const { recentCourses } = await json(
      await request(`/api/players/${player.id}/recent-courses`),
      recentCoursesResponseSchema,
    );

    expect(recentCourses).toEqual([
      {
        courseId: courseD.courseId,
        courseName: "Cedar Park",
        layoutId: courseD.layoutId,
        layoutName: "White",
      },
      {
        courseId: courseC.courseId,
        courseName: "Oak Grove",
        layoutId: courseC.layoutId,
        layoutName: "Gold",
      },
      {
        courseId: courseB.courseId,
        courseName: "Pine Ridge",
        layoutId: courseB.layoutId,
        layoutName: "Red",
      },
    ]);
  });

  it("dedupes repeated rounds on the same course/layout into one recent entry", async () => {
    const { courseId, layoutId } = await setUpCourseWithOneHole();
    const player = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      }),
      playerSchema,
    );

    await playRound(courseId, layoutId, player.id, 3);
    await playRound(courseId, layoutId, player.id, 4);

    const { recentCourses } = await json(
      await request(`/api/players/${player.id}/recent-courses`),
      recentCoursesResponseSchema,
    );
    expect(recentCourses).toHaveLength(1);
  });

  it("includes in-progress and non-counting rounds in recent courses", async () => {
    const { courseId, layoutId } = await setUpCourseWithOneHole();
    const player = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      }),
      playerSchema,
    );

    // Neither completed nor marked counting — still a course the player
    // recently started a round on, which is what this shortcut is for.
    await request("/api/rounds", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ courseId, layoutId, playerIds: [player.id] }),
    });

    const { recentCourses } = await json(
      await request(`/api/players/${player.id}/recent-courses`),
      recentCoursesResponseSchema,
    );
    expect(recentCourses).toHaveLength(1);
  });

  it("returns an empty list for a player with no rounds", async () => {
    const player = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      }),
      playerSchema,
    );

    const { recentCourses } = await json(
      await request(`/api/players/${player.id}/recent-courses`),
      recentCoursesResponseSchema,
    );
    expect(recentCourses).toEqual([]);
  });

  it("404s for a player that doesn't exist", async () => {
    const res = await request("/api/players/999/layouts");
    expect(res.status).toBe(404);
  });

  it("404s fetching recent courses for a player that doesn't exist", async () => {
    const res = await request("/api/players/999/recent-courses");
    expect(res.status).toBe(404);
  });

  it("requires a layoutId for stats", async () => {
    const player = await json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      }),
      playerSchema,
    );
    const res = await request(`/api/players/${player.id}/stats`);
    expect(res.status).toBe(400);
  });
});

describe("player score distribution", () => {
  beforeEach(async () => {
    await env.DB.exec("DELETE FROM hole_scores");
    await env.DB.exec("DELETE FROM round_players");
    await env.DB.exec("DELETE FROM rounds");
    await env.DB.exec("DELETE FROM holes");
    await env.DB.exec("DELETE FROM layouts");
    await env.DB.exec("DELETE FROM courses");
    await env.DB.exec("DELETE FROM device_link_codes");
    await env.DB.exec("DELETE FROM device_tokens");
    await env.DB.exec("DELETE FROM players");
    await env.DB.exec("DELETE FROM users");
  });

  async function createPlayer(name: string) {
    return json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      }),
      playerSchema,
    );
  }

  // Plays a round setting each hole's strokes by hole number, then completes
  // it. Holes need varying par so every bucket (especially eagle, which is
  // unreachable on a par-3) can be exercised.
  async function playRoundWithStrokes(
    courseId: number,
    layoutId: number,
    playerId: number,
    strokesByHoleNumber: Record<number, number>,
    options?: { counting?: boolean; complete?: boolean },
  ) {
    const round = await json(
      await request("/api/rounds", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId, layoutId, playerIds: [playerId] }),
      }),
      roundDetailSchema,
    );
    for (const hole of round.holes) {
      const strokes = strokesByHoleNumber[hole.number];
      if (strokes === undefined) continue;
      const score = round.scores.find((s) => s.holeId === hole.id)!;
      await request(`/api/hole-scores/${score.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ strokes }),
      });
    }
    if (options?.counting === false) {
      await request(`/api/rounds/${round.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ counting: false }),
      });
    }
    if (options?.complete !== false) {
      await request(`/api/rounds/${round.id}/complete`, { method: "POST" });
    }
    return round;
  }

  it("buckets every counting throw across all of a player's rounds", async () => {
    const { courseId, layoutId } = await seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [
        { number: 1, par: 5 }, // albatross: strokes = 2
        { number: 2, par: 5 }, // eagle: strokes = 3
        { number: 3, par: 3 }, // ace: strokes = 1
        { number: 4, par: 3 }, // birdie: strokes = 2
        { number: 5, par: 3 }, // par: strokes = 3
        { number: 6, par: 3 }, // bogey: strokes = 4
        { number: 7, par: 3 }, // double bogey: strokes = 5
        { number: 8, par: 3 }, // worse: strokes = 6
      ],
    });
    const player = await createPlayer("Alice");

    await playRoundWithStrokes(courseId, layoutId, player.id, {
      1: 2,
      2: 3,
      3: 1,
      4: 2,
      5: 3,
      6: 4,
      7: 5,
      8: 6,
    });

    const { distribution } = await json(
      await request(`/api/players/${player.id}/score-distribution`),
      scoreDistributionResponseSchema,
    );
    expect(distribution).toEqual({
      ace: 1,
      albatross: 1,
      eagle: 1,
      birdie: 1,
      par: 1,
      bogey: 1,
      doubleBogey: 1,
      worse: 1,
    });
  });

  it("an ace takes priority over albatross even on a hole where strokes = 1 would also qualify as albatross", async () => {
    const { courseId, layoutId } = await seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [{ number: 1, par: 5 }],
    });
    const player = await createPlayer("Alice");

    await playRoundWithStrokes(courseId, layoutId, player.id, { 1: 1 });

    const { distribution } = await json(
      await request(`/api/players/${player.id}/score-distribution`),
      scoreDistributionResponseSchema,
    );
    expect(distribution.ace).toBe(1);
    expect(distribution.albatross).toBe(0);
  });

  it("aggregates across every layout the player has played, not just one", async () => {
    const courseA = await seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [{ number: 1, par: 3 }],
    });
    const courseB = await seedCourse(env, {
      courseName: "Pine Ridge",
      layoutName: "Red",
      holes: [{ number: 1, par: 3 }],
    });
    const player = await createPlayer("Alice");

    await playRoundWithStrokes(courseA.courseId, courseA.layoutId, player.id, {
      1: 3,
    });
    await playRoundWithStrokes(courseB.courseId, courseB.layoutId, player.id, {
      1: 4,
    });

    const { distribution } = await json(
      await request(`/api/players/${player.id}/score-distribution`),
      scoreDistributionResponseSchema,
    );
    expect(distribution.par).toBe(1);
    expect(distribution.bogey).toBe(1);
  });

  it("excludes in-progress and non-counting rounds", async () => {
    const { courseId, layoutId } = await seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [{ number: 1, par: 3 }],
    });
    const player = await createPlayer("Alice");

    await playRoundWithStrokes(
      courseId,
      layoutId,
      player.id,
      { 1: 4 },
      { counting: false },
    );
    await playRoundWithStrokes(
      courseId,
      layoutId,
      player.id,
      { 1: 5 },
      { complete: false },
    );

    const { distribution } = await json(
      await request(`/api/players/${player.id}/score-distribution`),
      scoreDistributionResponseSchema,
    );
    expect(distribution).toEqual({
      ace: 0,
      albatross: 0,
      eagle: 0,
      birdie: 0,
      par: 0,
      bogey: 0,
      doubleBogey: 0,
      worse: 0,
    });
  });

  it("returns a zero-filled distribution for a player with no rounds", async () => {
    const player = await createPlayer("Alice");

    const { distribution } = await json(
      await request(`/api/players/${player.id}/score-distribution`),
      scoreDistributionResponseSchema,
    );
    expect(distribution).toEqual({
      ace: 0,
      albatross: 0,
      eagle: 0,
      birdie: 0,
      par: 0,
      bogey: 0,
      doubleBogey: 0,
      worse: 0,
    });
  });

  it("404s for a player that doesn't exist", async () => {
    const res = await request("/api/players/999/score-distribution");
    expect(res.status).toBe(404);
  });
});

describe("hole breakdown", () => {
  beforeEach(async () => {
    await env.DB.exec("DELETE FROM hole_scores");
    await env.DB.exec("DELETE FROM round_players");
    await env.DB.exec("DELETE FROM rounds");
    await env.DB.exec("DELETE FROM holes");
    await env.DB.exec("DELETE FROM layouts");
    await env.DB.exec("DELETE FROM courses");
    await env.DB.exec("DELETE FROM device_link_codes");
    await env.DB.exec("DELETE FROM device_tokens");
    await env.DB.exec("DELETE FROM players");
    await env.DB.exec("DELETE FROM users");
  });

  async function createPlayer(name: string) {
    return json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      }),
      playerSchema,
    );
  }

  // Creates a round for every given player, sets each player's strokes per
  // hole number from their own map (a player with no entry for a hole
  // leaves it at its unrecorded default), and completes the round.
  async function playRoundWithStrokes(
    courseId: number,
    layoutId: number,
    playerIds: number[],
    strokesByHoleNumberByPlayer: Record<number, Record<number, number>>,
  ) {
    const round = await json(
      await request("/api/rounds", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId, layoutId, playerIds }),
      }),
      roundDetailSchema,
    );
    for (const playerId of playerIds) {
      const strokesByHoleNumber = strokesByHoleNumberByPlayer[playerId] ?? {};
      for (const hole of round.holes) {
        const strokes = strokesByHoleNumber[hole.number];
        if (strokes === undefined) continue;
        const score = round.scores.find(
          (s) => s.holeId === hole.id && s.playerId === playerId,
        )!;
        await request(`/api/hole-scores/${score.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ strokes }),
        });
      }
    }
    await request(`/api/rounds/${round.id}/complete`, { method: "POST" });
    return round;
  }

  it("returns this player's distribution and throws, plus the field's distribution and average", async () => {
    const { courseId, layoutId } = await seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [{ number: 1, par: 3 }],
    });
    const alice = await createPlayer("Alice");
    const bob = await createPlayer("Bob");

    // Alice plays hole 1 twice (birdie, then par); Bob plays it once (bogey).
    const firstRound = await playRoundWithStrokes(
      courseId,
      layoutId,
      [alice.id, bob.id],
      { [alice.id]: { 1: 2 }, [bob.id]: { 1: 4 } },
    );
    await playRoundWithStrokes(courseId, layoutId, [alice.id, bob.id], {
      [alice.id]: { 1: 3 },
      [bob.id]: {},
    });
    const holeId = firstRound.holes[0].id;

    const { breakdown } = await json(
      await request(`/api/players/${alice.id}/holes/${holeId}/breakdown`),
      holeBreakdownResponseSchema,
    );

    expect(breakdown.hole).toMatchObject({
      number: 1,
      par: 3,
      layoutId,
      layoutName: "Blue",
      courseName: "Maple Hill",
    });
    expect(breakdown.playerDistribution).toEqual({
      ace: 0,
      albatross: 0,
      eagle: 0,
      birdie: 1,
      par: 1,
      bogey: 0,
      doubleBogey: 0,
      worse: 0,
    });
    // The field is everyone by default: Alice's birdie + par, Bob's bogey.
    // Bob never touched hole 1 in his second round, and finishing no
    // longer locks in a default for untouched holes, so it stays excluded.
    expect(breakdown.fieldDistribution).toEqual({
      ace: 0,
      albatross: 0,
      eagle: 0,
      birdie: 1,
      par: 1,
      bogey: 1,
      doubleBogey: 0,
      worse: 0,
    });
    expect(breakdown.throws.map((t) => t.strokes).sort()).toEqual([2, 3]);
    expect(breakdown.playerAvgStrokes).toBe(2.5); // (2 + 3) / 2
    // Field average: Alice's 2 + 3, plus Bob's 4, across 3 throws = 3.
    expect(breakdown.fieldAvgStrokes).toBe(3);
  });

  it("restricts the field to the selected player ids", async () => {
    const { courseId, layoutId } = await seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [{ number: 1, par: 3 }],
    });
    const alice = await createPlayer("Alice");
    const bob = await createPlayer("Bob");
    const carol = await createPlayer("Carol");

    const round = await playRoundWithStrokes(
      courseId,
      layoutId,
      [alice.id, bob.id, carol.id],
      { [alice.id]: { 1: 2 }, [bob.id]: { 1: 4 }, [carol.id]: { 1: 5 } },
    );
    const holeId = round.holes[0].id;

    // Head-to-head: only Bob counts toward the field, excluding Carol.
    const { breakdown } = await json(
      await request(
        `/api/players/${alice.id}/holes/${holeId}/breakdown?fieldPlayerIds=${bob.id}`,
      ),
      holeBreakdownResponseSchema,
    );

    expect(breakdown.fieldAvgStrokes).toBe(4);
    expect(breakdown.fieldDistribution).toEqual({
      ace: 0,
      albatross: 0,
      eagle: 0,
      birdie: 0,
      par: 0,
      bogey: 1,
      doubleBogey: 0,
      worse: 0,
    });
  });

  it("returns an empty field when fieldPlayerIds is explicitly empty", async () => {
    const { courseId, layoutId } = await seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [{ number: 1, par: 3 }],
    });
    const alice = await createPlayer("Alice");
    const round = await playRoundWithStrokes(courseId, layoutId, [alice.id], {
      [alice.id]: { 1: 3 },
    });
    const holeId = round.holes[0].id;

    const { breakdown } = await json(
      await request(
        `/api/players/${alice.id}/holes/${holeId}/breakdown?fieldPlayerIds=`,
      ),
      holeBreakdownResponseSchema,
    );

    expect(breakdown.fieldAvgStrokes).toBeNull();
    expect(breakdown.fieldDistribution).toEqual({
      ace: 0,
      albatross: 0,
      eagle: 0,
      birdie: 0,
      par: 0,
      bogey: 0,
      doubleBogey: 0,
      worse: 0,
    });
    // The player's own distribution is unaffected by the field filter.
    expect(breakdown.playerDistribution.par).toBe(1);
  });

  it("excludes non-counting and in-progress rounds from both averages", async () => {
    const { courseId, layoutId } = await seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [{ number: 1, par: 3 }],
    });
    const alice = await createPlayer("Alice");
    const bob = await createPlayer("Bob");

    // Alice is the only player in this round — Bob has no legitimate
    // connection to the hole yet, so his own rounds below are the only
    // thing that could (incorrectly) show up in his breakdown.
    const round = await playRoundWithStrokes(courseId, layoutId, [alice.id], {
      [alice.id]: { 1: 3 },
    });
    const holeId = round.holes[0].id;

    // A non-counting round, and one still in progress — neither should
    // contribute to Bob's average or the field average.
    const nonCounting = await json(
      await request("/api/rounds", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId,
          layoutId,
          playerIds: [bob.id],
        }),
      }),
      roundDetailSchema,
    );
    const bobScoreNonCounting = nonCounting.scores.find(
      (s) => s.holeId === holeId,
    )!;
    await request(`/api/hole-scores/${bobScoreNonCounting.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ strokes: 6 }),
    });
    await request(`/api/rounds/${nonCounting.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ counting: false }),
    });
    await request(`/api/rounds/${nonCounting.id}/complete`, {
      method: "POST",
    });

    await request("/api/rounds", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ courseId, layoutId, playerIds: [bob.id] }),
    }); // Never completed.

    const { breakdown } = await json(
      await request(`/api/players/${bob.id}/holes/${holeId}/breakdown`),
      holeBreakdownResponseSchema,
    );
    expect(breakdown.throws).toEqual([]);
    expect(breakdown.playerAvgStrokes).toBeNull();
    // Only Alice's counting, completed, recorded throw (3) counts.
    expect(breakdown.fieldAvgStrokes).toBe(3);
  });

  it("excludes a score still marked unrecorded on an already-completed round", async () => {
    // Finishing a round no longer locks in par for holes nobody touched —
    // Bob never entered hole 1, so his row stays recorded = 0 even after
    // the round is completed and counting.
    const { courseId, layoutId } = await seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [{ number: 1, par: 3 }],
    });
    const alice = await createPlayer("Alice");
    const bob = await createPlayer("Bob");

    const round = await playRoundWithStrokes(
      courseId,
      layoutId,
      [alice.id, bob.id],
      { [alice.id]: { 1: 3 } },
    );
    const holeId = round.holes[0].id;

    const { breakdown } = await json(
      await request(`/api/players/${bob.id}/holes/${holeId}/breakdown`),
      holeBreakdownResponseSchema,
    );
    expect(breakdown.throws).toEqual([]);
    expect(breakdown.playerAvgStrokes).toBeNull();
    expect(breakdown.fieldAvgStrokes).toBe(3); // Only Alice's throw counts.
  });

  it("returns nulls and an empty throw list when the player has never played this hole", async () => {
    const { courseId, layoutId } = await seedCourse(env, {
      courseName: "Maple Hill",
      layoutName: "Blue",
      holes: [{ number: 1, par: 3 }],
    });
    const alice = await createPlayer("Alice");
    const bob = await createPlayer("Bob");
    const round = await playRoundWithStrokes(courseId, layoutId, [bob.id], {
      [bob.id]: { 1: 3 },
    });
    const holeId = round.holes[0].id;

    const { breakdown } = await json(
      await request(`/api/players/${alice.id}/holes/${holeId}/breakdown`),
      holeBreakdownResponseSchema,
    );
    expect(breakdown.throws).toEqual([]);
    expect(breakdown.playerAvgStrokes).toBeNull();
    expect(breakdown.fieldAvgStrokes).toBe(3); // Bob's throw still counts.
  });

  it("404s for a player that doesn't exist", async () => {
    const res = await request("/api/players/999/holes/1/breakdown");
    expect(res.status).toBe(404);
  });

  it("404s for a hole that doesn't exist", async () => {
    const alice = await createPlayer("Alice");
    const res = await request(`/api/players/${alice.id}/holes/999/breakdown`);
    expect(res.status).toBe(404);
  });
});

describe("stats filters on player endpoints", () => {
  beforeEach(async () => {
    await env.DB.exec("DELETE FROM hole_scores");
    await env.DB.exec("DELETE FROM round_players");
    await env.DB.exec("DELETE FROM rounds");
    await env.DB.exec("DELETE FROM holes");
    await env.DB.exec("DELETE FROM layouts");
    await env.DB.exec("DELETE FROM courses");
    await env.DB.exec("DELETE FROM device_link_codes");
    await env.DB.exec("DELETE FROM device_tokens");
    await env.DB.exec("DELETE FROM players");
    await env.DB.exec("DELETE FROM users");
  });

  async function createPlayer(name: string) {
    return json(
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      }),
      playerSchema,
    );
  }

  // Plays and completes a one-hole round for each player (strokes keyed by
  // player id), then stamps the round with the given temperature.
  async function playRoundAt(
    courseId: number,
    layoutId: number,
    strokesByPlayerId: Record<number, number>,
    temperatureCelsius: number,
  ) {
    const playerIds = Object.keys(strokesByPlayerId).map(Number);
    const round = await json(
      await request("/api/rounds", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId, layoutId, playerIds }),
      }),
      roundDetailSchema,
    );
    for (const score of round.scores) {
      await request(`/api/hole-scores/${score.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ strokes: strokesByPlayerId[score.playerId] }),
      });
    }
    await request(`/api/rounds/${round.id}/complete`, { method: "POST" });
    await env.DB.prepare(
      `UPDATE rounds SET temperature_celsius = ?, wind_speed_ms = 2,
              wind_direction_degrees = 180, weather_symbol_code = 'cloudy'
       WHERE id = ?`,
    )
      .bind(temperatureCelsius, round.id)
      .run();
    return round;
  }

  async function setUp() {
    const { courseId, layoutId } = await seedCourse(env, {
      holes: [{ number: 1, par: 3 }],
    });
    const alice = await createPlayer("Alice");
    const bob = await createPlayer("Bob");
    const cold = await playRoundAt(
      courseId,
      layoutId,
      { [alice.id]: 5, [bob.id]: 4 },
      -4,
    );
    const warm = await playRoundAt(
      courseId,
      layoutId,
      { [alice.id]: 2, [bob.id]: 3 },
      15,
    );
    return {
      courseId,
      layoutId,
      alice,
      bob,
      cold,
      warm,
      holeId: cold.holes[0].id,
    };
  }

  it("filters hole stats and the round count", async () => {
    const { layoutId, alice } = await setUp();
    const cold = await json(
      await request(
        `/api/players/${alice.id}/stats?layoutId=${layoutId}&tempMax=0`,
      ),
      holeStatsResponseSchema,
    );
    expect(cold.roundCount).toBe(1);
    expect(cold.holes[0]).toMatchObject({ timesPlayed: 1, avgStrokes: 5 });

    const all = await json(
      await request(`/api/players/${alice.id}/stats?layoutId=${layoutId}`),
      holeStatsResponseSchema,
    );
    expect(all.roundCount).toBe(2);
    expect(all.holes[0]).toMatchObject({ timesPlayed: 2, avgStrokes: 3.5 });
  });

  it("filters the score distribution, optionally to one layout", async () => {
    const { layoutId, alice } = await setUp();
    const other = await seedCourse(env, {
      courseName: "Elm Park",
      holes: [{ number: 1, par: 3 }],
    });
    await playRoundAt(other.courseId, other.layoutId, { [alice.id]: 3 }, 15);

    const warm = await json(
      await request(`/api/players/${alice.id}/score-distribution?tempMin=10`),
      scoreDistributionResponseSchema,
    );
    expect(warm.distribution).toMatchObject({
      birdie: 1,
      par: 1,
      doubleBogey: 0,
    });

    const warmOnLayout = await json(
      await request(
        `/api/players/${alice.id}/score-distribution?tempMin=10&layoutId=${layoutId}`,
      ),
      scoreDistributionResponseSchema,
    );
    expect(warmOnLayout.distribution).toMatchObject({ birdie: 1, par: 0 });
  });

  it("finds the personal best among filtered rounds only", async () => {
    const { alice } = await setUp();
    const { personalBests: overall } = await json(
      await request(`/api/players/${alice.id}/personal-bests`),
      personalBestsResponseSchema,
    );
    expect(overall[0].totalStrokes).toBe(2);

    const { personalBests: belowZero } = await json(
      await request(`/api/players/${alice.id}/personal-bests?tempMax=0`),
      personalBestsResponseSchema,
    );
    expect(belowZero[0].totalStrokes).toBe(5);

    const { personalBests: none } = await json(
      await request(`/api/players/${alice.id}/personal-bests?conditions=snow`),
      personalBestsResponseSchema,
    );
    expect(none).toEqual([]);
  });

  it("filters both the player's and the field's side of a hole breakdown", async () => {
    const { alice, holeId } = await setUp();
    const { breakdown } = await json(
      await request(
        `/api/players/${alice.id}/holes/${holeId}/breakdown?tempMax=0`,
      ),
      holeBreakdownResponseSchema,
    );
    expect(breakdown.throws.map((t) => t.strokes)).toEqual([5]);
    expect(breakdown.playerAvgStrokes).toBe(5);
    expect(breakdown.fieldAvgStrokes).toBe(4.5);
    expect(breakdown.fieldDistribution).toMatchObject({
      bogey: 1,
      doubleBogey: 1,
      par: 0,
    });
  });

  it("does not let filters change a round's own personal-best chip", async () => {
    const { warm } = await setUp();
    const detail = await json(
      await request(`/api/rounds/${warm.id}?tempMax=0`),
      roundDetailSchema,
    );
    expect(detail.personalBests?.every((pb) => pb.isBest)).toBe(true);
  });

  it.each([
    "stats?layoutId=1&tempMax=cold",
    "score-distribution?season=monsoon",
    "personal-bests?from=yesterday",
    "holes/1/breakdown?conditions=hail",
  ])("400s on an invalid filter: %s", async (path) => {
    const alice = await createPlayer("Alice");
    const res = await request(`/api/players/${alice.id}/${path}`);
    expect(res.status).toBe(400);
  });
});
