import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import type { components } from "../../../packages/contracts/api";
import { download, get } from "./api";
import i18n from "./i18n";

i18n.addResourceBundle(
  "en",
  "translation",
  {
    completionReport: "Checklist completion report",
    completionHelp:
      "Current status of checklists assigned in this date range. Employees see their own work; supervisors see their department. Reopened checklists appear as returned. Overdue counts reflect the current time.",
    completionStart: "First shift date",
    completionEnd: "Last shift date",
    completionGenerate: "View report",
    completionEmpty: "No checklists were assigned in this date range.",
    completionAssigned: "Assigned",
    completionEmployee: "Employee",
    completionTotal: "Total",
    completionAsOf: "Status checked",
    completionExportHelp:
      "Exports refresh the current status for this date range.",
  },
  true,
  true,
);
i18n.addResourceBundle(
  "es",
  "translation",
  {
    completionReport: "Informe de listas completadas",
    completionHelp:
      "Estado actual de las listas asignadas en estas fechas. Cada empleado ve su trabajo; los supervisores ven su departamento. Las listas reabiertas aparecen como devueltas. Los vencimientos se calculan al momento actual.",
    completionStart: "Primera fecha de turno",
    completionEnd: "Última fecha de turno",
    completionGenerate: "Ver informe",
    completionEmpty: "No hay listas asignadas en estas fechas.",
    completionAssigned: "Asignadas",
    completionEmployee: "Empleado",
    completionTotal: "Total",
    completionAsOf: "Estado consultado",
    completionExportHelp:
      "Las exportaciones actualizan el estado actual para estas fechas.",
  },
  true,
  true,
);

export function CompletionReport({
  property,
  onClose,
}: {
  property: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [start, setStart] = useState(`${today.slice(0, 7)}-01`);
  const [end, setEnd] = useState(today);
  const report = useMutation({
    mutationFn: () =>
      get<components["schemas"]["CompletionOutput"]>(
        `properties/${property}/checklists/completion/?start_date=${start}&end_date=${end}`,
      ),
  });
  const file = useMutation({
    mutationFn: (kind: string) =>
      download(
        `properties/${property}/checklists/completion/export/${kind}/?start_date=${report.data!.start_date}&end_date=${report.data!.end_date}`,
        `checklist-completion.${kind}`,
      ),
  });
  const columns = [
    "assigned",
    "draft",
    "returned",
    "submitted",
    "reviewed",
    "approved",
    "overdue",
  ] as const;
  return (
    <Dialog open fullWidth maxWidth="lg" onClose={onClose}>
      <DialogTitle>{t("completionReport")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography color="text.secondary">{t("completionHelp")}</Typography>
          <Stack
            component="form"
            direction={{ xs: "column", sm: "row" }}
            spacing={2}
            onSubmit={(e) => {
              e.preventDefault();
              report.mutate();
            }}
          >
            <TextField
              required
              type="date"
              label={t("completionStart")}
              value={start}
              disabled={report.isPending}
              onChange={(e) => {
                setStart(e.target.value);
                report.reset();
              }}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <TextField
              required
              type="date"
              label={t("completionEnd")}
              value={end}
              disabled={report.isPending}
              onChange={(e) => {
                setEnd(e.target.value);
                report.reset();
              }}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <Button
              type="submit"
              variant="contained"
              disabled={report.isPending}
            >
              {report.isPending ? t("loading") : t("completionGenerate")}
            </Button>
          </Stack>
          {(report.error || file.error) && (
            <Alert severity="error">
              {(report.error || file.error)?.message}
            </Alert>
          )}
          {report.data && (
            <>
              <Typography>
                {report.data.property_name} &middot; {t("completionAsOf")}:{" "}
                {new Date(report.data.generated_at).toLocaleString()}
              </Typography>
              {report.data.employees.length === 0 && (
                <Alert severity="info">{t("completionEmpty")}</Alert>
              )}
              <Box sx={{ overflowX: "auto" }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>{t("completionEmployee")}</TableCell>
                      {columns.map((key) => (
                        <TableCell key={key}>
                          {t(key === "assigned" ? "completionAssigned" : key)}
                        </TableCell>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {report.data.employees.map((row) => (
                      <TableRow key={row.user_id}>
                        <TableCell>{row.username}</TableCell>
                        {columns.map((key) => (
                          <TableCell key={key}>{row[key]}</TableCell>
                        ))}
                      </TableRow>
                    ))}
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700 }}>
                        {t("completionTotal")}
                      </TableCell>
                      {columns.map((key) => (
                        <TableCell key={key} sx={{ fontWeight: 700 }}>
                          {report.data!.totals[key]}
                        </TableCell>
                      ))}
                    </TableRow>
                  </TableBody>
                </Table>
              </Box>
              <Typography variant="caption" color="text.secondary">
                {t("completionExportHelp")}
              </Typography>
              <Stack direction="row" spacing={1}>
                {["pdf", "xlsx"].map((kind) => (
                  <Button
                    key={kind}
                    onClick={() => file.mutate(kind)}
                    disabled={file.isPending}
                  >
                    {kind.toUpperCase()}
                  </Button>
                ))}
              </Stack>
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("close")}</Button>
      </DialogActions>
    </Dialog>
  );
}
