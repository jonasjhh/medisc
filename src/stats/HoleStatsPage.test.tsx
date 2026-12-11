import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HoleStatsPage } from "./HoleStatsPage";
import * as statsApi from "./api";
import * as playersApi from "../players/api";
import type { LayoutHoleStat } from "./api";

vi.mock("./api");
vi.mock("../players/api");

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

function aHole(overrides: Partial<LayoutHoleStat>): LayoutHoleStat {
  return {
    holeId: 1,
    number: 1,
    par: 3,
    distanceMeters: 60,
    throws: 4,
    avgStrokes: 3,
    avgVsPar: 0,
    birdieOrBetterRate: 0.25,
    bogeyOrWorseRate: 0.25,
    difficultyRank: 2,
    distribution: { ...emptyDistribution, birdie: 1, par: 2, bogey: 1 },
    ...overrides,
  };
}

let currentSearch = "";
function LocationProbe() {
  currentSearch = useLocation().search;
  return null;
}

function renderPage(path = "/stats/holes") {
  return render(
    <MemoryRouter
      initialEntries={[path]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <Routes>
        <Route
          path="/stats/holes"
          element={
            <>
              <HoleStatsPage />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

function bodyRows() {
  const [, body] = screen.getAllByRole("rowgroup");
  return within(body)
    .getAllByRole("row")
    .filter((row) => within(row).queryAllByRole("cell").length === 7);
}

describe("HoleStatsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(statsApi.getStatsLayouts).mockResolvedValue({
      layouts: [
        {
          courseId: 1,
          courseName: "Maple Hill",
          layoutId: 10,
          layoutName: "Blue",
          roundCount: 3,
        },
        {
          courseId: 2,
          courseName: "Pine Valley",
          layoutId: 20,
          layoutName: "Red",
          roundCount: 1,
        },
      ],
    });
    vi.mocked(playersApi.listPlayers).mockResolvedValue({
      players: [
        {
          id: 1,
          name: "Alice",
          createdAt: "",
          roundCount: 3,
          claimedByUserId: null,
        },
        {
          id: 2,
          name: "Bob",
          createdAt: "",
          roundCount: 1,
          claimedByUserId: null,
        },
      ],
    });
    vi.mocked(statsApi.getLayoutHoleStats).mockResolvedValue({
      roundCount: 3,
      holes: [
        aHole({}),
        aHole({
          holeId: 2,
          number: 2,
          par: 4,
          avgStrokes: 4.6,
          avgVsPar: 0.6,
          birdieOrBetterRate: 0,
          bogeyOrWorseRate: 0.5,
          difficultyRank: 1,
        }),
        aHole({
          holeId: 3,
          number: 3,
          throws: 0,
          avgStrokes: null,
          avgVsPar: null,
          birdieOrBetterRate: null,
          bogeyOrWorseRate: null,
          difficultyRank: null,
          distribution: emptyDistribution,
        }),
      ],
    });
  });

  it("shows every hole of the most recently played layout", async () => {
    renderPage();

    expect(
      await screen.findByText(
        "Based on 3 rounds. Tap a hole for its score spread.",
      ),
    ).toBeInTheDocument();
    expect(statsApi.getLayoutHoleStats).toHaveBeenCalledWith(10, {}, []);
    const rows = bodyRows();
    expect(
      within(rows[0])
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["1", "3", "3.0", "E", "25%", "25%", "2"]);
    expect(
      within(rows[1])
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["2", "4", "4.6", "+0.6", "0%", "50%", "1"]);
    expect(
      within(rows[2])
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["3", "3", "—", "—", "—", "—", "—"]);
  });

  it("uses URL filters and remembers the chosen layout in the URL", async () => {
    const user = userEvent.setup();
    renderPage("/stats/holes?season=winter");

    await screen.findByText(/Based on 3 rounds/);
    expect(statsApi.getLayoutHoleStats).toHaveBeenCalledWith(
      10,
      { seasons: ["winter"] },
      [],
    );

    await user.click(screen.getByLabelText("Course & layout"));
    await user.click(
      await screen.findByRole("option", { name: "Pine Valley — Red" }),
    );

    expect(statsApi.getLayoutHoleStats).toHaveBeenLastCalledWith(
      20,
      { seasons: ["winter"] },
      [],
    );
    expect(currentSearch).toBe("?season=winter&layout=20");
  });

  it("orders holes hardest first, leaving unplayed holes last", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/Based on 3 rounds/);

    await user.click(screen.getByRole("button", { name: "Hardest" }));

    expect(
      bodyRows().map((row) => within(row).getAllByRole("cell")[0].textContent),
    ).toEqual(["2", "1", "3"]);
  });

  it("expands a hole to show its score spread", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/Based on 3 rounds/);

    const hole1 = screen.getByRole("button", { name: "Hole 1" });
    expect(hole1).toHaveAttribute("aria-expanded", "false");
    await user.click(hole1);

    expect(hole1).toHaveAttribute("aria-expanded", "true");
    expect(
      await screen.findByText("Hole 1 · par 3 · 60 m"),
    ).toBeInTheDocument();
    expect(screen.getByText("4 counting throws recorded")).toBeInTheDocument();
  });

  it("narrows the numbers to the selected players", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/Based on 3 rounds/);

    await user.click(screen.getByLabelText("Players"));
    await user.click(await screen.findByRole("option", { name: "Bob" }));

    expect(statsApi.getLayoutHoleStats).toHaveBeenLastCalledWith(10, {}, [2]);
  });
});
