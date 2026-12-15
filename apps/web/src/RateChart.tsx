import { useState } from "react";
import {
  Box,
  MenuItem,
  Stack,
  TextField,
  Typography,
  useTheme,
} from "@mui/material";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { useTranslation } from "react-i18next";
import i18n from "./i18n";
import { rateCalendar, type RateRecord } from "./rateCalendar";

const labels = {
  en: {
    rateComparison: "Observed rate calendar",
    rateChartRoom: "Room type and currency",
    rateChartHelp:
      "Source observations only. Gaps mean missing data; lines do not imply published rates or forecasts.",
    rateBar: "Current BAR",
    rateComp: "Comparable rate",
    rateGroup: "Group rate",
    rateCorporate: "Corporate rate",
  },
  es: {
    rateComparison: "Calendario de tarifas observadas",
    rateChartRoom: "Tipo de habitación y moneda",
    rateChartHelp:
      "Solo observaciones de origen. Los espacios indican datos faltantes; las líneas no implican tarifas publicadas ni pronósticos.",
    rateBar: "BAR actual",
    rateComp: "Tarifa comparable",
    rateGroup: "Tarifa de grupo",
    rateCorporate: "Tarifa corporativa",
  },
};
for (const [language, values] of Object.entries(labels))
  i18n.addResourceBundle(language, "translation", values, true, false);

export default function RateChart({
  rows,
  start,
  end,
}: {
  rows: RateRecord[];
  start: string;
  end: string;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [selection, setSelection] = useState("");
  const choices = [
    ...new Set(
      rows.map((row) =>
        JSON.stringify([
          row.dimension,
          (row.payload as Record<string, unknown>).currency,
        ]),
      ),
    ),
  ];
  if (!choices.length) return null;
  const selected = choices.includes(selection) ? selection : choices[0];
  const [room, currency] = JSON.parse(selected) as [string, string];
  const data = rateCalendar(rows, start, end, room, currency);
  return (
    <Stack spacing={2}>
      <Typography variant="h6">{t("rateComparison")}</Typography>
      <TextField
        select
        label={t("rateChartRoom")}
        value={selected}
        onChange={(event) => setSelection(event.target.value)}
      >
        {choices.map((value) => (
          <MenuItem key={value} value={value}>
            {(JSON.parse(value) as string[]).join(" · ")}
          </MenuItem>
        ))}
      </TextField>
      <Typography variant="body2">{t("rateChartHelp")}</Typography>
      <Box
        sx={{ width: "100%", height: 300, minWidth: 0 }}
        role="region"
        aria-label={`${t("rateComparison")}: ${room}, ${currency}`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            accessibilityLayer
            margin={{ top: 10, right: 15, bottom: 10, left: 0 }}
          >
            <CartesianGrid
              stroke={theme.palette.divider}
              strokeDasharray="3 3"
            />
            <XAxis
              dataKey="date"
              tick={{ fill: theme.palette.text.secondary, fontSize: 11 }}
              minTickGap={25}
            />
            <YAxis
              tick={{ fill: theme.palette.text.secondary, fontSize: 11 }}
              width={55}
            />
            <Tooltip
              formatter={(value) =>
                value == null ? "—" : `${currency} ${Number(value).toFixed(2)}`
              }
            />
            <Legend />
            <Line
              dataKey="bar"
              name={t("rateBar")}
              stroke={theme.palette.primary.main}
              strokeWidth={2}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              dataKey="comparable"
              name={t("rateComp")}
              stroke={theme.palette.info.main}
              strokeDasharray="6 3"
              strokeWidth={2}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              dataKey="group"
              name={t("rateGroup")}
              stroke={theme.palette.success.main}
              strokeDasharray="2 2"
              strokeWidth={2}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              dataKey="corporate"
              name={t("rateCorporate")}
              stroke={theme.palette.warning.main}
              strokeDasharray="8 3 2 3"
              strokeWidth={2}
              connectNulls={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </Box>
    </Stack>
  );
}
