import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Stack,
  Skeleton,
  TextField,
  Typography,
} from "@mui/material";
import type { components } from "../../../packages/contracts/api";
import { get, listAll, write } from "./api";
import { Values } from "./Reporting";
import i18n from "./i18n";
const labels = {
  en: {
    overview: "Overview",
    notifications: "Reminders",
    jobs: "Background jobs",
    linen: "Linen & cart inventory",
    overdueChecklists: "Overdue checklists",
    todayAssigned: "Checklists assigned today",
    awaitingReview: "Awaiting review",
    overdueWork: "Overdue work",
    casesDue: "Chargebacks due within three days",
    missingCount: "Sunday count missing",
    latestPerformance: "Latest PMS business date",
    feedMissing: "PMS data missing or stale",
    noAssignments:
      "No checklists assigned today. Verify staffing and assignments.",
    failedJobs: "Blocked / failed jobs",
    markRead: "Mark read",
    noReminders:
      "No reminders yet. Scheduled reminders require the worker and scheduler to be running.",
    jobHelp:
      "Failures and missing counts remain visible. Retry after correcting the cause. No purchase order or email is sent automatically.",
    retryJob: "Retry job",
    linenName: "Item name",
    location: "Shelf / cart / location",
    par: "Target clean stock",
    addLinen: "Add inventory item",
    clean: "Clean",
    soiled: "Soiled",
    damaged: "Damaged",
    countLinen: "Record physical count",
    countNote: "Count note / discrepancy",
    notCounted: "Not counted yet",
    belowPar: "Clean stock is below target",
    linenHelp:
      "Record actual clean, soiled and damaged quantities for each linen or cart item. A new item has no verified count. Counting does not place orders.",
    noLinen: "No linen or cart items configured.",
    housekeepingSchedule:
      "Housekeeping planning: 09:00–17:30; lunch 13:00–13:30 and two 10-minute breaks. Planned service times do not create wage deductions.",
  },
  es: {
    overview: "Resumen",
    notifications: "Recordatorios",
    jobs: "Tareas en segundo plano",
    linen: "Inventario de ropa y carros",
    overdueChecklists: "Listas vencidas",
    todayAssigned: "Listas asignadas hoy",
    awaitingReview: "Pendientes de revisión",
    overdueWork: "Trabajo vencido",
    casesDue: "Contracargos por vencer en tres días",
    missingCount: "Falta conteo del domingo",
    latestPerformance: "Última fecha operativa PMS",
    feedMissing: "Datos PMS faltantes o antiguos",
    noAssignments:
      "No hay listas asignadas hoy. Verifica personal y asignaciones.",
    failedJobs: "Tareas bloqueadas / fallidas",
    markRead: "Marcar leído",
    noReminders:
      "Aún no hay recordatorios. Los recordatorios requieren trabajador y programador activos.",
    jobHelp:
      "Los fallos y conteos faltantes son visibles. Reintenta tras corregir la causa. No se envían pedidos ni correos automáticamente.",
    retryJob: "Reintentar tarea",
    linenName: "Nombre del artículo",
    location: "Estante / carro / ubicación",
    par: "Existencia limpia objetivo",
    addLinen: "Agregar artículo",
    clean: "Limpio",
    soiled: "Sucio",
    damaged: "Dañado",
    countLinen: "Registrar conteo físico",
    countNote: "Nota / diferencia",
    notCounted: "Aún no contado",
    belowPar: "Existencia limpia inferior al objetivo",
    linenHelp:
      "Registra cantidades reales limpias, sucias y dañadas. Un artículo nuevo no tiene conteo verificado. Contar no hace pedidos.",
    noLinen: "No hay artículos configurados.",
    housekeepingSchedule:
      "Plan de limpieza: 09:00–17:30; comida 13:00–13:30 y dos descansos de 10 minutos. Los tiempos previstos no generan deducciones salariales.",
  },
};
Object.entries(labels).forEach(([language, bundle]) =>
  i18n.addResourceBundle(language, "translation", bundle, true, true),
);
type Overview = {
  id: string;
  code: string;
  name: string;
  overdue_checklists: number;
  today_assigned: number;
  awaiting_review: number;
  overdue_work: number;
  chargebacks_due: number;
  inventory_missing: boolean;
  inventory_business_date: string;
  latest_performance_date: string | null;
  latest_metrics: Record<string, unknown> | null;
  currency: string | null;
  performance_missing_or_stale: boolean;
  failed_jobs: number;
  room_readiness: Record<string, number>;
};
type Notice = components["schemas"]["NotificationOutput"];
type Job = components["schemas"]["JobOutput"];
type Linen = components["schemas"]["LinenOutput"];
export function Overview({ property }: { property: string }) {
  const { t } = useTranslation();
  const data = useQuery({
    queryKey: ["dashboard", property],
    queryFn: () =>
      get<{ properties: Overview[] }>(`properties/${property}/dashboard/`),
    refetchInterval: 60000,
  });
  return (
    <Stack spacing={3} sx={{ mt: 3 }}>
      <Typography variant="h5">{t("overview")}</Typography>
      {data.isPending && (
        <Skeleton variant="rounded" height={240} aria-label={t("loading")} />
      )}
      {data.error && <Alert severity="error">{data.error.message}</Alert>}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr)",
          gap: 2,
        }}
      >
        {data.data?.properties?.map((prop) => (
          <Card key={prop.id}>
            <CardContent>
              <Stack spacing={2}>
                <Typography variant="h6">
                  {prop.code} · {prop.name}
                </Typography>
                {!prop.today_assigned && (
                  <Alert severity="warning">{t("noAssignments")}</Alert>
                )}
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: {
                      xs: "repeat(2, minmax(0, 1fr))",
                      lg: "repeat(3, minmax(0, 1fr))",
                    },
                    gap: 1.5,
                  }}
                >
                  {[
                    ["todayAssigned", prop.today_assigned, false],
                    [
                      "awaitingReview",
                      prop.awaiting_review,
                      prop.awaiting_review > 0,
                    ],
                    [
                      "overdueChecklists",
                      prop.overdue_checklists,
                      prop.overdue_checklists > 0,
                    ],
                    ["overdueWork", prop.overdue_work, prop.overdue_work > 0],
                    [
                      "casesDue",
                      prop.chargebacks_due,
                      prop.chargebacks_due > 0,
                    ],
                    ["failedJobs", prop.failed_jobs, prop.failed_jobs > 0],
                  ].map(([label, value, attention]) => (
                    <Box
                      key={String(label)}
                      sx={{
                        p: 2,
                        border: 1,
                        borderColor: "divider",
                        borderRadius: 2,
                        bgcolor: "background.default",
                      }}
                    >
                      <Typography
                        variant="h4"
                        component="p"
                        sx={{
                          fontWeight: 700,
                          color: (theme) =>
                            attention
                              ? theme.palette.mode === "dark"
                                ? "#ffb74d"
                                : "#9a4d00"
                              : theme.palette.text.primary,
                          mb: 0.5,
                        }}
                      >
                        {value}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {t(String(label))}
                      </Typography>
                    </Box>
                  ))}
                </Box>
                <Stack
                  direction="row"
                  spacing={2}
                  useFlexGap
                  sx={{ flexWrap: "wrap" }}
                >
                  {Object.entries(prop.room_readiness).map(([key, value]) => (
                    <Typography key={key}>
                      {t(key)}: {value}
                    </Typography>
                  ))}
                </Stack>
                {prop.inventory_missing && (
                  <Alert severity="warning">
                    {t("missingCount")}: {prop.inventory_business_date}
                  </Alert>
                )}
                <Typography>
                  {t("latestPerformance")}:{" "}
                  {prop.latest_performance_date ?? "—"} {prop.currency}
                </Typography>
                {prop.performance_missing_or_stale && (
                  <Alert severity="warning">{t("feedMissing")}</Alert>
                )}
                {prop.latest_metrics && <Values values={prop.latest_metrics} />}
              </Stack>
            </CardContent>
          </Card>
        ))}
      </Box>
    </Stack>
  );
}
export function Reminders({ property }: { property: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const data = useQuery({
    queryKey: ["notifications", property],
    queryFn: () => listAll<Notice>(`properties/${property}/notifications/`),
    refetchInterval: 60000,
  });
  const read = useMutation({
    mutationFn: (id: number) =>
      write(`properties/${property}/notifications/${id}/read/`, {}),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["notifications", property] }),
  });
  return (
    <Stack spacing={2} sx={{ mt: 3 }}>
      <Typography variant="h5">{t("notifications")}</Typography>
      {data.data?.length === 0 && (
        <Alert severity="info">{t("noReminders")}</Alert>
      )}
      {data.data?.map((row) => (
        <Card key={row.id}>
          <CardContent>
            <Typography>{row.message}</Typography>
            <Typography variant="caption">
              {row.kind} #{row.target} ·{" "}
              {new Date(row.created_at).toLocaleString()}
            </Typography>
            {!row.read_at && (
              <Button
                disabled={read.isPending}
                onClick={() => read.mutate(row.id)}
              >
                {t("markRead")}
              </Button>
            )}
          </CardContent>
        </Card>
      ))}
      {(data.error || read.error) && (
        <Alert severity="error">{(data.error || read.error)?.message}</Alert>
      )}
    </Stack>
  );
}
export function Jobs({ property }: { property: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const data = useQuery({
    queryKey: ["jobs", property],
    queryFn: () => listAll<Job>(`properties/${property}/jobs/`),
    refetchInterval: 30000,
  });
  const retry = useMutation({
    mutationFn: (id: number) =>
      write(`properties/${property}/jobs/${id}/retry/`, {}),
    onSuccess: () => client.invalidateQueries({ queryKey: ["jobs", property] }),
  });
  return (
    <Stack spacing={2} sx={{ mt: 3 }}>
      <Typography variant="h5">{t("jobs")}</Typography>
      <Alert severity="info">{t("jobHelp")}</Alert>
      {data.data?.map((row) => (
        <Card key={row.id}>
          <CardContent>
            <Typography>
              {row.kind} · {row.business_date} · {row.status} · #{row.attempts}
            </Typography>
            <Typography>{row.detail}</Typography>
            {["blocked", "failed", "dead_letter"].includes(row.status) && (
              <Button
                disabled={retry.isPending}
                onClick={() => retry.mutate(row.id)}
              >
                {t("retryJob")}
              </Button>
            )}
          </CardContent>
        </Card>
      ))}
      {(data.error || retry.error) && (
        <Alert severity="error">{(data.error || retry.error)?.message}</Alert>
      )}
    </Stack>
  );
}
function LinenCard({ row, property }: { row: Linen; property: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [values, setValues] = useState({
    clean: "",
    soiled: "",
    damaged: "",
    note: "",
  });
  const save = useMutation({
    mutationFn: () =>
      write(`properties/${property}/linen/${row.id}/count/`, {
        version: row.version,
        clean: Number(values.clean),
        soiled: Number(values.soiled),
        damaged: Number(values.damaged),
        note: values.note,
      }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["linen", property] }),
  });
  return (
    <Card>
      <CardContent>
        <Stack spacing={2}>
          <Typography variant="h6">
            {row.name} · {row.location}
          </Typography>
          <Typography>
            {t("par")}: {row.par}
          </Typography>
          {row.counts.length === 0 ? (
            <Alert severity="info">{t("notCounted")}</Alert>
          ) : (
            <>
              <Values
                values={{
                  [t("clean")]: row.clean,
                  [t("soiled")]: row.soiled,
                  [t("damaged")]: row.damaged,
                }}
              />
              {row.clean < row.par && (
                <Alert severity="warning">{t("belowPar")}</Alert>
              )}
            </>
          )}
          <Stack
            component="form"
            spacing={2}
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate();
            }}
          >
            {(["clean", "soiled", "damaged"] as const).map((key) => (
              <TextField
                key={key}
                required
                type="number"
                label={t(key)}
                value={values[key]}
                onChange={(e) =>
                  setValues({ ...values, [key]: e.target.value })
                }
                slotProps={{ htmlInput: { min: 0, step: 1 } }}
              />
            ))}
            <TextField
              required
              label={t("countNote")}
              value={values.note}
              onChange={(e) => setValues({ ...values, note: e.target.value })}
            />
            <Button type="submit" disabled={save.isPending}>
              {t("countLinen")}
            </Button>
          </Stack>
          {row.counts.map((count) => (
            <Typography variant="body2" key={count.id}>
              {new Date(count.created_at).toLocaleString()} · {count.actor_name}{" "}
              · {count.clean}/{count.soiled}/{count.damaged} · {count.note}
            </Typography>
          ))}
          {save.error && <Alert severity="error">{save.error.message}</Alert>}
        </Stack>
      </CardContent>
    </Card>
  );
}
export function LinenInventory({
  property,
  role,
}: {
  property: string;
  role: string;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const data = useQuery({
    queryKey: ["linen", property],
    queryFn: () => listAll<Linen>(`properties/${property}/linen/`),
  });
  const create = useMutation({
    mutationFn: (data: Record<string, FormDataEntryValue>) =>
      write(`properties/${property}/linen/`, {
        ...data,
        par: Number(data.par),
      }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["linen", property] }),
  });
  return (
    <Stack spacing={3} sx={{ mt: 3 }}>
      <Typography variant="h5">{t("linen")}</Typography>
      <Alert severity="info">{t("linenHelp")}</Alert>
      <Alert severity="info">{t("housekeepingSchedule")}</Alert>
      {role !== "employee" && (
        <Stack
          component="form"
          spacing={2}
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(Object.fromEntries(new FormData(e.currentTarget)));
          }}
        >
          <TextField required name="name" label={t("linenName")} />
          <TextField required name="location" label={t("location")} />
          <TextField
            required
            name="par"
            type="number"
            label={t("par")}
            slotProps={{ htmlInput: { min: 0, step: 1 } }}
          />
          <Button type="submit" disabled={create.isPending}>
            {t("addLinen")}
          </Button>
        </Stack>
      )}
      {data.data?.length === 0 && <Typography>{t("noLinen")}</Typography>}
      {data.data?.map((row) => (
        <LinenCard
          key={`${row.id}-${row.version}`}
          row={row}
          property={property}
        />
      ))}
      {(data.error || create.error) && (
        <Alert severity="error">{(data.error || create.error)?.message}</Alert>
      )}
    </Stack>
  );
}
