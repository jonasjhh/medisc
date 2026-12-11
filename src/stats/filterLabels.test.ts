import { describe, expect, it } from "vitest";
import { describeFilters } from "./filterLabels";

describe("describeFilters", () => {
  it("summarises every active filter in one line", () => {
    expect(
      describeFilters({
        from: "2026-01-01",
        to: "2026-03-31",
        seasons: ["winter"],
        tempMax: 0,
        conditions: ["snow", "rain"],
        windMin: 6,
      }),
    ).toBe("2026-01-01 – 2026-03-31 · Winter · < 0 °C · Snow, Rain · ≥ 6 m/s");
  });

  it("collapses long lists and handles open ranges", () => {
    expect(
      describeFilters({
        seasons: ["winter", "spring", "summer"],
        tempMin: 0,
        tempMax: 10,
      }),
    ).toBe("3 seasons · 0–10 °C");
  });

  it("says so when nothing is filtered", () => {
    expect(describeFilters({})).toBe("Any conditions");
  });
});
