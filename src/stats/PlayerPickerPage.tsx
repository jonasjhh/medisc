import { useEffect, useState } from "react";
import { Link as RouterLink, Navigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import CircularProgress from "@mui/material/CircularProgress";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import Paper from "@mui/material/Paper";
import { listPlayers, type Player } from "../players/api";
import { useIdentity } from "../identity/useIdentity";
import { useStatsFilters, withQuery } from "./useStatsFilters";

// /stats/players: jump straight to your own claimed player, otherwise let
// you pick whose stats to look at.
export function PlayerPickerPage() {
  const { status: identityStatus, user } = useIdentity();
  const { filterQuery } = useStatsFilters();
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const claimedPlayerId = user?.claimedPlayer?.id;

  useEffect(() => {
    if (identityStatus !== "ready" || claimedPlayerId !== undefined) return;
    listPlayers()
      .then(({ players }) => setPlayers(players))
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to load players"),
      );
  }, [identityStatus, claimedPlayerId]);

  if (claimedPlayerId !== undefined) {
    return (
      <Navigate
        to={withQuery(`/stats/players/${claimedPlayerId}`, filterQuery)}
        replace
      />
    );
  }
  if (error) return <Alert severity="error">{error}</Alert>;
  if (players === null) return <CircularProgress />;

  return (
    <Paper variant="outlined">
      <List dense aria-label="Choose a player">
        {players.map((player) => (
          <ListItemButton
            key={player.id}
            component={RouterLink}
            to={withQuery(`/stats/players/${player.id}`, filterQuery)}
          >
            <ListItemText
              primary={player.name}
              secondary={`${player.roundCount} rounds`}
            />
          </ListItemButton>
        ))}
      </List>
    </Paper>
  );
}
