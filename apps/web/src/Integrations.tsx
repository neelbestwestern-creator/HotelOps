import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Pagination,
  Stack,
  TextField,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from "@mui/material";
import type { components } from "../../../packages/contracts/api";
import { get, listAll, upload, write, type Page } from "./api";
import i18n from "./i18n";
const labels = {
  en: {
    integrations: "Integrations & imports",
    sourceProvider: "Source provider",
    dataset: "Dataset",
    addSource: "Add source",
    manualEnabled: "GM authorizes manual export fallback",
    feedBlocked:
      "Automated feeds remain blocked pending vendor authorization and verification. Import authorized CSV exports here.",
    cadence: "Expected freshness (hours)",
    mappingHelp:
      "UTF-8 CSV, up to 5,000 rows. Map canonical fields to export headings. Blank optional values stay missing, not zero.",
    saveSource: "Save source settings",
    importSourceTime: "Source observation time (local)",
    sourceReference: "Source export reference",
    previewImport: "Validate & preview CSV",
    chooseCSV: "CSV file",
    verifyTotals: "I reconciled these totals and rows with the original export",
    commitImport: "Confirm import",
    correction: "Reason for replacing existing values",
    importHistory: "Import history",
    mappingRequired: "Required",
    mappingOptional: "Optional",
    stale: "Missing / stale",
    fresh: "Recently imported",
    performance: "PMS daily totals",
    labor: "Labor daily totals",
    str: "STR / CoStar",
    scores: "Brand scores",
    rates: "Rate observations",
  },
  es: {
    integrations: "Integraciones e importaciones",
    sourceProvider: "Proveedor",
    dataset: "Conjunto de datos",
    addSource: "Agregar origen",
    manualEnabled: "El gerente autoriza la alternativa manual",
    feedBlocked:
      "Los feeds automáticos siguen bloqueados hasta verificar acceso y pruebas del proveedor. Importa CSV autorizados aquí.",
    cadence: "Vigencia esperada (horas)",
    mappingHelp:
      "CSV UTF-8 de hasta 5.000 filas. Asocia campos con encabezados. Los valores opcionales vacíos siguen faltantes; no son cero.",
    saveSource: "Guardar configuración",
    importSourceTime: "Hora de observación (local)",
    sourceReference: "Referencia de exportación",
    previewImport: "Validar y previsualizar CSV",
    chooseCSV: "Archivo CSV",
    verifyTotals: "Concilié estos totales y filas con la exportación original",
    commitImport: "Confirmar importación",
    correction: "Motivo para reemplazar valores existentes",
    importHistory: "Historial de importación",
    mappingRequired: "Obligatorio",
    mappingOptional: "Opcional",
    stale: "Faltante / desactualizado",
    fresh: "Importación reciente",
    performance: "Totales diarios del PMS",
    labor: "Totales diarios de trabajo",
    str: "STR / CoStar",
    scores: "Puntuaciones de marca",
    rates: "Tarifas observadas",
  },
};
Object.entries(labels).forEach(([language, bundle]) =>
  i18n.addResourceBundle(language, "translation", bundle, true, true),
);
type Source = components["schemas"]["IntegrationOutput"];
type Run = components["schemas"]["ImportOutput"];
type Dataset = {
  dataset: string;
  fields: { name: string; required: boolean; type: string }[];
};
const providers = [
  "hotelkey",
  "autoclerk",
  "str_costar",
  "ihg",
  "best_western",
  "n2pricing",
  "inn_flow",
  "canary",
  "authorized_rates",
  "manual",
];
const datasets = ["performance", "labor", "str", "scores", "rates"];
function Json({ value }: { value: unknown }) {
  const [page, setPage] = useState(1);
  const rows = Array.isArray(value) ? value : [value];
  if (!rows.length) return null;
  const records = rows as Record<string, unknown>[];
  const columns = [...new Set(records.flatMap((row) => Object.keys(row)))];
  return (
    <Box sx={{ overflow: "auto", maxHeight: 320 }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            {columns.map((column) => (
              <TableCell key={column}>{column.replaceAll("_", " ")}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {records.slice((page - 1) * 50, page * 50).map((row, index) => (
            <TableRow key={index}>
              {columns.map((column) => (
                <TableCell key={column}>
                  {row[column] == null
                    ? "—"
                    : typeof row[column] === "object"
                      ? Object.entries(row[column] as Record<string, unknown>)
                          .map(([key, detail]) => `${key}: ${String(detail)}`)
                          .join("; ")
                      : String(row[column])}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {records.length > 50 && (
        <Pagination
          count={Math.ceil(records.length / 50)}
          page={page}
          onChange={(_, value) => setPage(value)}
        />
      )}
    </Box>
  );
}
function Preview({
  run,
  base,
  refresh,
}: {
  run: Run;
  base: string;
  refresh: () => void;
}) {
  const { t } = useTranslation();
  const [verified, setVerified] = useState(false);
  const [reason, setReason] = useState("");
  const confirm = useMutation({
    mutationFn: () =>
      write(base + `imports/${run.id}/confirm/`, {
        checksum: run.checksum,
        source_totals_verified: verified,
        correction_reason: reason,
      }),
    onSuccess: refresh,
  });
  return (
    <Stack spacing={2} sx={{ border: 1, borderColor: "divider", p: 2 }}>
      <Typography variant="h6">
        #{run.id} · {run.status}
      </Typography>
      <Typography>
        {run.source_reference} · {new Date(run.source_time).toLocaleString()}
      </Typography>
      <Typography variant="caption" sx={{ overflowWrap: "anywhere" }}>
        SHA-256: {run.checksum}
      </Typography>
      <Json value={run.totals} />
      <Json value={run.errors} />
      <Json value={run.rows} />
      {run.status === "preview" && (
        <>
          <TextField
            label={t("correction")}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <FormControlLabel
            control={
              <Checkbox
                checked={verified}
                onChange={(e) => setVerified(e.target.checked)}
              />
            }
            label={t("verifyTotals")}
          />
          <Button
            variant="contained"
            disabled={!verified || confirm.isPending}
            onClick={() => confirm.mutate()}
          >
            {t("commitImport")}
          </Button>
        </>
      )}
      {confirm.error && <Alert severity="error">{confirm.error.message}</Alert>}
    </Stack>
  );
}
function SourcePanel({
  source,
  property,
  definitions,
}: {
  source: Source;
  property: string;
  definitions: Dataset[];
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const base = `properties/${property}/integrations/${source.id}/`;
  const [mapping, setMapping] = useState(
    source.mapping as Record<string, string>,
  );
  const [manual, setManual] = useState(source.manual_enabled);
  const [cadence, setCadence] = useState(String(source.cadence_hours));
  const [file, setFile] = useState<File | null>(null);
  const [time, setTime] = useState("");
  const [reference, setReference] = useState("");
  const [page, setPage] = useState(1);
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ["integrations", property] });
  };
  const save = useMutation({
    mutationFn: () =>
      write(
        base,
        {
          provider: source.provider,
          dataset: source.dataset,
          manual_enabled: manual,
          cadence_hours: Number(cadence),
          mapping,
          version: source.version,
        },
        "PUT",
      ),
    onSuccess: refresh,
  });
  const preview = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append("file", file!);
      form.append("source_time", new Date(time).toISOString());
      form.append("source_reference", reference);
      return upload<Run>(base + "imports/", form);
    },
    onSuccess: () => {
      setPage(1);
      refresh();
    },
  });
  const runs = useQuery({
    queryKey: ["integrations", property, "runs", source.id, page],
    queryFn: () => get<Page<Run>>(`${base}imports/?page=${page}`),
  });
  const fields =
    definitions.find((x) => x.dataset === source.dataset)?.fields ?? [];
  return (
    <Stack spacing={3}>
      <Typography variant="h6">
        {source.provider} · {t(source.dataset)} ·{" "}
        {t(source.stale ? "stale" : "fresh")}
      </Typography>
      <Alert severity="warning">{source.status_detail}</Alert>
      <FormControlLabel
        control={
          <Checkbox
            checked={manual}
            onChange={(e) => setManual(e.target.checked)}
          />
        }
        label={t("manualEnabled")}
      />
      <TextField
        type="number"
        label={t("cadence")}
        value={cadence}
        onChange={(e) => setCadence(e.target.value)}
      />
      <Typography>{t("mappingHelp")}</Typography>
      {fields.map((field) => (
        <TextField
          key={field.name}
          label={`${field.name} (${t(field.required ? "mappingRequired" : "mappingOptional")})`}
          helperText={field.type}
          value={mapping[field.name] ?? field.name}
          onChange={(e) =>
            setMapping({
              ...Object.fromEntries(
                fields.map((f) => [f.name, mapping[f.name] ?? f.name]),
              ),
              [field.name]: e.target.value,
            })
          }
        />
      ))}
      <Button disabled={save.isPending} onClick={() => save.mutate()}>
        {t("saveSource")}
      </Button>
      {source.manual_enabled && (
        <Stack
          component="form"
          spacing={2}
          onSubmit={(e) => {
            e.preventDefault();
            preview.mutate();
          }}
        >
          <TextField
            required
            type="datetime-local"
            label={t("importSourceTime")}
            value={time}
            onChange={(e) => setTime(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            required
            label={t("sourceReference")}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />
          <TextField
            required
            type="file"
            label={t("chooseCSV")}
            slotProps={{
              inputLabel: { shrink: true },
              htmlInput: { accept: ".csv,text/csv" },
            }}
            onChange={(e) =>
              setFile((e.target as HTMLInputElement).files?.[0] ?? null)
            }
          />
          <Button type="submit" disabled={!file || preview.isPending}>
            {t("previewImport")}
          </Button>
        </Stack>
      )}
      {(save.error || preview.error || runs.error) && (
        <Alert severity="error">
          {(save.error || preview.error || runs.error)?.message}
        </Alert>
      )}
      <Typography variant="h6">{t("importHistory")}</Typography>
      {runs.data?.results.map((run) => (
        <Preview
          key={`${run.id}-${run.status}`}
          run={run}
          base={base}
          refresh={refresh}
        />
      ))}
      {!!runs.data?.count && (
        <Pagination
          count={runs.data.count}
          page={page}
          onChange={(_, value) => setPage(value)}
        />
      )}
    </Stack>
  );
}
export function Integrations({ property }: { property: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [provider, setProvider] = useState("manual");
  const [dataset, setDataset] = useState("performance");
  const [selected, setSelected] = useState<number | null>(null);
  const base = `properties/${property}/integrations/`;
  const sources = useQuery({
    queryKey: ["integrations", property, "sources"],
    queryFn: () => listAll<Source>(base),
  });
  const definitions = useQuery({
    queryKey: ["integrations", property, "datasets"],
    queryFn: () => get<Dataset[]>(base + "datasets/"),
  });
  const create = useMutation({
    mutationFn: () =>
      write<Source>(base, { provider, dataset, manual_enabled: false }),
    onSuccess: (source) => {
      setSelected(source.id);
      void client.invalidateQueries({ queryKey: ["integrations", property] });
    },
  });
  const source = sources.data?.find((x) => x.id === selected);
  return (
    <Stack spacing={3} sx={{ mt: 3 }}>
      <Typography variant="h5">{t("integrations")}</Typography>
      <Alert severity="warning">{t("feedBlocked")}</Alert>
      <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
        <TextField
          select
          label={t("sourceProvider")}
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
          sx={{ minWidth: 200 }}
        >
          {providers.map((x) => (
            <MenuItem key={x} value={x}>
              {x}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          label={t("dataset")}
          value={dataset}
          onChange={(e) => setDataset(e.target.value)}
          sx={{ minWidth: 200 }}
        >
          {datasets.map((x) => (
            <MenuItem key={x} value={x}>
              {t(x)}
            </MenuItem>
          ))}
        </TextField>
        <Button disabled={create.isPending} onClick={() => create.mutate()}>
          {t("addSource")}
        </Button>
      </Stack>
      {(create.error || sources.error || definitions.error) && (
        <Alert severity="error">
          {(create.error || sources.error || definitions.error)?.message}
        </Alert>
      )}
      <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap" }}>
        {sources.data?.map((x) => (
          <Button
            key={x.id}
            variant={selected === x.id ? "contained" : "outlined"}
            onClick={() => setSelected(x.id)}
          >
            {x.provider} · {t(x.dataset)}
          </Button>
        ))}
      </Stack>
      {source && (
        <SourcePanel
          key={`${source.id}-${source.version}`}
          property={property}
          source={source}
          definitions={definitions.data ?? []}
        />
      )}
    </Stack>
  );
}
