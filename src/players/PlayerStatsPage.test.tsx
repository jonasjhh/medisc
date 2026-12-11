import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PlayerStatsPage } from "./PlayerStatsPage";
import * as playersApi from "./api";
import { IdentityProvider } from "../identity/IdentityContext";
import * as identityApi from "../identity/api";
import { InstallPromptProvider } from "../app/InstallPromptContext";
import { StatsShell } from "../stats/StatsShell";

vi.mock("./api");
vi.mock("../identity/api");

function renderPage(initialPath = "/stats/players/1") {
  return render(
    <MemoryRouter
      initialEntries={[initialPath]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <InstallPromptProvider>
        <IdentityProvider>
          <Routes>
            <Route path="/stats" element={<StatsShell />}>
              <Route path="players/:playerId" element={<PlayerStatsPage />} />
            </Route>
          </Routes>
        </IdentityProvider>
      </InstallPromptProvider>
    </MemoryRouter>,
  );
}

describe("PlayerStatsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(identityApi.getCurrentUser).mockResolvedValue({ user: null });
    vi.mocked(playersApi.listPlayers).mockResolvedValue({
      players: [
        {
          id: 1,
          name: "Alice",
          createdAt: "",
          roundCount: 1,
          claimedByUserId: null,
        },
      ],
    });
    vi.mocked(playersApi.getScoreDistribution).mockResolvedValue({
      distribution: {
        ace: 0,
        albatross: 0,
        eagle: 0,
        birdie: 0,
        par: 0,
        bogey: 0,
        doubleBogey: 0,
        worse: 0,
      },
    });
    vi.mocked(playersApi.getPersonalBests).mockResolvedValue({
      personalBests: [],
    });
  });

  it("shows an empty state when the player has no completed rounds", async () => {
    vi.mocked(playersApi.getPlayerLayouts).mockResolvedValue({ layouts: [] });

    renderPage();

    expect(await screen.findByText("Alice")).toBeInTheDocument();
    expect(
      await screen.findByText(/no completed rounds yet/i),
    ).toBeInTheDocument();
  });

  it("hides the personal bests section when there are none", async () => {
    vi.mocked(playersApi.getPlayerLayouts).mockResolvedValue({ layouts: [] });

    renderPage();

    await screen.findByText("Alice");
    expect(screen.queryByText("Personal bests")).not.toBeInTheDocument();
  });

  it("shows a personal best with a link to the round it was set in", async () => {
    vi.mocked(playersApi.getPlayerLayouts).mockResolvedValue({ layouts: [] });
    vi.mocked(playersApi.getPersonalBests).mockResolvedValue({
      personalBests: [
        {
          courseId: 1,
          courseName: "Maple Hill",
          layoutId: 10,
          layoutName: "Blue",
          roundId: 42,
          achievedAt: "2026-01-10 12:00:00",
          totalStrokes: 54,
          totalPar: 57,
        },
      ],
    });

    renderPage();

    await screen.findByText("Personal bests");
    expect(screen.getByText("Maple Hill — Blue")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /54 \(-3\)/ });
    expect(link).toHaveAttribute("href", "/rounds/42");
  });

  it("hides the throw distribution section when no counting throws exist", async () => {
    vi.mocked(playersApi.getPlayerLayouts).mockResolvedValue({ layouts: [] });

    renderPage();

    await screen.findByText("Alice");
    expect(screen.queryByText("Throw distribution")).not.toBeInTheDocument();
  });

  it("shows the throw distribution section with counts by outcome", async () => {
    vi.mocked(playersApi.getPlayerLayouts).mockResolvedValue({ layouts: [] });
    vi.mocked(playersApi.getScoreDistribution).mockResolvedValue({
      distribution: {
        ace: 1,
        albatross: 0,
        eagle: 0,
        birdie: 3,
        par: 10,
        bogey: 4,
        doubleBogey: 1,
        worse: 0,
      },
    });

    renderPage();

    expect(await screen.findByText("Throw distribution")).toBeInTheDocument();
    expect(screen.getByText("19 counting throws recorded")).toBeInTheDocument();
    expect(screen.getByText("Ace")).toBeInTheDocument();
    expect(screen.getByText("Birdie")).toBeInTheDocument();
    expect(screen.getByText("Double bogey")).toBeInTheDocument();
    expect(screen.getByText("Triple bogey+")).toBeInTheDocument();
  });

  it("shows a Guest pill for an unclaimed player", async () => {
    vi.mocked(playersApi.getPlayerLayouts).mockResolvedValue({ layouts: [] });

    renderPage();

    await screen.findByText("Alice");
    expect(await screen.findByText("Guest")).toBeInTheDocument();
  });

  it("shows a Claimed pill for a player claimed by someone else", async () => {
    vi.mocked(identityApi.getCurrentUser).mockResolvedValue({
      user: { id: 1, createdAt: "", claimedPlayer: null },
    });
    vi.mocked(playersApi.listPlayers).mockResolvedValue({
      players: [
        {
          id: 1,
          name: "Alice",
          createdAt: "",
          roundCount: 1,
          claimedByUserId: 5,
        },
      ],
    });
    vi.mocked(playersApi.getPlayerLayouts).mockResolvedValue({ layouts: [] });

    renderPage();

    await screen.findByText("Alice");
    expect(await screen.findByText("Claimed")).toBeInTheDocument();
  });

  it("shows a You pill for the current user's claimed player", async () => {
    vi.mocked(identityApi.getCurrentUser).mockResolvedValue({
      user: { id: 5, createdAt: "", claimedPlayer: { id: 1, name: "Alice" } },
    });
    vi.mocked(playersApi.listPlayers).mockResolvedValue({
      players: [
        {
          id: 1,
          name: "Alice",
          createdAt: "",
          roundCount: 1,
          claimedByUserId: 5,
        },
      ],
    });
    vi.mocked(playersApi.getPlayerLayouts).mockResolvedValue({ layouts: [] });

    renderPage();

    await screen.findByText("Alice");
    expect(await screen.findByText("You")).toBeInTheDocument();
  });

  it("shows hole stats for the selected layout", async () => {
    vi.mocked(playersApi.getPlayerLayouts).mockResolvedValue({
      layouts: [
        {
          courseId: 1,
          courseName: "Maple Hill",
          layoutId: 10,
          layoutName: "Blue",
        },
      ],
    });
    vi.mocked(playersApi.getPlayerStats).mockResolvedValue({
      roundCount: 2,
      holes: [
        {
          holeId: 100,
          number: 1,
          par: 3,
          timesPlayed: 2,
          avgStrokes: 3.5,
          bestStrokes: 3,
          worstStrokes: 4,
          avgPenalties: 0,
        },
      ],
    });

    renderPage();

    expect(await screen.findByText("Maple Hill — Blue")).toBeInTheDocument();
    expect(playersApi.getPlayerStats).toHaveBeenCalledWith(1, 10, {});
    expect(await screen.findByText("3.5")).toBeInTheDocument();
    expect(
      screen.getByText("Based on 2 rounds on this layout."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "1" })).toHaveAttribute(
      "href",
      "/stats/players/1/holes/100",
    );
  });

  it("switches layouts and refetches stats", async () => {
    vi.mocked(playersApi.getPlayerLayouts).mockResolvedValue({
      layouts: [
        {
          courseId: 1,
          courseName: "Maple Hill",
          layoutId: 10,
          layoutName: "Blue",
        },
        {
          courseId: 2,
          courseName: "Pine Valley",
          layoutId: 20,
          layoutName: "Red",
        },
      ],
    });
    vi.mocked(playersApi.getPlayerStats).mockResolvedValue({
      roundCount: 0,
      holes: [],
    });
    const user = userEvent.setup();

    renderPage();

    await screen.findByText("Alice");
    await user.click(screen.getByLabelText("Course & layout"));
    await user.click(
      await screen.findByRole("option", { name: "Pine Valley — Red" }),
    );

    expect(playersApi.getPlayerStats).toHaveBeenLastCalledWith(1, 20, {});
  });

  it("applies filters from the URL to every request and keeps them on hole links", async () => {
    vi.mocked(playersApi.getPlayerLayouts).mockResolvedValue({
      layouts: [
        {
          courseId: 1,
          courseName: "Maple Hill",
          layoutId: 10,
          layoutName: "Blue",
        },
      ],
    });
    vi.mocked(playersApi.getPlayerStats).mockResolvedValue({
      roundCount: 1,
      holes: [
        {
          holeId: 100,
          number: 1,
          par: 3,
          timesPlayed: 1,
          avgStrokes: 4,
          bestStrokes: 4,
          worstStrokes: 4,
          avgPenalties: 0,
        },
      ],
    });

    renderPage("/stats/players/1?tempMax=0&conditions=snow");

    expect(
      await screen.findByText("Based on 1 round on this layout."),
    ).toBeInTheDocument();
    const filters = { tempMax: 0, conditions: ["snow"] };
    expect(playersApi.getPlayerStats).toHaveBeenCalledWith(1, 10, filters);
    expect(playersApi.getScoreDistribution).toHaveBeenCalledWith(1, filters);
    expect(playersApi.getPersonalBests).toHaveBeenCalledWith(1, filters);
    expect(screen.getByRole("link", { name: "1" })).toHaveAttribute(
      "href",
      "/stats/players/1/holes/100?tempMax=0&conditions=snow",
    );
    expect(
      screen.getByRole("button", { name: "Temperature: < 0 °C" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Rounds without recorded weather are left out."),
    ).toBeInTheDocument();
  });

  it("refetches with a filter picked from the filter bar, and resets it", async () => {
    vi.mocked(playersApi.getPlayerLayouts).mockResolvedValue({
      layouts: [
        {
          courseId: 1,
          courseName: "Maple Hill",
          layoutId: 10,
          layoutName: "Blue",
        },
      ],
    });
    vi.mocked(playersApi.getPlayerStats).mockResolvedValue({
      roundCount: 0,
      holes: [],
    });
    const user = userEvent.setup();

    renderPage();

    await screen.findByText("Maple Hill — Blue");
    await user.click(screen.getByRole("button", { name: "Wind" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Windy (6 m/s and above)" }),
    );

    expect(playersApi.getPlayerStats).toHaveBeenLastCalledWith(1, 10, {
      windMin: 6,
    });
    expect(
      await screen.findByText("No rounds on this layout match the filters."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(playersApi.getPlayerStats).toHaveBeenLastCalledWith(1, 10, {});
  });
});
