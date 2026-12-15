import { useState } from "react";
import {
  Alert,
  Button,
  Card,
  CardContent,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import i18n from "./i18n";
import { listAll, write } from "./api";
import type { components } from "../../../packages/contracts/api";

const words = {
  en: {
    propertyRules: "Property policies & fees",
    ruleHelp:
      "Record verified property rules with effective dates and sources. This reference does not calculate or post charges. Corrections create a new revision and preserve history.",
    ruleKey: "Policy code",
    ruleTitle: "Policy title",
    ruleDate: "Effective from",
    ruleUnit: "Value type",
    ruleValue: "Verified value",
    ruleCurrency: "Currency (fixed amounts only)",
    ruleApplies: "Applicability and exemptions",
    ruleSource: "Verified source URL",
    ruleVerified: "Verified at",
    ruleReason: "Reason for recording or correcting",
    ruleRecord: "Record verified policy",
    ruleHistory: "Revision history",
    ruleEmpty: "No verified property policies recorded.",
    percent: "Percent",
    fixed: "Fixed amount",
    policy: "Text policy",
    ruleVersion: "Revision",
    ruleAsOf: "Policies effective on",
  },
  es: {
    propertyRules: "Políticas y cargos de la propiedad",
    ruleHelp:
      "Registre políticas verificadas con fechas y fuentes. Esta referencia no calcula ni registra cargos. Las correcciones crean una revisión y conservan el historial.",
    ruleKey: "Código de política",
    ruleTitle: "Título de política",
    ruleDate: "Vigente desde",
    ruleUnit: "Tipo de valor",
    ruleValue: "Valor verificado",
    ruleCurrency: "Moneda (solo importes fijos)",
    ruleApplies: "Aplicación y exenciones",
    ruleSource: "URL de fuente verificada",
    ruleVerified: "Verificado el",
    ruleReason: "Motivo del registro o corrección",
    ruleRecord: "Registrar política verificada",
    ruleHistory: "Historial de revisiones",
    ruleEmpty: "No hay políticas verificadas registradas.",
    percent: "Porcentaje",
    fixed: "Importe fijo",
    policy: "Política de texto",
    ruleVersion: "Revisión",
    ruleAsOf: "Políticas vigentes el",
  },
};
for (const [language, values] of Object.entries(words))
  i18n.addResourceBundle(language, "translation", values, true, false);
type Rule = components["schemas"]["RuleOutput"];
export function Policies({ property, gm }: { property: string; gm: boolean }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const base = `properties/${property}/policies/`;
  const [unit, setUnit] = useState("policy");
  const [day, setDay] = useState(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Los_Angeles",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date()),
  );
  const history = useQuery({
    queryKey: ["policies", property, "history"],
    queryFn: () => listAll<Rule>(base),
  });
  const active = useQuery({
    queryKey: ["policies", property, day],
    queryFn: () => listAll<Rule>(`${base}?effective_on=${day}`),
    enabled: !!day,
  });
  const save = useMutation({
    mutationFn: (data: Record<string, string>) =>
      write(base, {
        ...data,
        unit,
        value: unit === "policy" ? null : data.value,
        currency: unit === "fixed" ? data.currency : "",
        verified_at: new Date(data.verified_at).toISOString(),
        version:
          history.data?.find(
            (row) =>
              row.key === data.key &&
              row.effective_from === data.effective_from,
          )?.version ?? 0,
      }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["policies", property] }),
  });
  const field = (
    name: string,
    label: string,
    type = "text",
    required = true,
  ) => (
    <TextField
      name={name}
      label={t(label)}
      type={type}
      required={required}
      slotProps={{
        inputLabel: { shrink: true },
        htmlInput: type === "number" ? { min: 0, step: "0.0001" } : {},
      }}
    />
  );
  const cards = (rows: Rule[] | undefined) =>
    rows?.map((row) => (
      <Card key={row.id}>
        <CardContent>
          <Stack spacing={1}>
            <Typography variant="h6">
              {row.key} · {row.title}
            </Typography>
            <Typography>
              {row.effective_from} · {t("ruleVersion")} {row.version}
            </Typography>
            <Typography>
              {row.value ?? "—"} {row.currency} {t(row.unit)}
            </Typography>
            <Typography>{row.applicability}</Typography>
            <a href={row.source_url} target="_blank" rel="noopener noreferrer">
              {row.source_url}
            </a>
            <Typography>
              {t("ruleVerified")}: {new Date(row.verified_at).toLocaleString()}
            </Typography>
            <Typography>{row.change_reason}</Typography>
          </Stack>
        </CardContent>
      </Card>
    ));
  return (
    <Stack spacing={3} sx={{ mt: 3 }}>
      <Typography variant="h5">{t("propertyRules")}</Typography>
      <Alert severity="info">{t("ruleHelp")}</Alert>
      <TextField
        label={t("ruleAsOf")}
        type="date"
        value={day}
        onChange={(e) => setDay(e.target.value)}
        slotProps={{ inputLabel: { shrink: true } }}
      />
      {(history.error || active.error || save.error) && (
        <Alert severity="error">
          {(history.error || active.error || save.error)?.message}
        </Alert>
      )}
      {active.data?.length === 0 && <Typography>{t("ruleEmpty")}</Typography>}
      {cards(active.data)}
      {gm && (
        <Stack
          component="form"
          spacing={2}
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(
              Object.fromEntries(new FormData(e.currentTarget)) as Record<
                string,
                string
              >,
            );
          }}
        >
          {field("key", "ruleKey")}
          {field("title", "ruleTitle")}
          {field("effective_from", "ruleDate", "date")}
          <TextField
            select
            label={t("ruleUnit")}
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
          >
            {["policy", "percent", "fixed"].map((value) => (
              <MenuItem key={value} value={value}>
                {t(value)}
              </MenuItem>
            ))}
          </TextField>
          {unit !== "policy" && field("value", "ruleValue", "number")}
          {unit === "fixed" && field("currency", "ruleCurrency")}
          {field("applicability", "ruleApplies")}
          {field("source_url", "ruleSource", "url")}
          {field("verified_at", "ruleVerified", "datetime-local")}
          {field("change_reason", "ruleReason")}
          <Button
            type="submit"
            variant="contained"
            disabled={save.isPending || history.isPending || history.isError}
          >
            {t("ruleRecord")}
          </Button>
        </Stack>
      )}
      <details>
        <summary>{t("ruleHistory")}</summary>
        <Stack spacing={2}>{cards(history.data)}</Stack>
      </details>
    </Stack>
  );
}
