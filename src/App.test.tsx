import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { ThemeModeProvider } from "./app/ThemeModeContext";
import { InstallPromptProvider } from "./app/InstallPromptContext";
import { IdentityProvider } from "./identity/IdentityContext";
import * as identityApi from "./identity/api";
import * as playersApi from "./players/api";
import * as statsApi from "./stats/api";

vi.mock("./identity/api");
vi.mock("./players/api");
vi.mock("./stats/api");

function dispatchBeforeInstallPrompt() {
  const event = new Event("beforeinstallprompt", {
    cancelable: true,
  }) as Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: string; platform: string }>;
  };
  event.prompt = vi.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome: "accepted", platform: "web" });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

function renderApp() {
  return render(
    <ThemeModeProvider>
      <InstallPromptProvider>
        <IdentityProvider>
          <App />
        </IdentityProvider>
      </InstallPromptProvider>
    </ThemeModeProvider>,
  );
}

describe("App", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(identityApi.getCurrentUser).mockResolvedValue({ user: null });
  });

  it("renders the home route", async () => {
    renderApp();
    expect(
      await screen.findByRole("heading", { name: /medisc/i }),
    ).toBeInTheDocument();
  });

  it("lets you switch the theme mode", async () => {
    localStorage.setItem("medisc-welcome-dismissed", "1");
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole("heading", { name: /medisc/i });

    await user.click(screen.getByRole("button", { name: /theme mode/i }));
    await user.click(await screen.findByRole("menuitem", { name: /dark/i }));

    expect(localStorage.getItem("medisc-theme-mode")).toBe("dark");
  });

  it("shows the onboarding modal when no user exists yet", async () => {
    renderApp();
    expect(
      await screen.findByRole("heading", { name: /set up your profile/i }),
    ).toBeInTheDocument();
  });

  it("does not show the onboarding modal once dismissed", async () => {
    localStorage.setItem("medisc-welcome-dismissed", "1");
    renderApp();
    await screen.findByRole("heading", { name: /medisc/i });
    expect(
      screen.queryByRole("heading", { name: /set up your profile/i }),
    ).not.toBeInTheDocument();
  });

  it("does not show the onboarding modal when a user already exists", async () => {
    vi.mocked(identityApi.getCurrentUser).mockResolvedValue({
      user: { id: 1, createdAt: "", claimedPlayer: null },
    });
    renderApp();
    await screen.findByRole("heading", { name: /medisc/i });
    expect(
      screen.queryByRole("heading", { name: /set up your profile/i }),
    ).not.toBeInTheDocument();
  });

  it("opens onboarding from the theme menu when no user exists yet", async () => {
    localStorage.setItem("medisc-welcome-dismissed", "1");
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole("heading", { name: /medisc/i });

    await user.click(screen.getByRole("button", { name: /theme mode/i }));
    await user.click(
      await screen.findByRole("menuitem", { name: /set up profile/i }),
    );

    expect(
      await screen.findByRole("heading", { name: /set up your profile/i }),
    ).toBeInTheDocument();
  });

  it("opens the claim step from the theme menu when a user exists without a claimed player", async () => {
    vi.mocked(identityApi.getCurrentUser).mockResolvedValue({
      user: { id: 1, createdAt: "", claimedPlayer: null },
    });
    vi.mocked(playersApi.listPlayers).mockResolvedValue({ players: [] });
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole("heading", { name: /medisc/i });

    await user.click(screen.getByRole("button", { name: /theme mode/i }));
    await user.click(
      await screen.findByRole("menuitem", { name: /claim a guest profile/i }),
    );

    expect(await screen.findByText("Is one of these you?")).toBeInTheDocument();
  });

  it("opens the unclaim dialog from the theme menu when a player is claimed", async () => {
    vi.mocked(identityApi.getCurrentUser).mockResolvedValue({
      user: {
        id: 1,
        createdAt: "",
        claimedPlayer: { id: 10, name: "Alice" },
      },
    });
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole("heading", { name: /medisc/i });

    await user.click(screen.getByRole("button", { name: /theme mode/i }));
    await user.click(
      await screen.findByRole("menuitem", { name: /this isn't me/i }),
    );

    expect(await screen.findByText("This isn't me")).toBeInTheDocument();
    expect(screen.getByText(/Alice/)).toBeInTheDocument();
  });

  it("opens the link-device dialog from the theme menu", async () => {
    vi.mocked(identityApi.getCurrentUser).mockResolvedValue({
      user: { id: 1, createdAt: "", claimedPlayer: null },
    });
    vi.mocked(identityApi.createLinkCode).mockResolvedValue({
      code: "ABCDEFGH",
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    });
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole("heading", { name: /medisc/i });

    await user.click(screen.getByRole("button", { name: /theme mode/i }));
    await user.click(
      await screen.findByRole("menuitem", { name: /link another device/i }),
    );

    expect(
      await screen.findByRole("heading", { name: /link another device/i }),
    ).toBeInTheDocument();
    expect(await screen.findByText("ABCDEFGH")).toBeInTheDocument();
  });

  it("shows the install prompt before the onboarding modal, never both at once", async () => {
    const user = userEvent.setup();
    renderApp();
    dispatchBeforeInstallPrompt();

    await screen.findByRole("button", { name: /install/i });
    expect(
      screen.queryByRole("heading", { name: /set up your profile/i }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /close/i }));

    expect(
      await screen.findByRole("heading", { name: /set up your profile/i }),
    ).toBeInTheDocument();
  });

  describe("stats", () => {
    beforeEach(() => {
      localStorage.setItem("medisc-welcome-dismissed", "1");
      vi.mocked(playersApi.listPlayers).mockResolvedValue({
        players: [
          {
            id: 1,
            name: "Alice",
            createdAt: "",
            roundCount: 0,
            claimedByUserId: 5,
          },
        ],
      });
      vi.mocked(playersApi.getPlayerLayouts).mockResolvedValue({ layouts: [] });
      vi.mocked(statsApi.getStatsLayouts).mockResolvedValue({ layouts: [] });
      vi.mocked(playersApi.getPersonalBests).mockResolvedValue({
        personalBests: [],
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
    });

    afterEach(() => {
      window.history.pushState({}, "", "/");
    });

    it("redirects old player stats links into the Stats area, keeping filters", async () => {
      window.history.pushState({}, "", "/players/1?tempMax=0");
      renderApp();

      expect(
        await screen.findByRole("heading", { name: "Stats" }),
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(window.location.pathname + window.location.search).toBe(
          "/stats/players/1?tempMax=0",
        ),
      );
    });

    it("opens hole stats from the Stats nav item, then your own player from the Player tab", async () => {
      vi.mocked(identityApi.getCurrentUser).mockResolvedValue({
        user: { id: 5, createdAt: "", claimedPlayer: { id: 1, name: "Alice" } },
      });
      const user = userEvent.setup();
      renderApp();
      await screen.findByRole("heading", { name: /medisc/i });

      await user.click(screen.getByRole("link", { name: "Stats" }));
      await waitFor(() =>
        expect(window.location.pathname).toBe("/stats/holes"),
      );
      expect(
        await screen.findByText("No completed rounds yet."),
      ).toBeInTheDocument();

      await user.click(screen.getByRole("tab", { name: "Player" }));
      await waitFor(() =>
        expect(window.location.pathname).toBe("/stats/players/1"),
      );
      expect(await screen.findByText("Alice")).toBeInTheDocument();
    });
  });
});
