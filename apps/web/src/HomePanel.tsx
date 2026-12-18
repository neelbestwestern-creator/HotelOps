import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { components } from "../../../packages/contracts/api";
import { get } from "./api";
import i18n from "./i18n";

const en = {
  homeHub: "Home",
  homeGo: "Open workspace",
  homeWelcome: "Your property. Your day.",
  homeIntro: "Find a workspace, pick up your work, or catch up with the team.",
  homeSearch: "Find a workspace",
  homeNoMatch: "No matching workspace. Try tasks, checklists or time off.",
  homeAgenda: "Due this week",
  homeAttention: "Needs attention",
  homeWeekBack: "Previous week",
  homeWeekNext: "Next week",
  homeToday: "This week",
  homeEmptyDay: "No due items in preview",
  homePreview:
    "Due dates from your My Work preview (up to 25 items per group). These are not shift schedules or calendar appointments. Open My Work for the full counts.",
  homeNoReviews: "No reviews waiting.",
  homeQuick: "Quick access",
  homeOpenWork: "Open My Work",
};
const es: typeof en = {
  homeHub: "Inicio",
  homeGo: "Abrir sección",
  homeWelcome: "Su propiedad. Su día.",
  homeIntro: "Encuentre una sección, continúe su trabajo o consulte al equipo.",
  homeSearch: "Buscar una sección",
  homeNoMatch: "Sin resultados. Busque tareas, listas o tiempo libre.",
  homeAgenda: "Vencimientos de la semana",
  homeAttention: "Requiere atención",
  homeWeekBack: "Semana anterior",
  homeWeekNext: "Semana siguiente",
  homeToday: "Esta semana",
  homeEmptyDay: "Sin vencimientos en la vista previa",
  homePreview:
    "Fechas de Mi trabajo (hasta 25 elementos por grupo). No son turnos ni citas de calendario. Abra Mi trabajo para ver los totales completos.",
  homeNoReviews: "No hay revisiones pendientes.",
  homeQuick: "Acceso rápido",
  homeOpenWork: "Abrir Mi trabajo",
};
Object.entries({ en, es }).forEach(([language, labels]) =>
  i18n.addResourceBundle(language, "translation", labels, true, true),
);
type Group = components["schemas"]["MyWorkGroup"];
const destinations = [
  ["mywork", "opsMyWork"],
  ["calendar", "wsCalendar"],
  ["library", "wsLibrary"],
  ["playbook", "pbTitle"],
  ["checklists", "checklists"],
  ["discussions", "opsDiscussions"],
  ["handover", "handover"],
  ["quality", "qualityWalks"],
  ["work", "work"],
  ["housekeeping", "housekeeping"],
  ["timeoff", "opsTimeOff"],
  ["events", "events"],
  ["policies", "propertyRules"],
];
function pacificDay(value: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}
export function HomePanel({
  property,
  onNavigate,
}: {
  property: string;
  onNavigate: (section: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const data = useQuery({
    queryKey: ["my-work", property],
    queryFn: () => get<Group[]>(`properties/${property}/my-work/`),
    refetchInterval: 60000,
  });
  const today = pacificDay(new Date());
  const start = new Date(`${today}T12:00:00Z`);
  start.setUTCDate(
    start.getUTCDate() - ((start.getUTCDay() + 6) % 7) + offset * 7,
  );
  const days = Array.from({ length: 7 }, (_, index) => {
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() + index);
    return {
      key: d.toISOString().slice(0, 10),
      label: new Intl.DateTimeFormat(i18n.language, {
        weekday: "short",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }).format(d),
    };
  });
  const groups = data.data ?? [];
  const own = groups.filter((g) => !g.key.endsWith("Reviews"));
  const reviews = groups.filter(
    (g) => g.key.endsWith("Reviews") && g.count > 0,
  );
  const matches = destinations.filter(([, label]) =>
    t(label).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  return (
    <Stack spacing={3}>
      <Box
        sx={{
          p: { xs: 2, md: 3 },
          borderRadius: 3,
          background: "linear-gradient(115deg,#13283e,#254b65)",
          color: "#fff",
        }}
      >
        <Typography variant="overline" sx={{ color: "#e0c990" }}>
          HOTEL OPERATIONS
        </Typography>
        <Typography
          variant="h4"
          sx={{
            fontWeight: 700,
            my: 1,
            fontSize: { xs: "1.7rem", md: "2rem" },
          }}
        >
          {t("homeWelcome")}
        </Typography>
        <Typography sx={{ color: "#dce6ef", mb: 2 }}>
          {t("homeIntro")}
        </Typography>
        <TextField
          fullWidth
          label={t("homeSearch")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ bgcolor: "background.paper", borderRadius: 2 }}
        />
        <Stack
          direction="row"
          flexWrap="wrap"
          gap={1}
          sx={{ mt: 2 }}
          aria-label={t("homeQuick")}
        >
          {matches.map(([id, label]) => (
            <Button
              key={id}
              aria-label={`${t("homeGo")}: ${t(label)}`}
              onClick={() => onNavigate(id)}
              sx={{
                color: "#fff",
                border: "1px solid #71899b",
                "&:hover": { bgcolor: "#355b76" },
              }}
            >
              {t(label)}
            </Button>
          ))}
          {matches.length === 0 && <Typography>{t("homeNoMatch")}</Typography>}
        </Stack>
      </Box>
      {data.isPending && <Typography>{t("loading")}</Typography>}
      {data.isError && (
        <Alert
          severity="error"
          action={
            <Button onClick={() => void data.refetch()}>{t("retry")}</Button>
          }
        >
          {t("unavailable")}
        </Alert>
      )}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "minmax(0,1fr)",
            lg: "minmax(0,3fr) minmax(240px,1fr)",
          },
          gap: 2,
        }}
      >
        <Card>
          <CardContent>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              gap={1}
              justifyContent="space-between"
              sx={{ mb: 2 }}
            >
              <Typography variant="h6">{t("homeAgenda")}</Typography>
              <Stack direction="row">
                <Button
                  aria-label={t("homeWeekBack")}
                  onClick={() => setOffset(offset - 1)}
                >
                  ‹
                </Button>
                <Button onClick={() => setOffset(0)}>{t("homeToday")}</Button>
                <Button
                  aria-label={t("homeWeekNext")}
                  onClick={() => setOffset(offset + 1)}
                >
                  ›
                </Button>
              </Stack>
            </Stack>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "repeat(2,minmax(0,1fr))",
                  xl: "repeat(4,minmax(0,1fr))",
                },
                gap: 1,
              }}
            >
              {days.map((day) => {
                const items = own.flatMap((group) =>
                  group.items
                    .filter(
                      (row) =>
                        row.due &&
                        (row.due.includes("T") || row.due.includes(" ")
                          ? pacificDay(new Date(row.due))
                          : row.due) === day.key,
                    )
                    .map((row) => ({
                      ...row,
                      section: group.section,
                      group: group.key,
                    })),
                );
                return (
                  <Box
                    key={day.key}
                    sx={{
                      p: 1.5,
                      minHeight: 110,
                      border: 1,
                      borderColor:
                        day.key === today ? "primary.main" : "divider",
                      borderRadius: 2,
                      bgcolor: "background.default",
                    }}
                  >
                    <Typography variant="subtitle2" sx={{ mb: 1 }}>
                      {day.label}
                    </Typography>
                    {!data.isPending && !data.isError && !items.length && (
                      <Typography variant="caption" color="text.secondary">
                        {t("homeEmptyDay")}
                      </Typography>
                    )}
                    {items.slice(0, 4).map((row) => (
                      <Button
                        key={`${row.group}-${row.id}`}
                        fullWidth
                        onClick={() => onNavigate(row.section)}
                        sx={{
                          textAlign: "left",
                          justifyContent: "flex-start",
                          display: "block",
                          overflowWrap: "anywhere",
                        }}
                      >
                        <Typography
                          variant="caption"
                          display="block"
                          color="text.secondary"
                        >
                          {t(row.group)} · #{row.id}
                        </Typography>
                        {row.title}
                      </Button>
                    ))}
                    {items.length > 4 && (
                      <Button onClick={() => onNavigate("mywork")}>
                        +{items.length - 4} · {t("opsMyWork")}
                      </Button>
                    )}
                  </Box>
                );
              })}
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
              {t("homePreview")}
            </Typography>
            <Button sx={{ mt: 1 }} onClick={() => onNavigate("mywork")}>
              {t("homeOpenWork")}
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <Typography variant="h6" sx={{ mb: 2 }}>
              {t("homeAttention")}
            </Typography>
            {!data.isPending && !data.isError && !reviews.length && (
              <Typography color="text.secondary">
                {t("homeNoReviews")}
              </Typography>
            )}
            {reviews.map((group) => (
              <Button
                key={group.key}
                fullWidth
                onClick={() => onNavigate(group.section)}
                sx={{
                  justifyContent: "space-between",
                  gap: 1,
                  py: 1.5,
                  textAlign: "left",
                  borderBottom: 1,
                  borderColor: "divider",
                }}
              >
                {t(group.key)}
                <Chip size="small" label={group.count} />
              </Button>
            ))}
            <Stack spacing={1} sx={{ mt: 3 }}>
              <Button variant="outlined" onClick={() => onNavigate("timeoff")}>
                {t("opsRequest")}
              </Button>
              <Button
                variant="outlined"
                aria-label={`${t("homeGo")}: ${t("events")}`}
                onClick={() => onNavigate("events")}
              >
                {t("events")}
              </Button>
              <Button
                aria-label={`${t("homeGo")}: ${t("opsDiscussions")}`}
                onClick={() => onNavigate("discussions")}
              >
                {t("opsDiscussions")}
              </Button>
            </Stack>
          </CardContent>
        </Card>
      </Box>
    </Stack>
  );
}
