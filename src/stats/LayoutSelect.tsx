import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import type { StatsLayout } from "./api";

export function LayoutSelect({
  layouts,
  value,
  onChange,
}: {
  layouts: StatsLayout[];
  value: number | undefined;
  onChange: (layoutId: number) => void;
}) {
  return (
    <FormControl fullWidth size="small">
      <InputLabel id="stats-layout-label">Course &amp; layout</InputLabel>
      <Select
        labelId="stats-layout-label"
        label="Course & layout"
        value={value ?? ""}
        onChange={(event) => onChange(Number(event.target.value))}
        sx={{
          "& .MuiSelect-select": {
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          },
        }}
      >
        {layouts.map((layout) => (
          <MenuItem key={layout.layoutId} value={layout.layoutId}>
            {layout.courseName} — {layout.layoutName}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}
