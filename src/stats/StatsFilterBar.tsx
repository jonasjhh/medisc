import { useState, type ReactNode } from "react";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import type SvgIcon from "@mui/material/SvgIcon";
import TextField from "@mui/material/TextField";
import {
  SEASONS,
  hasAnyFilter,
  type Season,
  type StatsFilters,
} from "../../shared/contracts/statsFilters";
import {
  WEATHER_CONDITIONS,
  type WeatherCondition,
} from "../../shared/weatherCondition";
import { CONDITION_ICONS } from "../rounds/weather";
import { useStatsFilters } from "./useStatsFilters";

const SEASON_LABELS: Record<Season, string> = {
  winter: "Winter",
  spring: "Spring",
  summer: "Summer",
  autumn: "Autumn",
};

const CONDITION_LABELS: Record<WeatherCondition, string> = {
  clear: "Clear",
  cloudy: "Cloudy",
  rain: "Rain",
  snow: "Snow",
  thunder: "Thunder",
};

interface RangePreset {
  label: string;
  min?: number;
  max?: number;
}

const TEMPERATURE_PRESETS: RangePreset[] = [
  { label: "Below 0 °C", max: 0 },
  { label: "0 to 10 °C", min: 0, max: 10 },
  { label: "10 °C and above", min: 10 },
];

const WIND_PRESETS: RangePreset[] = [
  { label: "Calm (under 3 m/s)", max: 3 },
  { label: "Moderate (3–6 m/s)", min: 3, max: 6 },
  { label: "Windy (6 m/s and above)", min: 6 },
];

function rangeLabel(
  min: number | undefined,
  max: number | undefined,
  unit: string,
): string | null {
  if (min !== undefined && max !== undefined) return `${min}–${max} ${unit}`;
  if (min !== undefined) return `≥ ${min} ${unit}`;
  if (max !== undefined) return `< ${max} ${unit}`;
  return null;
}

function listLabel<T extends string>(
  values: T[] | undefined,
  labels: Record<T, string>,
  noun: string,
): string | null {
  if (!values?.length) return null;
  if (values.length <= 2) return values.map((v) => labels[v]).join(", ");
  return `${values.length} ${noun}`;
}

function isoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function startOfThisYear(): string {
  return `${new Date().getFullYear()}-01-01`;
}

function oneYearAgo(): string {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 1);
  return isoDate(date);
}

function dateLabel(from?: string, to?: string): string | null {
  if (from && !to && from === startOfThisYear()) return "This year";
  if (from && !to && from === oneYearAgo()) return "Last 12 months";
  if (from && to) return `${from} – ${to}`;
  if (from) return `From ${from}`;
  if (to) return `Until ${to}`;
  return null;
}

function toggle<T>(values: T[] | undefined, value: T): T[] {
  const current = values ?? [];
  return current.includes(value)
    ? current.filter((v) => v !== value)
    : [...current, value];
}

