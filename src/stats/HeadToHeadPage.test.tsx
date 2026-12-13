import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HeadToHeadPage } from "./HeadToHeadPage";
import * as statsApi from "./api";
import * as playersApi from "../players/api";
import * as identityApi from "../identity/api";
import { IdentityProvider } from "../identity/IdentityContext";
import { InstallPromptProvider } from "../app/InstallPromptContext";
import type { HoleStat } from "../players/api";

vi.mock("./api");
vi.mock("../players/api");
vi.mock("../identity/api");

const emptyDistribution = {
  ace: 0,
  albatross: 0,
  eagle: 0,
  birdie: 0,
  par: 0,
  bogey: 0,
  doubleBogey: 0,
  worse: 0,
};

function hole(number: number, avgStrokes: number): HoleStat {
  return {
    holeId: number,
    number,
    par: 3,
    timesPlayed: 2,
    avgStrokes,
    bestStrokes: 2,
    worstStrokes: 5,
    avgPenalties: 0,
  };
}

function renderPage(path = "/stats/compare") {
  return render(
    <MemoryRouter
      initialEntries={[path]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <InstallPromptProvider>
        <IdentityProvider>
          <Routes>
            <Route path="/stats/compare" element={<HeadToHeadPage />} />
          </Routes>
        </IdentityProvider>
      </InstallPromptProvider>
    </MemoryRouter>,
  );
}

describe("HeadToHeadPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(identityApi.getCurrentUser).mockResolvedValue({
      user: { id: 9, createdAt: "", claimedPlayer: { id: 2, name: "Bob" } },
    });
    vi.mocked(statsApi.getStatsLayouts).mockResolvedValue({
      layouts: [
        {
          courseId: 1,
          courseName: "Maple Hill",
          layoutId: 10,
          layoutName: "Blue",
          roundCount: 4,
        },
      ],
    });
    vi.mocked(playersApi.listPlayers).mockResolvedValue({
      players: [
        {
          id: 1,
          name: "Alice",
          createdAt: "",
          roundCount: 4,
          claimedByUserId: null,
        },
        {
          id: 2,
          name: "Bob",
          createdAt: "",
          roundCount: 4,
          claimedByUserId: 9,
        },
      ],
    });
    // Side stats keyed off the arguments, so each side gets distinct numbers.
    vi.mocked(playersApi.getPlayerStats).mockImplementation(
      async (playerId, _layoutId, filters) => {
        const cold = filters?.tempMax === 0;
        return {
          roundCount: playerId === 2 ? 3 : 2,
          holes:
            playerId === 2
              ? [hole(1, cold ? 4 : 3), hole(2, 3.5)]
              : [hole(1, 3.5), hole(2, 3.5)],
        };
      },
    );
    vi.mocked(playersApi.getScoreDistribution).mockResolvedValue({
      distribution: { ...emptyDistribution, birdie: 1, par: 3 },
    });
    vi.mocked(statsApi.getHeadToHead).mockResolvedValue({
      totalPar: 6,
      record: { aWins: 2, bWins: 1, ties: 1 },
      rounds: [
        { roundId: 1, date: "2026-05-01 12:00:00", aStrokes: 6, bStrokes: 7 },
        { roundId: 2, date: "2026-05-02 12:00:00", aStrokes: 6, bStrokes: 7 },
        { roundId: 3, date: "2026-05-03 12:00:00", aStrokes: 8, bStrokes: 7 },
        { roundId: 4, date: "2026-05-04 12:00:00", aStrokes: 7, bStrokes: 7 },
      ],
    });
  });

  it("compares your own player against someone else, with the head-to-head record", async () => {
    renderPage("/stats/compare?season=summer");

    expect(
      await screen.findByText("Bob 2 – 1 Alice (1 tied)"),
    ).toBeInTheDocument();
    const filters = { seasons: ["summer"] };
    expect(statsApi.getHeadToHead).toHaveBeenCalledWith(2, 1, 10, filters);
    expect(playersApi.getPlayerStats).toHaveBeenCalledWith(2, 10, filters);
    expect(playersApi.getPlayerStats).toHaveBeenCalledWith(1, 10, filters);
    expect(playersApi.getScoreDistribution).toHaveBeenCalledWith(
      2,
      filters,
      10,
    );

    const perHole = screen.getByRole("table", { name: "Average per hole" });
    const [, hole1] = within(perHole).getAllByRole("row");
    const cells = within(hole1).getAllByRole("cell");
    expect(cells.map((cell) => cell.textContent)).toEqual([
      "1",
      "3",
      "3.0",
      "3.5",
      "-0.5",
    ]);
    expect(cells[2]).toHaveStyle({ fontWeight: 700 });
    expect(cells[3]).not.toHaveStyle({ fontWeight: 700 });
    // Expected score: Bob (0 + 0.5) vs Alice (0.5 + 0.5).
    expect(
      screen.getByText("Expected score vs par").closest("tr"),
    ).toHaveTextContent("+0.5+1.0");
  });

  it("compares one player against themselves under two sets of conditions", async () => {
    const user = userEvent.setup();
    renderPage("/stats/compare?season=winter");
    await screen.findByText(/Bob 2 – 1 Alice/);

    await user.click(screen.getByRole("button", { name: "vs myself" }));

    await waitFor(() =>
      expect(playersApi.getPlayerStats).toHaveBeenCalledWith(2, 10, {
        seasons: ["winter"],
        tempMax: 0,
      }),
    );
    expect(playersApi.getPlayerStats).toHaveBeenCalledWith(2, 10, {
      seasons: ["winter"],
      tempMin: 0,
    });
    expect(screen.getByText("Side A: < 0 °C")).toBeInTheDocument();
    expect(screen.getByText("Side B: ≥ 0 °C")).toBeInTheDocument();
    expect(screen.queryByText("Head-to-head record")).not.toBeInTheDocument();
    expect(
      await screen.findByText(
        "A = < 0 °C, B = ≥ 0 °C. Lower is better; the better average on each hole is in bold. Tap a hole to compare score spreads.",
      ),
    ).toBeInTheDocument();
  });

  it("changes a side's own conditions with its filter chips", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/Bob 2 – 1 Alice/);
    await user.click(screen.getByRole("button", { name: "vs myself" }));

    const sideB = screen.getByRole("toolbar", { name: "Side B conditions" });
    await user.click(within(sideB).getByRole("button", { name: "Conditions" }));
    await user.click(
      await screen.findByRole("menuitemcheckbox", { name: "Rain" }),
    );

    await waitFor(() =>
      expect(playersApi.getPlayerStats).toHaveBeenLastCalledWith(2, 10, {
        tempMin: 0,
        conditions: ["rain"],
      }),
    );
  });

  it("asks for two different players", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/Bob 2 – 1 Alice/);

    await user.click(screen.getByLabelText("Player B"));
    await user.click(await screen.findByRole("option", { name: "Bob" }));

    expect(
      await screen.findByText(/Pick two different players/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Head-to-head record")).not.toBeInTheDocument();
  });

  describe("per-hole score spread", () => {
    function aBreakdown(playerId: number, birdies: number, pars: number) {
      return {
        breakdown: {
          hole: {
            id: 1,
            number: 1,
            par: 3,
            distanceMeters: null,
            layoutId: 10,
            layoutName: "Blue",
            courseName: "Maple Hill",
          },
          playerDistribution: {
            ...emptyDistribution,
            birdie: birdies,
            par: pars,
          },
          fieldDistribution: emptyDistribution,
          throws: [],
          playerAvgStrokes: playerId,
          fieldAvgStrokes: null,
        },
      };
    }

    beforeEach(() => {
      vi.mocked(playersApi.getHoleBreakdown).mockImplementation(
        async (playerId, _holeId, _field, filters) =>
          playerId === 2 && filters?.tempMax === 0
            ? aBreakdown(2, 0, 2)
            : playerId === 2
              ? aBreakdown(2, 1, 1)
              : aBreakdown(1, 1, 3),
      );
    });

    it("expands a hole to compare both players' spread, once per hole", async () => {
      const user = userEvent.setup();
      renderPage("/stats/compare?season=summer");
      await screen.findByText(/Bob 2 – 1 Alice/);

      const hole1 = screen.getByRole("button", { name: "Hole 1" });
      await user.click(hole1);

      expect(hole1).toHaveAttribute("aria-expanded", "true");
      expect(
        await screen.findByLabelText("Birdie, A: 50% (1)"),
      ).toBeInTheDocument();
      expect(screen.getByLabelText("Birdie, B: 25% (1)")).toBeInTheDocument();
      const filters = { seasons: ["summer"] };
      expect(playersApi.getHoleBreakdown).toHaveBeenCalledWith(
        1,
        1,
        [],
        filters,
      );
      expect(playersApi.getHoleBreakdown).toHaveBeenCalledWith(
        2,
        1,
        [],
        filters,
      );
      expect(screen.getByRole("link", { name: "A: Bob" })).toHaveAttribute(
        "href",
        "/stats/players/2/holes/1?season=summer",
      );
      expect(screen.getByRole("link", { name: "B: Alice" })).toHaveAttribute(
        "href",
        "/stats/players/1/holes/1?season=summer",
      );

      // Collapsing and re-opening uses what was already loaded.
      await user.click(hole1);
      await user.click(hole1);
      expect(
        await screen.findByLabelText("Birdie, A: 50% (1)"),
      ).toBeInTheDocument();
      expect(playersApi.getHoleBreakdown).toHaveBeenCalledTimes(2);
    });

    it("uses each side's own conditions in vs myself mode, and reloads when they change", async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByText(/Bob 2 – 1 Alice/);
      await user.click(screen.getByRole("button", { name: "vs myself" }));
      await screen.findByText(/A = < 0 °C/);

      await user.click(screen.getByRole("button", { name: "Hole 1" }));

      expect(
        await screen.findByLabelText("Par, A: 100% (2)"),
      ).toBeInTheDocument();
      expect(screen.getByLabelText("Par, B: 50% (1)")).toBeInTheDocument();
      expect(playersApi.getHoleBreakdown).toHaveBeenCalledWith(2, 1, [], {
        tempMax: 0,
      });
      expect(playersApi.getHoleBreakdown).toHaveBeenCalledWith(2, 1, [], {
        tempMin: 0,
      });

      const sideB = screen.getByRole("toolbar", { name: "Side B conditions" });
      await user.click(
        within(sideB).getByRole("button", { name: "Conditions" }),
      );
      await user.click(
        await screen.findByRole("menuitemcheckbox", { name: "Rain" }),
      );

      await waitFor(() =>
        expect(playersApi.getHoleBreakdown).toHaveBeenCalledWith(2, 1, [], {
          tempMin: 0,
          conditions: ["rain"],
        }),
      );
      await user.keyboard("{Escape}");
      expect(screen.getByRole("button", { name: "Hole 1" })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
    });
  });
});
