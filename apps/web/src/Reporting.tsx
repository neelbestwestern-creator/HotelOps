import { lazy, Suspense, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Pagination,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import type { components } from "../../../packages/contracts/api";
import {
  ApiError,
  download,
  get,
  listAll,
  write,
  type Property,
  type Page,
} from "./api";
import i18n from "./i18n";
const RateChart = lazy(() => import("./RateChart"));

const labels = {
  en: {
    reports: "Ownership reports",
    revenue: "Revenue & scores",
    events: "Events",
    reportHelp:
      "Closed calendar periods or clearly labeled to-date snapshots. Missing dates remain visible. Portfolio metrics use total room nights, not averages of hotel percentages.",
    period: "Period",
    weekly: "Weekly",
    monthly: "Monthly",
    annual: "Annual",
    startDate: "Start date",
    endDate: "End date",
    toDate: "Current period to date",
    executiveSummary: "Executive summary",
    actionPlan: "Action plan",
    createReport: "Create snapshot",
    approveReport: "Approve snapshot",
    draftReport: "Draft snapshot",
    approvedReport: "Approved snapshot",
    missingPerformance: "Missing PMS dates",
    missingLabor: "Missing labor dates",
    sourceLineage: "Source history",
    noReport: "No report snapshots yet.",
    rateHelp:
      "Daily noon review. Recommendations are a transparent, low-confidence baseline for GM review only. No prices are published. Verify room type, tax and cancellation comparability.",
    rateBounds: "GM rate bounds",
    minimumRate: "Minimum BAR",
    maximumRate: "Maximum BAR",
    maxAge: "Maximum source age (hours)",
    saveBounds: "Save bounds",
    rateDate: "Stay date",
    roomType: "Room type",
    generateRate: "Generate recommendation",
    reviewNote: "GM review note",
    approveRate: "Approve for review only",
    rejectRate: "Reject recommendation",
    horizon: "Calendar horizon",
    rateMissing:
      "No observed rates in this period. Recommendations require fresh authorized inputs.",
    confidence: "Confidence",
    sourceTime: "Source time",
    newEvent: "Add verified event",
    eventTitle: "Event title",
    venue: "Venue",
    distance: "Distance (miles)",
    sourceURL: "Official / authorized source URL",
    lastChecked: "Last verified (local time)",
    demand: "Estimated demand",
    rationale: "Evidence / rationale",
    historicalNotes: "Historical event performance notes",
    unknown: "Unknown",
    low: "Low",
    moderate: "Moderate",
    high: "High",
    saveEvent: "Save event correction",
    eventHelp:
      "Events are entered from official or authorized sources. Demand estimates need a rationale; no automatic event feed is active.",
    noEvents: "No verified events recorded.",
    missingValue: "Missing / undefined",
    portfolioMetrics: "Weighted portfolio metrics",
    propertyMetrics: "Property metrics",
    noMetrics: "No confirmed data yet.",
    sourceRecords: "Confirmed source records",
    dateRange: "Date range",
    pastSource: "Source age exceeds 24 hours; verify freshness before use.",
  },
  es: {
    reports: "Informes para propietarios",
    revenue: "Ingresos y puntuaciones",
    events: "Eventos",
    reportHelp:
      "Períodos cerrados o al día claramente marcados. Las fechas faltantes son visibles. Los indicadores usan noches totales; no promedios de porcentajes.",
    period: "Período",
    weekly: "Semanal",
    monthly: "Mensual",
    annual: "Anual",
    startDate: "Fecha inicial",
    endDate: "Fecha final",
    toDate: "Período actual al día",
    executiveSummary: "Resumen ejecutivo",
    actionPlan: "Plan de acción",
    createReport: "Crear informe",
    approveReport: "Aprobar informe",
    draftReport: "Borrador",
    approvedReport: "Informe aprobado",
    missingPerformance: "Fechas PMS faltantes",
    missingLabor: "Fechas laborales faltantes",
    sourceLineage: "Historial de origen",
    noReport: "Aún no hay informes.",
    rateHelp:
      "Revisión diaria al mediodía. Las recomendaciones son una referencia transparente de baja confianza para el gerente. No se publican precios. Verifica habitación, impuestos y cancelación.",
    rateBounds: "Límites del gerente",
    minimumRate: "BAR mínimo",
    maximumRate: "BAR máximo",
    maxAge: "Antigüedad máxima (horas)",
    saveBounds: "Guardar límites",
    rateDate: "Fecha de estancia",
    roomType: "Tipo de habitación",
    generateRate: "Generar recomendación",
    reviewNote: "Nota del gerente",
    approveRate: "Aprobar solo para revisión",
    rejectRate: "Rechazar recomendación",
    horizon: "Horizonte del calendario",
    rateMissing:
      "No hay tarifas observadas. Se requieren datos autorizados recientes.",
    confidence: "Confianza",
    sourceTime: "Hora de origen",
    newEvent: "Agregar evento verificado",
    eventTitle: "Título del evento",
    venue: "Lugar",
    distance: "Distancia (millas)",
    sourceURL: "Enlace oficial / autorizado",
    lastChecked: "Última verificación (hora local)",
    demand: "Demanda estimada",
    rationale: "Prueba / justificación",
    historicalNotes: "Notas de desempeño histórico",
    unknown: "Desconocida",
    low: "Baja",
    moderate: "Moderada",
    high: "Alta",
    saveEvent: "Guardar corrección",
    eventHelp:
      "Los eventos se registran desde fuentes oficiales o autorizadas. La demanda necesita justificación; no hay feed automático activo.",
    noEvents: "No hay eventos verificados.",
    missingValue: "Faltante / indefinido",
    portfolioMetrics: "Indicadores ponderados de cartera",
    propertyMetrics: "Indicadores del hotel",
    noMetrics: "Aún no hay datos confirmados.",
    sourceRecords: "Registros confirmados",
    dateRange: "Intervalo de fechas",
    pastSource: "El origen tiene más de 24 horas; verifica su vigencia.",
  },
};
Object.entries(labels).forEach(([language, bundle]) =>
  i18n.addResourceBundle(language, "translation", bundle, true, true),
);
type Report = components["schemas"]["ReportOutput"];
type Policy = components["schemas"]["PolicyInput"];
type Recommendation = components["schemas"]["RecommendationOutput"];
type Metric = components["schemas"]["MetricOutput"];
type Event = components["schemas"]["EventOutput"];
type Snapshot = {
  portfolio: Record<string, Record<string, unknown>>;
  properties: {
    id: string;
    code: string;
    metrics: Record<string, Record<string, unknown>>;
    missing_performance_dates: string[];
    missing_labor_dates: string[];
    sources: {
      dataset: string;
      source_reference: string;
      source_time: string;
      import_id: number;
    }[];
  }[];
  executive_summary: string;
  action_plan: string;
};

function ErrorBox({ error }: { error: Error | null }) {
  return error ? <Alert severity="error">{error.message}</Alert> : null;
}
function Field({
  name,
  label,
  type = "text",
  value,
  optional = false,
  options,
}: {
  name: string;
  label: string;
  type?: string;
  value?: string | number;
  optional?: boolean;
  options?: string[];
}) {
  const { t } = useTranslation();
  return (
    <TextField
      name={name}
      label={t(label)}
      type={type}
      defaultValue={value ?? ""}
      required={!optional}
      select={!!options}
      slotProps={{
        inputLabel: { shrink: true },
        htmlInput: type === "number" ? { min: 0, step: "0.01" } : {},
      }}
    >
      {options?.map((x) => (
        <MenuItem key={x} value={x}>
          {t(x)}
        </MenuItem>
      ))}
    </TextField>
  );
}
function Form({
  children,
  label,
  submit,
  pending,
}: {
  children: ReactNode;
  label: string;
  submit: (data: Record<string, string>) => void;
  pending: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Stack
      component="form"
      spacing={2}
      onSubmit={(e) => {
        e.preventDefault();
        submit(
          Object.fromEntries(new FormData(e.currentTarget)) as Record<
            string,
            string
          >,
        );
      }}
    >
      {children}
      <Button type="submit" variant="contained" disabled={pending}>
        {t(label)}
      </Button>
    </Stack>
  );
}
export function Values({ values }: { values: Record<string, unknown> }) {
  const { t } = useTranslation();
  return (
    <Box sx={{ overflowX: "auto" }}>
      <Table size="small">
        <TableBody>
          {Object.entries(values).map(([key, value]) => (
            <TableRow key={key}>
              <TableCell>{key.replaceAll("_", " ")}</TableCell>
              <TableCell>
                {value == null ? t("missingValue") : String(value)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}
function ReportCard({ row, property }: { row: Report; property: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const snap = row.snapshot as Snapshot;
  const approve = useMutation({
    mutationFn: () =>
      write(`properties/${property}/reports/${row.id}/approve/`, {}),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["reports", property] }),
  });
  const exportFile = useMutation({
    mutationFn: (kind: string) =>
      download(
        `properties/${property}/reports/${row.id}/export/${kind}/`,
        `ownership-${row.id}.${kind}`,
      ),
  });
  return (
    <Card>
      <CardContent>
        <Stack spacing={2}>
          <Typography variant="h6">
            {row.start_date} – {row.end_date} ·{" "}
            {t(row.to_date ? "toDate" : row.period)}
          </Typography>
          <Typography>
            {t(row.approved_at ? "approvedReport" : "draftReport")}
          </Typography>
          <Typography>{snap.executive_summary}</Typography>
          <Typography>{snap.action_plan}</Typography>
          <Typography variant="h6">{t("portfolioMetrics")}</Typography>
          {Object.entries(snap.portfolio).map(([currency, values]) => (
            <Box key={currency}>
              <Typography>{currency}</Typography>
              <Values values={values} />
            </Box>
          ))}
          {snap.properties.map((prop) => (
            <Box key={prop.id}>
              <Typography variant="h6">{prop.code}</Typography>
              <Typography>
                {t("missingPerformance")}:{" "}
                {prop.missing_performance_dates.length}
              </Typography>
              <Typography variant="body2">
                {prop.missing_performance_dates.join(", ")}
              </Typography>
              <Typography>
                {t("missingLabor")}: {prop.missing_labor_dates.length}
              </Typography>
              {Object.entries(prop.metrics).map(([currency, values]) => (
                <Box key={currency}>
                  <Typography>{currency}</Typography>
                  <Values values={values} />
                </Box>
              ))}
              <details>
                <summary>{t("sourceLineage")}</summary>
                {prop.sources.map((source, index) => (
                  <Typography key={index} variant="body2">
                    {source.dataset} · #{source.import_id} ·{" "}
                    {source.source_reference} ·{" "}
                    {new Date(source.source_time).toLocaleString()}
                  </Typography>
                ))}
              </details>
            </Box>
          ))}
          <Stack direction="row" spacing={2}>
            {["pdf", "xlsx"].map((kind) => (
              <Button
                key={kind}
                disabled={exportFile.isPending}
                onClick={() => exportFile.mutate(kind)}
              >
                {kind.toUpperCase()}
              </Button>
            ))}
            {!row.approved_at && (
              <Button
                disabled={approve.isPending}
                onClick={() => approve.mutate()}
              >
                {t("approveReport")}
              </Button>
            )}
          </Stack>
          <ErrorBox error={approve.error || exportFile.error} />
        </Stack>
      </CardContent>
    </Card>
  );
}
export function Reports({
  property,
  properties,
}: {
  property: string;
  properties: Property[];
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [selected, setSelected] = useState([property]);
  const [toDate, setToDate] = useState(false);
  const [page, setPage] = useState(1);
  const base = `properties/${property}/reports/`;
  const list = useQuery({
    queryKey: ["reports", property, page],
    queryFn: () => get<Page<Report>>(`${base}?page=${page}`),
  });
  const create = useMutation({
    mutationFn: (data: Record<string, string>) =>
      write(base, { ...data, property_ids: selected, to_date: toDate }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["reports", property] }),
  });
  return (
    <Stack spacing={3} sx={{ mt: 3 }}>
      <Typography variant="h5">{t("reports")}</Typography>
      <Alert severity="info">{t("reportHelp")}</Alert>
      <Form
        label="createReport"
        pending={create.isPending}
        submit={(data) => create.mutate(data)}
      >
        <Stack direction="row">
          {properties
            .filter((p) => p.role === "gm")
            .map((p) => (
              <FormControlLabel
                key={p.id}
                label={p.code}
                control={
                  <Checkbox
                    checked={selected.includes(p.id)}
                    disabled={p.id === property}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, p.id]
                          : selected.filter((id) => id !== p.id),
                      )
                    }
                  />
                }
              />
            ))}
        </Stack>
        <Field
          name="period"
          label="period"
          options={["weekly", "monthly", "annual"]}
        />
        <Field name="start_date" label="startDate" type="date" />
        <Field name="end_date" label="endDate" type="date" />
        <FormControlLabel
          label={t("toDate")}
          control={
            <Checkbox
              checked={toDate}
              onChange={(e) => setToDate(e.target.checked)}
            />
          }
        />
        <Field name="executive_summary" label="executiveSummary" optional />
        <Field name="action_plan" label="actionPlan" optional />
      </Form>
      <ErrorBox error={list.error || create.error} />
      {list.data?.count === 0 && <Typography>{t("noReport")}</Typography>}
      {list.data?.results.map((row) => (
        <ReportCard key={row.id} row={row} property={property} />
      ))}
      {!!list.data?.count && (
        <Pagination
          count={Math.ceil(list.data.count / 5)}
          page={page}
          onChange={(_, value) => setPage(value)}
        />
      )}
    </Stack>
  );
}
function Bounds({ property }: { property: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const path = `properties/${property}/revenue/policy/`;
  const policy = useQuery({
    queryKey: ["ratePolicy", property],
    queryFn: async () => {
      try {
        return await get<Policy>(path);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
  });
  const save = useMutation({
    mutationFn: (data: Record<string, string>) =>
      write(
        path,
        {
          ...data,
          max_age_hours: Number(data.max_age_hours),
          version: policy.data?.version ?? 0,
        },
        "PUT",
      ),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["ratePolicy", property] }),
  });
  return (
    <Card>
      <CardContent>
        <Typography variant="h6">{t("rateBounds")}</Typography>
        {!policy.isPending && (
          <Form
            key={policy.data?.version ?? 0}
            label="saveBounds"
            pending={save.isPending}
            submit={(data) => save.mutate(data)}
          >
            <Field
              name="minimum"
              label="minimumRate"
              type="number"
              value={policy.data?.minimum}
            />
            <Field
              name="maximum"
              label="maximumRate"
              type="number"
              value={policy.data?.maximum}
            />
            <Field
              name="currency"
              label="currency"
              value={policy.data?.currency ?? "USD"}
            />
            <Field
              name="max_age_hours"
              label="maxAge"
              type="number"
              value={policy.data?.max_age_hours ?? 24}
            />
          </Form>
        )}
        <ErrorBox error={save.error || policy.error} />
      </CardContent>
    </Card>
  );
}
function RecommendationCard({
  row,
  property,
}: {
  row: Recommendation;
  property: string;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [note, setNote] = useState("");
  const review = useMutation({
    mutationFn: (action: string) =>
      write(
        `properties/${property}/revenue/recommendations/${row.id}/review/`,
        { action, note },
      ),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["recommendations", property] }),
  });
  const snapshot = row.snapshot as {
    source_time: string | null;
    observation: Record<string, unknown> | null;
  };
  return (
    <Card>
      <CardContent>
        <Stack spacing={2}>
          <Typography variant="h6">
            {row.business_date} · {row.room_type} ·{" "}
            {row.suggested_rate ?? t("missingValue")}
          </Typography>
          <Typography>
            {row.status} · {t("confidence")}: {t(row.confidence)}
          </Typography>
          <Typography>{row.rationale}</Typography>
          {snapshot.source_time && (
            <Typography>
              {t("sourceTime")}:{" "}
              {new Date(snapshot.source_time).toLocaleString()}
            </Typography>
          )}
          {snapshot.observation && <Values values={snapshot.observation} />}
          <Typography>{row.review_note}</Typography>
          {row.status === "review" && (
            <>
              <TextField
                label={t("reviewNote")}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <Stack direction="row">
                <Button
                  disabled={!note.trim() || review.isPending}
                  onClick={() => review.mutate("approve")}
                >
                  {t("approveRate")}
                </Button>
                <Button
                  disabled={!note.trim() || review.isPending}
                  onClick={() => review.mutate("reject")}
                >
                  {t("rejectRate")}
                </Button>
              </Stack>
            </>
          )}
          <ErrorBox error={review.error} />
        </Stack>
      </CardContent>
    </Card>
  );
}
function dateInHotel(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}
export function Revenue({ property }: { property: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [dataset, setDataset] = useState("rates");
  const [days, setDays] = useState(30);
  const today = dateInHotel(new Date());
  const end = dateInHotel(new Date(Date.now() + (days - 1) * 86400000));
  const records = useQuery({
    queryKey: ["metrics", property, dataset, days],
    queryFn: () =>
      listAll<Metric>(
        `properties/${property}/metrics/?dataset=${dataset}${dataset === "rates" ? `&start=${today}&end=${end}` : ""}`,
      ),
  });
  const recommendations = useQuery({
    queryKey: ["recommendations", property],
    queryFn: () =>
      listAll<Recommendation>(
        `properties/${property}/revenue/recommendations/`,
      ),
  });
  const create = useMutation({
    mutationFn: (data: Record<string, string>) =>
      write(`properties/${property}/revenue/recommendations/`, data),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["recommendations", property] }),
  });
  return (
    <Stack spacing={3} sx={{ mt: 3 }}>
      <Typography variant="h5">{t("revenue")}</Typography>
      <Alert severity="info">{t("rateHelp")}</Alert>
      <Bounds property={property} />
      <Form
        label="generateRate"
        pending={create.isPending}
        submit={(data) => create.mutate(data)}
      >
        <Field name="business_date" label="rateDate" type="date" />
        <Field name="room_type" label="roomType" />
      </Form>
      <TextField
        select
        label={t("dataset")}
        value={dataset}
        onChange={(e) => setDataset(e.target.value)}
      >
        {["rates", "performance", "labor", "str", "scores"].map((x) => (
          <MenuItem key={x} value={x}>
            {t(x)}
          </MenuItem>
        ))}
      </TextField>
      {dataset === "rates" && (
        <TextField
          select
          label={t("horizon")}
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        >
          {[7, 30, 60, 90].map((x) => (
            <MenuItem key={x} value={x}>
              {x}
            </MenuItem>
          ))}
        </TextField>
      )}
      <Typography variant="h6">{t("sourceRecords")}</Typography>
      {dataset === "rates" && !!records.data?.length && (
        <Suspense fallback={<Typography>{t("loading")}</Typography>}>
          <RateChart rows={records.data} start={today} end={end} />
        </Suspense>
      )}
      {records.data?.length === 0 && (
        <Alert severity="info">
          {t(dataset === "rates" ? "rateMissing" : "noMetrics")}
        </Alert>
      )}
      {records.data?.map((row) => (
        <Card key={row.id}>
          <CardContent>
            <Typography>
              {row.business_date} · {row.dimension}
            </Typography>
            <Typography variant="body2">
              {row.source_reference} ·{" "}
              {new Date(row.source_time).toLocaleString()}
            </Typography>
            <Values values={row.payload as Record<string, unknown>} />
          </CardContent>
        </Card>
      ))}
      <ErrorBox
        error={records.error || recommendations.error || create.error}
      />
      {recommendations.data?.map((row) => (
        <RecommendationCard key={row.id} row={row} property={property} />
      ))}
    </Stack>
  );
}
function EventFields({ event }: { event?: Event }) {
  return (
    <>
      <Field name="title" label="eventTitle" value={event?.title} />
      <Field
        name="start_date"
        label="startDate"
        type="date"
        value={event?.start_date}
      />
      <Field
        name="end_date"
        label="endDate"
        type="date"
        value={event?.end_date}
      />
      <Field name="venue" label="venue" value={event?.venue} />
      <Field
        name="distance_miles"
        label="distance"
        type="number"
        value={event?.distance_miles}
      />
      <Field
        name="source_url"
        label="sourceURL"
        type="url"
        value={event?.source_url}
      />
      <Field name="last_checked_at" label="lastChecked" type="datetime-local" />
      <Field
        name="demand"
        label="demand"
        options={["unknown", "low", "moderate", "high"]}
        value={event?.demand}
      />
      <Field name="rationale" label="rationale" value={event?.rationale} />
      <Field
        name="historical_notes"
        label="historicalNotes"
        value={event?.historical_notes}
        optional
      />
    </>
  );
}
function EventCard({
  row,
  property,
  gm,
}: {
  row: Event;
  property: string;
  gm: boolean;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const save = useMutation({
    mutationFn: (data: Record<string, string>) =>
      write(
        `properties/${property}/events/${row.id}/`,
        {
          ...data,
          last_checked_at: new Date(data.last_checked_at).toISOString(),
          version: row.version,
        },
        "PUT",
      ),
    onSuccess: () => {
      setEditing(false);
      void client.invalidateQueries({ queryKey: ["events", property] });
    },
  });
  return (
    <Card>
      <CardContent>
        <Stack spacing={2}>
          <Typography variant="h6">{row.title}</Typography>
          <Typography>
            {row.start_date} – {row.end_date} · {row.venue} ·{" "}
            {row.distance_miles} mi
          </Typography>
          <Typography>
            {t("demand")}: {t(row.demand)} · {row.rationale}
          </Typography>
          <Typography>{row.historical_notes}</Typography>
          <Typography>
            {new Date(row.last_checked_at).toLocaleString()} ·{" "}
            {t(row.stale ? "stale" : "fresh")}
          </Typography>
          <a href={row.source_url} target="_blank" rel="noopener noreferrer">
            {t("sourceURL")}
          </a>
          {gm && (
            <Button onClick={() => setEditing(!editing)}>
              {t("saveEvent")}
            </Button>
          )}
          {editing && (
            <Form
              label="saveEvent"
              pending={save.isPending}
              submit={(data) => save.mutate(data)}
            >
              <EventFields event={row} />
            </Form>
          )}
          <ErrorBox error={save.error} />
        </Stack>
      </CardContent>
    </Card>
  );
}
export function Events({ property, gm }: { property: string; gm: boolean }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const base = `properties/${property}/events/`;
  const list = useQuery({
    queryKey: ["events", property],
    queryFn: () => listAll<Event>(base),
  });
  const create = useMutation({
    mutationFn: (data: Record<string, string>) =>
      write(base, {
        ...data,
        last_checked_at: new Date(data.last_checked_at).toISOString(),
      }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["events", property] }),
  });
  return (
    <Stack spacing={3} sx={{ mt: 3 }}>
      <Typography variant="h5">{t("events")}</Typography>
      <Alert severity="info">{t("eventHelp")}</Alert>
      {gm && (
        <Form
          label="newEvent"
          pending={create.isPending}
          submit={(data) => create.mutate(data)}
        >
          <EventFields />
        </Form>
      )}
      <ErrorBox error={list.error || create.error} />
      {list.data?.length === 0 && <Typography>{t("noEvents")}</Typography>}
      {list.data?.map((row) => (
        <EventCard
          key={`${row.id}-${row.version}`}
          row={row}
          property={property}
          gm={gm}
        />
      ))}
    </Stack>
  );
}
