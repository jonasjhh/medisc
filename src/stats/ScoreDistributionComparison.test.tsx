import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ScoreDistributionComparison } from "./ScoreDistributionComparison";

const empty = {
  ace: 0,
  albatross: 0,
  eagle: 0,
  birdie: 0,
  par: 0,
  bogey: 0,
  doubleBogey: 0,
  worse: 0,
};

describe("ScoreDistributionComparison", () => {
  it("shows each side's share per outcome, scaled by share rather than count", () => {
    render(
      <ScoreDistributionComparison
        a={{ ...empty, birdie: 1, par: 3 }}
        b={{ ...empty, par: 4, bogey: 4 }}
      />,
    );

    expect(screen.getByLabelText("Birdie, A: 25% (1)")).toBeInTheDocument();
    expect(screen.getByLabelText("Birdie, B: 0% (0)")).toBeInTheDocument();
    expect(screen.getByLabelText("Par, A: 75% (3)")).toBeInTheDocument();
    expect(screen.getByLabelText("Par, B: 50% (4)")).toBeInTheDocument();
    expect(screen.getByLabelText("Bogey, B: 50% (4)")).toBeInTheDocument();
    // A's 75% par is the largest share, so it's the full-width bar even
    // though B has more par throws by count.
    expect(screen.getByTestId("bar-par-A")).toHaveStyle({ width: "100%" });
    expect(getComputedStyle(screen.getByTestId("bar-par-B")).width).toMatch(
      /^66\.66/,
    );
    expect(screen.getByText("A: 4 throws · B: 8 throws")).toBeInTheDocument();
  });

  it("leaves out outcomes neither side has", () => {
    render(
      <ScoreDistributionComparison
        a={{ ...empty, par: 1 }}
        b={{ ...empty, par: 1 }}
      />,
    );
    expect(screen.queryByText("Ace")).not.toBeInTheDocument();
    expect(screen.getByText("Par")).toBeInTheDocument();
  });

  it("says when a side has no throws", () => {
    render(<ScoreDistributionComparison a={{ ...empty, par: 1 }} b={empty} />);
    expect(
      screen.getByText("A: 1 throw · B: no throws match"),
    ).toBeInTheDocument();
  });
});
