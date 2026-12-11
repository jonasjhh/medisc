import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import type { StatsLayout } from "./api";

// The chosen layout lives in the URL (?layout=) so it's shared between the
// Holes and Head to head tabs. Falls back to the first (most recently
// played) layout when there's no valid choice.
export function useSelectedLayout(layouts: StatsLayout[]) {
  const [searchParams, setSearchParams] = useSearchParams();
  const param = Number(searchParams.get("layout"));
  const layoutId = layouts.some((layout) => layout.layoutId === param)
    ? param
    : layouts[0]?.layoutId;

  const setLayoutId = useCallback(
    (next: number) => {
      setSearchParams(
        (current) => {
          const params = new URLSearchParams(current);
          params.set("layout", String(next));
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  return [layoutId, setLayoutId] as const;
}
