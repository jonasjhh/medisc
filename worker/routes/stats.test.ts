import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../index";
import { seedCourse } from "../test/seed";
import { playerSchema } from "../../shared/contracts/players";
import { roundDetailSchema } from "../../shared/contracts/rounds";
import {
  headToHeadResponseSchema,
  layoutHoleStatsResponseSchema,
  statsLayoutsResponseSchema,
} from "../../shared/contracts/stats";

async function request(path: string, init?: RequestInit): Promise<Response> {
  return app.request(path, init, env);
}

async function createPlayer(name: string) {
  return playerSchema.parse(
    await (
      await request("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      })
    ).json(),
  );
}

// Plays a round where strokes[playerId][holeNumber] is entered (holes left
// out stay unrecorded), stamps its date/temperature, and completes it
// unless told otherwise.
async function playRound(
  courseId: number,
  layoutId: number,
  strokes: Record<number, Record<number, number>>,
  options: {
    createdAt?: string;
    temperature?: number;
    complete?: boolean;
    counting?: boolean;
  } = {},
) {
  const playerIds = Object.keys(strokes).map(Number);
  const round = roundDetailSchema.parse(
    await (
      await request("/api/rounds", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId, layoutId, playerIds }),
      })
    ).json(),
  );
  for (const score of round.scores) {
    const hole = round.holes.find((h) => h.id === score.holeId)!;
    const value = strokes[score.playerId][hole.number];
    if (value === undefined) continue;
    await request(`/api/hole-scores/${score.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ strokes: value }),
    });
  }
  await env.DB.prepare(
    `UPDATE rounds SET created_at = ?, temperature_celsius = ?, counting = ?
     WHERE id = ?`,
  )
    .bind(
      options.createdAt ?? "2026-06-01 12:00:00",
      options.temperature ?? null,
      options.counting === false ? 0 : 1,
      round.id,
    )
    .run();
  if (options.complete !== false) {
    await request(`/api/rounds/${round.id}/complete`, { method: "POST" });
  }
  return round;
}

describe("stats API", () => {
  beforeEach(async () => {
    await env.DB.exec("DELETE FROM hole_scores");
    await env.DB.exec("DELETE FROM round_players");
    await env.DB.exec("DELETE FROM rounds");
    await env.DB.exec("DELETE FROM holes");
    await env.DB.exec("DELETE FROM layouts");
    await env.DB.exec("DELETE FROM courses");
    await env.DB.exec("DELETE FROM players");
  });

  async function setUpLayout(name = "Maple Hill") {
    return seedCourse(env, {
      courseName: name,
      holes: [
        { number: 1, par: 3, distanceMeters: 60 },
        { number: 2, par: 4, distanceMeters: 110 },
        { number: 3, par: 3 },
      ],
    });
  }

  async function holeStats(layoutId: number, query = "") {
    const res = await request(`/api/stats/layouts/${layoutId}/holes${query}`);
    expect(res.status).toBe(200);
    return layoutHoleStatsResponseSchema.parse(await res.json());
  }

  it("lists layouts with finished, counting rounds, most recently played first", async () => {
    const maple = await setUpLayout("Maple Hill");
    const elm = await setUpLayout("Elm Park");
    const pine = await setUpLayout("Pine Valley");
    const alice = await createPlayer("Alice");
    await playRound(
      maple.courseId,
      maple.layoutId,
      { [alice.id]: { 1: 3 } },
      { createdAt: "2026-05-01 12:00:00" },
    );
    await playRound(
      maple.courseId,
      maple.layoutId,
      { [alice.id]: { 1: 3 } },
      { createdAt: "2026-05-02 12:00:00" },
    );
    await playRound(
      elm.courseId,
      elm.layoutId,
      { [alice.id]: { 1: 3 } },
      { createdAt: "2026-07-01 12:00:00" },
    );
    await playRound(
      pine.courseId,
      pine.layoutId,
      { [alice.id]: { 1: 3 } },
      { complete: false },
    );

    const { layouts } = statsLayoutsResponseSchema.parse(
      await (await request("/api/stats/layouts")).json(),
    );
    expect(layouts).toEqual([
      expect.objectContaining({ courseName: "Elm Park", roundCount: 1 }),
      expect.objectContaining({ courseName: "Maple Hill", roundCount: 2 }),
    ]);
  });

  it("aggregates every player's recorded throws per hole, with rates and a difficulty rank", async () => {
    const { courseId, layoutId } = await setUpLayout();
    const alice = await createPlayer("Alice");
    const bob = await createPlayer("Bob");
    await playRound(courseId, layoutId, {
      [alice.id]: { 1: 2, 2: 4 },
      [bob.id]: { 1: 4, 2: 6 },
    });
    await playRound(courseId, layoutId, { [alice.id]: { 1: 3, 2: 5 } });

    const { roundCount, holes } = await holeStats(layoutId);
    expect(roundCount).toBe(2);
    expect(holes[0]).toMatchObject({
      number: 1,
      par: 3,
      distanceMeters: 60,
      throws: 3,
      avgStrokes: 3,
      avgVsPar: 0,
      birdieOrBetterRate: 1 / 3,
      bogeyOrWorseRate: 1 / 3,
      difficultyRank: 2,
      distribution: expect.objectContaining({ birdie: 1, par: 1, bogey: 1 }),
    });
    expect(holes[1]).toMatchObject({
      number: 2,
      avgVsPar: 1,
      difficultyRank: 1,
    });
    // Hole 3 was never scored: listed, but with no stats or rank.
    expect(holes[2]).toMatchObject({
      number: 3,
      throws: 0,
      avgStrokes: null,
      avgVsPar: null,
      birdieOrBetterRate: null,
      difficultyRank: null,
    });
  });

  it("gives equally hard holes the same rank", async () => {
    const { courseId, layoutId } = await setUpLayout();
    const alice = await createPlayer("Alice");
    await playRound(courseId, layoutId, { [alice.id]: { 1: 4, 2: 5, 3: 3 } });

    const { holes } = await holeStats(layoutId);
    expect(holes.map((h) => h.difficultyRank)).toEqual([1, 1, 3]);
  });

  it("ignores unrecorded scores and unfinished or non-counting rounds", async () => {
    const { courseId, layoutId } = await setUpLayout();
    const alice = await createPlayer("Alice");
    await playRound(courseId, layoutId, { [alice.id]: { 1: 3 } });
    await playRound(
      courseId,
      layoutId,
      { [alice.id]: { 1: 9 } },
      { complete: false },
    );
    await playRound(
      courseId,
      layoutId,
      { [alice.id]: { 1: 9 } },
      { counting: false },
    );

    const { roundCount, holes } = await holeStats(layoutId);
    expect(roundCount).toBe(1);
    expect(holes[0]).toMatchObject({ throws: 1, avgStrokes: 3 });
    expect(holes[1].throws).toBe(0);
  });

  it("narrows to selected players and applies stats filters", async () => {
    const { courseId, layoutId } = await setUpLayout();
    const alice = await createPlayer("Alice");
    const bob = await createPlayer("Bob");
    await playRound(
      courseId,
      layoutId,
      { [alice.id]: { 1: 2 }, [bob.id]: { 1: 5 } },
      { temperature: -3 },
    );
    await playRound(
      courseId,
      layoutId,
      { [alice.id]: { 1: 3 } },
      { temperature: 12 },
    );

    const bobOnly = await holeStats(layoutId, `?playerIds=${bob.id}`);
    expect(bobOnly.holes[0]).toMatchObject({ throws: 1, avgStrokes: 5 });
    expect(bobOnly.roundCount).toBe(1);

    const cold = await holeStats(layoutId, "?tempMax=0");
    expect(cold.holes[0]).toMatchObject({ throws: 2, avgStrokes: 3.5 });

    const warmAlice = await holeStats(
      layoutId,
      `?tempMin=0&playerIds=${alice.id}`,
    );
    expect(warmAlice.holes[0]).toMatchObject({ throws: 1, avgStrokes: 3 });
  });

  it("400s on invalid filters and 404s on an unknown layout", async () => {
    const { layoutId } = await setUpLayout();
    expect(
      (await request(`/api/stats/layouts/${layoutId}/holes?windMin=x`)).status,
    ).toBe(400);
    expect((await request("/api/stats/layouts/99999/holes")).status).toBe(404);
  });

  describe("head to head", () => {
    async function headToHead(query: string) {
      const res = await request(`/api/stats/head-to-head?${query}`);
      expect(res.status).toBe(200);
      return headToHeadResponseSchema.parse(await res.json());
    }

    it("counts wins, losses and ties from fully recorded rounds played together", async () => {
      const { courseId, layoutId } = await setUpLayout();
      const alice = await createPlayer("Alice");
      const bob = await createPlayer("Bob");
      const full = (a: number, b: number, c: number) => ({ 1: a, 2: b, 3: c });
      const win = await playRound(
        courseId,
        layoutId,
        { [alice.id]: full(3, 4, 3), [bob.id]: full(3, 5, 3) },
        { createdAt: "2026-05-01 12:00:00", temperature: -2 },
      );
      await playRound(
        courseId,
        layoutId,
        { [alice.id]: full(4, 4, 3), [bob.id]: full(3, 4, 3) },
        { createdAt: "2026-05-02 12:00:00", temperature: 8 },
      );
      const tie = await playRound(
        courseId,
        layoutId,
        { [alice.id]: full(3, 4, 3), [bob.id]: full(3, 4, 3) },
        { createdAt: "2026-05-03 12:00:00", temperature: 8 },
      );
      // Bob skipped a hole, and Alice played one alone: neither counts.
      await playRound(courseId, layoutId, {
        [alice.id]: full(2, 3, 2),
        [bob.id]: { 1: 9, 2: 9 },
      });
      await playRound(courseId, layoutId, { [alice.id]: full(2, 2, 2) });

      const result = await headToHead(
        `playerA=${alice.id}&playerB=${bob.id}&layoutId=${layoutId}`,
      );
      expect(result.totalPar).toBe(10);
      expect(result.record).toEqual({ aWins: 1, bWins: 1, ties: 1 });
      expect(result.rounds.map((r) => r.roundId)).toEqual([
        tie.id,
        expect.any(Number),
        win.id,
      ]);
      expect(result.rounds[2]).toMatchObject({ aStrokes: 10, bStrokes: 11 });

      const cold = await headToHead(
        `playerA=${alice.id}&playerB=${bob.id}&layoutId=${layoutId}&tempMax=0`,
      );
      expect(cold.record).toEqual({ aWins: 1, bWins: 0, ties: 0 });
    });

    it("validates its parameters", async () => {
      const { layoutId } = await setUpLayout();
      const alice = await createPlayer("Alice");
      const bob = await createPlayer("Bob");
      expect(
        (
          await request(
            `/api/stats/head-to-head?playerA=${alice.id}&layoutId=${layoutId}`,
          )
        ).status,
      ).toBe(400);
      expect(
        (
          await request(
            `/api/stats/head-to-head?playerA=${alice.id}&playerB=${alice.id}&layoutId=${layoutId}`,
          )
        ).status,
      ).toBe(400);
      expect(
        (
          await request(
            `/api/stats/head-to-head?playerA=${alice.id}&playerB=${bob.id}&layoutId=${layoutId}&season=x`,
          )
        ).status,
      ).toBe(400);
      expect(
        (
          await request(
            `/api/stats/head-to-head?playerA=${alice.id}&playerB=${bob.id}&layoutId=99999`,
          )
        ).status,
      ).toBe(404);
    });
  });
});