function FilterChip({
  label,
  activeLabel,
  onClear,
  children,
}: {
  label: string;
  activeLabel: string | null;
  onClear: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  const active = activeLabel !== null;
  return (
    <>
      <Chip
        label={activeLabel ?? label}
        aria-label={active ? `${label}: ${activeLabel}` : label}
        aria-haspopup="menu"
        color={active ? "primary" : "default"}
        variant={active ? "filled" : "outlined"}
        onClick={(event) => setAnchor(event.currentTarget)}
        onDelete={active ? onClear : undefined}
      />
      <Menu anchorEl={anchor} open={anchor !== null} onClose={close}>
        {children(close)}
      </Menu>
    </>
  );
}

// Two-field "from/to" dialog for custom ranges — numbers for temperature and
// wind, dates for the date range. Values stay strings until applied.
function RangeDialog({
  open,
  title,
  type,
  minLabel,
  maxLabel,
  initialMin,
  initialMax,
  onApply,
  onClose,
}: {
  open: boolean;
  title: string;
  type: "number" | "date";
  minLabel: string;
  maxLabel: string;
  initialMin: string;
  initialMax: string;
  onApply: (min: string, max: string) => void;
  onClose: () => void;
}) {
  const [min, setMin] = useState(initialMin);
  const [max, setMax] = useState(initialMax);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      TransitionProps={{
        onEnter: () => {
          setMin(initialMin);
          setMax(initialMax);
        },
      }}
    >
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Stack direction="row" spacing={2} sx={{ pt: 1 }}>
          <TextField
            label={minLabel}
            type={type}
            value={min}
            onChange={(event) => setMin(event.target.value)}
            size="small"
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            label={maxLabel}
            type={type}
            value={max}
            onChange={(event) => setMax(event.target.value)}
            size="small"
            slotProps={{ inputLabel: { shrink: true } }}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          onClick={() => {
            onApply(min, max);
            onClose();
          }}
        >
          Apply
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function parseNumber(raw: string): number | undefined {
  if (raw.trim() === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function RangeFilter({
  label,
  unit,
  presets,
  min,
  max,
  onChange,
}: {
  label: string;
  unit: string;
  presets: RangePreset[];
  min: number | undefined;
  max: number | undefined;
  onChange: (min: number | undefined, max: number | undefined) => void;
}) {
  const [customOpen, setCustomOpen] = useState(false);
  return (
    <>
      <FilterChip
        label={label}
        activeLabel={rangeLabel(min, max, unit)}
        onClear={() => onChange(undefined, undefined)}
      >
        {(close) => [
          ...presets.map((preset) => (
            <MenuItem
              key={preset.label}
              selected={preset.min === min && preset.max === max}
              onClick={() => {
                onChange(preset.min, preset.max);
                close();
              }}
            >
              {preset.label}
            </MenuItem>
          )),
          <MenuItem
            key="custom"
            onClick={() => {
              close();
              setCustomOpen(true);
            }}
          >
            Custom…
          </MenuItem>,
        ]}
      </FilterChip>
      <RangeDialog
        open={customOpen}
        title={`${label} (${unit})`}
        type="number"
        minLabel="At least"
        maxLabel="Below"
        initialMin={min === undefined ? "" : String(min)}
        initialMax={max === undefined ? "" : String(max)}
        onApply={(rawMin, rawMax) =>
          onChange(parseNumber(rawMin), parseNumber(rawMax))
        }
        onClose={() => setCustomOpen(false)}
      />
    </>
  );
}

function MultiFilter<T extends string>({
  label,
  options,
  labels,
  noun,
  icons,
  values,
  onChange,
}: {
  label: string;
  options: readonly T[];
  labels: Record<T, string>;
  noun: string;
  icons?: Record<T, typeof SvgIcon>;
  values: T[] | undefined;
  onChange: (values: T[] | undefined) => void;
}) {
  return (
    <FilterChip
      label={label}
      activeLabel={listLabel(values, labels, noun)}
      onClear={() => onChange(undefined)}
    >
      {() =>
        options.map((option) => {
          const Icon: typeof SvgIcon | undefined = icons?.[option];
          const checked = values?.includes(option) ?? false;
          return (
            <MenuItem
              key={option}
              role="menuitemcheckbox"
              aria-checked={checked}
              onClick={() => {
                const next = toggle(values, option);
                onChange(next.length > 0 ? next : undefined);
              }}
            >
              <Checkbox
                checked={checked}
                size="small"
                tabIndex={-1}
                disableRipple
                sx={{ p: 0, mr: 1 }}
                inputProps={{ "aria-hidden": true }}
              />
              {Icon && (
                <ListItemIcon>
                  <Icon fontSize="small" />
                </ListItemIcon>
              )}
              <ListItemText>{labels[option]}</ListItemText>
            </MenuItem>
          );
        })
      }
    </FilterChip>
  );
}

function DateFilter({
  from,
  to,
  onChange,
}: {
  from: string | undefined;
  to: string | undefined;
  onChange: (from: string | undefined, to: string | undefined) => void;
}) {
  const [customOpen, setCustomOpen] = useState(false);
  const presets = [
    { label: "This year", from: startOfThisYear() },
    { label: "Last 12 months", from: oneYearAgo() },
  ];
  return (
    <>
      <FilterChip
        label="Date"
        activeLabel={dateLabel(from, to)}
        onClear={() => onChange(undefined, undefined)}
      >
        {(close) => [
          ...presets.map((preset) => (
            <MenuItem
              key={preset.label}
              selected={preset.from === from && to === undefined}
              onClick={() => {
                onChange(preset.from, undefined);
                close();
              }}
            >
              {preset.label}
            </MenuItem>
          )),
          <MenuItem
            key="custom"
            onClick={() => {
              close();
              setCustomOpen(true);
            }}
          >
            Custom…
          </MenuItem>,
        ]}
      </FilterChip>
      <RangeDialog
        open={customOpen}
        title="Date range"
        type="date"
        minLabel="From"
        maxLabel="To"
        initialMin={from ?? ""}
        initialMax={to ?? ""}
        onApply={(rawFrom, rawTo) =>
          onChange(rawFrom || undefined, rawTo || undefined)
        }
        onClose={() => setCustomOpen(false)}
      />
    </>
  );
}

// The filter chips on their own, editing any filters object — the global
// bar binds them to the URL; head to head binds a set per side.
export function StatsFilterChips({
  filters,
  onChange,
  showDate = true,
  label = "Stats filters",
}: {
  filters: StatsFilters;
  onChange: (filters: StatsFilters) => void;
  showDate?: boolean;
  label?: string;
}) {
  const update = (patch: Partial<StatsFilters>) =>
    onChange({ ...filters, ...patch });

  return (
    <Stack
      direction="row"
      spacing={1}
      role="toolbar"
      aria-label={label}
      sx={{ overflowX: "auto", py: 1, "& > *": { flexShrink: 0 } }}
    >
      {showDate && (
        <DateFilter
          from={filters.from}
          to={filters.to}
          onChange={(from, to) => update({ from, to })}
        />
      )}
      <MultiFilter
        label="Season"
        options={SEASONS}
        labels={SEASON_LABELS}
        noun="seasons"
        values={filters.seasons}
        onChange={(seasons) => update({ seasons })}
      />
      <RangeFilter
        label="Temperature"
        unit="°C"
        presets={TEMPERATURE_PRESETS}
        min={filters.tempMin}
        max={filters.tempMax}
        onChange={(tempMin, tempMax) => update({ tempMin, tempMax })}
      />
      <MultiFilter
        label="Conditions"
        options={WEATHER_CONDITIONS}
        labels={CONDITION_LABELS}
        noun="conditions"
        icons={CONDITION_ICONS}
        values={filters.conditions}
        onChange={(conditions) => update({ conditions })}
      />
      <RangeFilter
        label="Wind"
        unit="m/s"
        presets={WIND_PRESETS}
        min={filters.windMin}
        max={filters.windMax}
        onChange={(windMin, windMax) => update({ windMin, windMax })}
      />
      {hasAnyFilter(filters) && (
        <Chip label="Reset" variant="outlined" onClick={() => onChange({})} />
      )}
    </Stack>
  );
}

export function StatsFilterBar() {
  const { filters, setFilters } = useStatsFilters();
  return <StatsFilterChips filters={filters} onChange={setFilters} />;
}
