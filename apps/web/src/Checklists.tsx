import { useState } from "react";
import { CompletionReport } from "./CompletionReport";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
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
import {
  ApiError,
  get,
  write,
  upload,
  download,
  listAll,
  type Page,
} from "./api";
import i18n from "./i18n";

i18n.addResourceBundle(
  "en",
  "translation",
  {
    templates: "Checklist templates",
    qualityWalks: "Quality walks",
    qualityStarter: "Add quality walk draft",
    qualityKind: "Template type",
    qualitySectionEn: "Section (English)",
    qualitySectionEs: "Section (Spanish)",
    qualityPass: "Pass",
    qualityFail: "Fail",
    qualityScore: "Live score",
    qualityScoringHelp:
      "Pass / (pass + fail). N/A and waived items are excluded. The score is saved at submission; each failed item creates a follow-up in Work queues.",
    qualityFollowUp: "Follow-up task",
    qualityStandard: "Shift checklist",
    newTemplate: "New template",
    templateEffectiveFrom: "First shift date (optional)",
    templateEffectiveHelp:
      "Leave blank for no date restriction. Earlier assignments keep their original version.",
    starterDrafts: "Add breakfast / laundry drafts",
    publish: "Publish",
    newVersion: "New version",
    assignChecklist: "Assign checklist",
    titleEnglish: "Title in English",
    titleSpanish: "Title in Spanish",
    templateKey: "Template code",
    version: "Version",
    shift: "Shift",
    weekdays: "Shift-start weekdays",
    itemEnglish: "Task in English",
    itemSpanish: "Task in Spanish",
    addItem: "Add task",
    photoRequired: "Photo required",
    inventoryRequired: "Inventory required",
    monday: "Monday",
    tuesday: "Tuesday",
    wednesday: "Wednesday",
    thursday: "Thursday",
    friday: "Friday",
    saturday: "Saturday",
    sunday: "Sunday",
    businessDate: "Shift-start date",
    employeeSelect: "Assigned employee",
    open: "Open",
    status: "Status",
    submit: "Submit for review",
    retrySubmission: "Retry submission",
    uncertainSubmission:
      "The submission response was interrupted. Retry to recover the same submission; your answers are held unchanged.",
    saveProgress: "Save progress",
    done: "Done",
    na: "Not applicable",
    exception: "Exception",
    unanswered: "Not answered",
    reason: "Reason / notes",
    uploadPhoto: "Upload photo",
    photoSafety:
      "Only operational evidence. Do not upload guests, identity documents, full card numbers or personal belongings.",
    draft: "Draft",
    submitted: "Submitted",
    reviewed: "Supervisor reviewed",
    approved: "Approved",
    returned: "Returned for correction",
    review: "Supervisor review",
    approve: "GM approval",
    return: "Return for correction",
    reopen: "Reopen",
    waive: "GM waiver",
    history: "Submission history",
    handover: "Handover",
    resolve: "Resolve",
    resolution: "Resolution",
    overdue: "Overdue",
    assignedWork: "Assigned work",
    published: "Published",
    saved: "Saved",
    waiverReason: "Waiver reason",
    templateHelp:
      "Publishing freezes this version. New changes require a new version.",
    defaultShifts:
      "Default shifts: AM 07:00–15:00, PM 15:00–23:00, NA 23:00–07:00. Select the date the shift starts.",
  },
  true,
  true,
);
i18n.addResourceBundle(
  "es",
  "translation",
  {
    templates: "Plantillas de tareas",
    qualityWalks: "Recorridos de calidad",
    qualityStarter: "Agregar borrador de calidad",
    qualityKind: "Tipo de plantilla",
    qualitySectionEn: "Secci\u00f3n (ingl\u00e9s)",
    qualitySectionEs: "Secci\u00f3n (espa\u00f1ol)",
    qualityPass: "Cumple",
    qualityFail: "No cumple",
    qualityScore: "Puntuaci\u00f3n actual",
    qualityScoringHelp:
      "Cumple / (cumple + no cumple). Se excluyen N/A y exenciones. Se guarda al enviar; cada fallo crea una tarea de seguimiento.",
    qualityFollowUp: "Tarea de seguimiento",
    qualityStandard: "Lista de turno",
    newTemplate: "Nueva plantilla",
    templateEffectiveFrom: "Primera fecha de turno (opcional)",
    templateEffectiveHelp:
      "Deja en blanco para no limitar fechas. Las asignaciones anteriores conservan su versi\u00f3n original.",
    starterDrafts: "Agregar borradores de desayuno / lavandería",
    publish: "Publicar",
    newVersion: "Nueva versión",
    assignChecklist: "Asignar lista",
    titleEnglish: "Título en inglés",
    titleSpanish: "Título en español",
    templateKey: "Código de plantilla",
    version: "Versión",
    shift: "Turno",
    weekdays: "Días de inicio del turno",
    itemEnglish: "Tarea en inglés",
    itemSpanish: "Tarea en español",
    addItem: "Agregar tarea",
    photoRequired: "Foto obligatoria",
    inventoryRequired: "Inventario obligatorio",
    monday: "Lunes",
    tuesday: "Martes",
    wednesday: "Miércoles",
    thursday: "Jueves",
    friday: "Viernes",
    saturday: "Sábado",
    sunday: "Domingo",
    businessDate: "Fecha de inicio del turno",
    employeeSelect: "Empleado asignado",
    open: "Abrir",
    status: "Estado",
    submit: "Enviar a revisión",
    retrySubmission: "Reintentar envío",
    uncertainSubmission:
      "Se interrumpió la respuesta del envío. Reintente para recuperar el mismo envío; sus respuestas se mantienen sin cambios.",
    saveProgress: "Guardar avance",
    done: "Hecho",
    na: "No aplica",
    exception: "Excepción",
    unanswered: "Sin respuesta",
    reason: "Motivo / notas",
    uploadPhoto: "Subir foto",
    photoSafety:
      "Solo evidencia operativa. No subas huéspedes, documentos de identidad, números completos de tarjetas ni pertenencias personales.",
    draft: "Borrador",
    submitted: "Enviado",
    reviewed: "Revisado por supervisor",
    approved: "Aprobado",
    returned: "Devuelto para corrección",
    review: "Revisión del supervisor",
    approve: "Aprobación del gerente",
    return: "Devolver para corrección",
    reopen: "Reabrir",
    waive: "Exención del gerente",
    history: "Historial de envíos",
    handover: "Entrega de turno",
    resolve: "Resolver",
    resolution: "Resolución",
    overdue: "Vencido",
    assignedWork: "Trabajo asignado",
    published: "Publicado",
    saved: "Guardado",
    waiverReason: "Motivo de exención",
    templateHelp:
      "Publicar fija esta versión. Los cambios requieren una nueva versión.",
    defaultShifts:
      "Turnos iniciales: AM 07:00–15:00, PM 15:00–23:00, NA 23:00–07:00. Selecciona la fecha de inicio.",
  },
  true,
  true,
);

type Template = components["schemas"]["TemplateOutput"];
type Assignment = components["schemas"]["AssignmentOutput"];
type Item = components["schemas"]["ItemInput"];
type Answer = {
  state: "done" | "na" | "exception" | "";
  reason: string;
  evidence_ids: string[];
};
const departments = [
  "front_desk",
  "night_audit",
  "housekeeping",
  "maintenance",
  "breakfast",
  "laundry",
  "accounting",
];
const dayNames = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];
const blankItem = (index: number): Item => ({
  key: `task-${index}`,
  label_en: "",
  label_es: "",
  section_en: "General",
  section_es: "General",
  photo_required: false,
  inventory_required: false,
});

function TemplateEditor({
  property,
  quality = false,
  initial,
  onClose,
}: {
  property: string;
  initial?: Template;
  quality?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [form, setForm] = useState({
    key: initial?.key ?? "",
    version: initial ? initial.version + 1 : 1,
    kind: initial?.kind ?? (quality ? "quality_walk" : "checklist"),
    title_en: initial?.title_en ?? "",
    title_es: initial?.title_es ?? "",
    department: initial?.department ?? "front_desk",
    shift: initial?.shift ?? "AM",
    effective_from: initial?.effective_from ?? "",
    weekdays: initial?.weekdays ?? [0, 1, 2, 3, 4, 5, 6],
    items: initial?.items ?? [blankItem(1)],
  });
  const mutation = useMutation({
    mutationFn: () =>
      write(`properties/${property}/templates/`, {
        ...form,
        effective_from: form.effective_from || null,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["templates", property] });
      onClose();
    },
  });
  const editItem = (index: number, data: Partial<Item>) =>
    setForm({
      ...form,
      items: form.items.map((item, i) =>
        i === index ? { ...item, ...data } : item,
      ),
    });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>{t("newTemplate")}</DialogTitle>
      <DialogContent>
        <Stack
          component="form"
          id="template-form"
          spacing={2}
          sx={{ pt: 1 }}
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
        >
          {mutation.isError && (
            <Alert severity="error">{mutation.error.message}</Alert>
          )}
          <Typography>{t("templateHelp")}</Typography>
          <Stack direction="row" spacing={2}>
            <TextField
              label={t("templateKey")}
              required
              value={form.key}
              onChange={(e) => setForm({ ...form, key: e.target.value })}
            />
            <TextField
              label={t("version")}
              type="number"
              required
              slotProps={{ htmlInput: { min: 1 } }}
              value={form.version}
              onChange={(e) =>
                setForm({ ...form, version: Number(e.target.value) })
              }
            />
          </Stack>
          <TextField
            label={t("titleEnglish")}
            required
            value={form.title_en}
            onChange={(e) => setForm({ ...form, title_en: e.target.value })}
          />
          <TextField
            label={t("titleSpanish")}
            required
            value={form.title_es}
            onChange={(e) => setForm({ ...form, title_es: e.target.value })}
          />
          <Stack direction="row" spacing={2}>
            <TextField
              select
              label={t("department")}
              value={form.department}
              sx={{ minWidth: 180 }}
              onChange={(e) =>
                setForm({
                  ...form,
                  department: e.target.value as Template["department"],
                })
              }
            >
              {departments.map((d) => (
                <MenuItem key={d} value={d}>
                  {t(d)}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label={t("shift")}
              value={form.shift}
              sx={{ minWidth: 120 }}
              onChange={(e) =>
                setForm({ ...form, shift: e.target.value as Template["shift"] })
              }
            >
              {["AM", "PM", "NA"].map((s) => (
                <MenuItem key={s} value={s}>
                  {s}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          <TextField
            label={t("templateEffectiveFrom")}
            type="date"
            value={form.effective_from}
            onChange={(e) =>
              setForm({ ...form, effective_from: e.target.value })
            }
            slotProps={{ inputLabel: { shrink: true } }}
            helperText={t("templateEffectiveHelp")}
          />
          <TextField
            select
            label={t("qualityKind")}
            value={form.kind}
            onChange={(e) =>
              setForm({
                ...form,
                kind: e.target.value as NonNullable<Template["kind"]>,
              })
            }
          >
            <MenuItem value="checklist">{t("qualityStandard")}</MenuItem>
            <MenuItem value="quality_walk">{t("qualityWalks")}</MenuItem>
          </TextField>
          <Typography>{t("weekdays")}</Typography>
          <Box>
            {dayNames.map((day, i) => (
              <FormControlLabel
                key={day}
                label={t(day)}
                control={
                  <Checkbox
                    checked={form.weekdays.includes(i)}
                    onChange={(_, checked) =>
                      setForm({
                        ...form,
                        weekdays: checked
                          ? [...form.weekdays, i]
                          : form.weekdays.filter((d) => d !== i),
                      })
                    }
                  />
                }
              />
            ))}
          </Box>
          {form.items.map((item, index) => (
            <Card key={index}>
              <CardContent>
                <Stack spacing={2}>
                  <TextField
                    label={`${index + 1}. ${t("itemEnglish")}`}
                    required
                    value={item.label_en}
                    onChange={(e) =>
                      editItem(index, { label_en: e.target.value })
                    }
                  />
                  <TextField
                    label={t("itemSpanish")}
                    required
                    value={item.label_es}
                    onChange={(e) =>
                      editItem(index, { label_es: e.target.value })
                    }
                  />
                  {form.kind === "quality_walk" && (
                    <>
                      <TextField
                        label={t("qualitySectionEn")}
                        value={item.section_en ?? ""}
                        onChange={(e) =>
                          editItem(index, { section_en: e.target.value })
                        }
                      />
                      <TextField
                        label={t("qualitySectionEs")}
                        value={item.section_es ?? ""}
                        onChange={(e) =>
                          editItem(index, { section_es: e.target.value })
                        }
                      />
                    </>
                  )}
                  <Stack direction="row">
                    <FormControlLabel
                      label={t("photoRequired")}
                      control={
                        <Checkbox
                          checked={!!item.photo_required}
                          onChange={(_, value) =>
                            editItem(index, { photo_required: value })
                          }
                        />
                      }
                    />
                    <FormControlLabel
                      label={t("inventoryRequired")}
                      control={
                        <Checkbox
                          checked={!!item.inventory_required}
                          onChange={(_, value) =>
                            editItem(index, { inventory_required: value })
                          }
                        />
                      }
                    />
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
          ))}
          <Button
            onClick={() =>
              setForm({
                ...form,
                items: [...form.items, blankItem(form.items.length + 1)],
              })
            }
          >
            {t("addItem")}
          </Button>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("cancel")}</Button>
        <Button
          type="submit"
          form="template-form"
          disabled={mutation.isPending}
        >
          {t("save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function AssignDialog({
  quality = false,
  property,
  onClose,
}: {
  quality?: boolean;
  property: string;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const [template, setTemplate] = useState("");
  const [employee, setEmployee] = useState("");
  const [date, setDate] = useState("");
  const templates = useQuery({
    queryKey: ["templates", property],
    queryFn: () => listAll<Template>(`properties/${property}/templates/`),
  });
  const people = useQuery({
    queryKey: ["participants", property],
    queryFn: () =>
      listAll<components["schemas"]["ParticipantOutput"]>(
        `properties/${property}/participants/`,
      ),
  });
  const mutation = useMutation({
    mutationFn: () =>
      write(`properties/${property}/checklists/`, {
        template_id: Number(template),
        assignee_id: Number(employee),
        business_date: date,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["checklists", property] });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth>
      <DialogTitle>{t("assignChecklist")}</DialogTitle>
      <DialogContent>
        <Stack
          component="form"
          id="assignment-form"
          spacing={3}
          sx={{ pt: 2 }}
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
        >
          <Typography>{t("defaultShifts")}</Typography>
          {mutation.isError && (
            <Alert severity="error">{mutation.error.message}</Alert>
          )}
          {(templates.isError || people.isError) && (
            <Alert severity="error">{t("unavailable")}</Alert>
          )}
          <TextField
            select
            required
            label={t("templates")}
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
          >
            {templates.data
              ?.filter(
                (row) =>
                  row.published && (!quality || row.kind === "quality_walk"),
              )
              .map((row) => (
                <MenuItem key={row.id} value={row.id}>
                  {i18n.language === "es" ? row.title_es : row.title_en} · v
                  {row.version} · {row.shift}
                </MenuItem>
              ))}
          </TextField>
          <TextField
            select
            required
            label={t("employeeSelect")}
            value={employee}
            onChange={(e) => setEmployee(e.target.value)}
          >
            {people.data?.map((row) => (
              <MenuItem key={row.user_id} value={row.user_id}>
                {row.username} · {t(row.department)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            required
            label={t("businessDate")}
            type="date"
            slotProps={{ inputLabel: { shrink: true } }}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("cancel")}</Button>
        <Button
          type="submit"
          form="assignment-form"
          disabled={mutation.isPending}
        >
          {t("save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function ChecklistEditor({
  property,
  record,
  username,
  role,
  onClose,
}: {
  property: string;
  record: Assignment;
  username: string;
  role: string;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const [assignment, setAssignment] = useState(record);
  const [answers, setAnswers] = useState<Record<string, Answer>>(
    record.answers as Record<string, Answer>,
  );
  const [reason, setReason] = useState("");
  const [waiverKey, setWaiverKey] = useState("");
  const [history, setHistory] = useState(false);
  const [pendingSubmit, setPendingSubmit] = useState<{
    version: number;
    idempotency_key: string;
  } | null>(null);
  const editable =
    assignment.assignee_name === username &&
    ["draft", "returned"].includes(assignment.status) &&
    !pendingSubmit;
  const revisions = useQuery({
    queryKey: ["history", property, record.id],
    queryFn: () =>
      listAll<components["schemas"]["SubmissionOutput"]>(
        `properties/${property}/checklists/${record.id}/history/`,
      ),
    enabled: history,
  });
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ["checklists", property] });
    void client.invalidateQueries({ queryKey: ["summary", property] });
  };
  const save = useMutation({
    mutationFn: () =>
      write<Assignment>(
        `properties/${property}/checklists/${assignment.id}/`,
        {
          version: assignment.version,
          answers: Object.fromEntries(
            Object.entries(answers).filter(([, value]) => value.state),
          ),
        },
        "PATCH",
      ),
    onSuccess: (value) => {
      setAssignment(value);
      refresh();
    },
  });
  const submit = useMutation({
    mutationFn: async () => {
      let attempt = pendingSubmit;
      if (!attempt) {
        const saved = await write<Assignment>(
          `properties/${property}/checklists/${assignment.id}/`,
          {
            version: assignment.version,
            answers: Object.fromEntries(
              Object.entries(answers).filter(([, value]) => value.state),
            ),
          },
          "PATCH",
        );
        setAssignment(saved);
        attempt = {
          version: saved.version,
          idempotency_key: crypto.randomUUID(),
        };
        setPendingSubmit(attempt);
      }
      return write(
        `properties/${property}/checklists/${assignment.id}/submit/`,
        attempt,
      );
    },
    onError: (error) => {
      if (
        error instanceof ApiError &&
        error.status >= 400 &&
        error.status < 500
      )
        setPendingSubmit(null);
      refresh();
    },
    onSuccess: () => {
      refresh();
      onClose();
    },
  });
  const action = useMutation({
    mutationFn: (decision: string) =>
      write<Assignment>(
        `properties/${property}/checklists/${assignment.id}/review/`,
        { version: assignment.version, decision, reason },
      ),
    onSuccess: (value) => {
      setAssignment(value);
      refresh();
    },
  });
  const waive = useMutation({
    mutationFn: () =>
      write<Assignment>(
        `properties/${property}/checklists/${assignment.id}/waive/`,
        { version: assignment.version, item_key: waiverKey, reason },
      ),
    onSuccess: (value) => {
      setAssignment(value);
      refresh();
    },
  });
  const photo = useMutation({
    mutationFn: async ({ key, file }: { key: string; file: File }) => {
      const form = new FormData();
      form.append("item_key", key);
      form.append("file", file);
      return {
        key,
        result: await upload<components["schemas"]["EvidenceOutput"]>(
          `properties/${property}/checklists/${assignment.id}/photos/`,
          form,
        ),
      };
    },
    onSuccess: ({ key, result }) =>
      setAnswers((current) => ({
        ...current,
        [key]: {
          ...(current[key] ?? { state: "", reason: "", evidence_ids: [] }),
          evidence_ids: [...(current[key]?.evidence_ids ?? []), result.id],
        },
      })),
  });
  const downloading = useMutation({
    mutationFn: (id: string) =>
      download(`properties/${property}/evidence/${id}/`, "evidence.jpg"),
  });
  const busy =
    save.isPending ||
    submit.isPending ||
    action.isPending ||
    photo.isPending ||
    waive.isPending;
  const error =
    save.error ||
    submit.error ||
    action.error ||
    photo.error ||
    waive.error ||
    downloading.error;
  const updateAnswer = (key: string, partial: Partial<Answer>) =>
    setAnswers({
      ...answers,
      [key]: {
        ...(answers[key] ?? { state: "", reason: "", evidence_ids: [] }),
        ...partial,
      },
    });
  return (
    <Dialog open fullWidth maxWidth="md" onClose={busy ? undefined : onClose}>
      <DialogTitle>
        {i18n.language === "es"
          ? assignment.template.title_es
          : assignment.template.title_en}{" "}
        · {assignment.business_date}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={3} sx={{ pt: 1 }}>
          <Chip label={t(assignment.status)} />
          {assignment.template.kind === "quality_walk" && (
            <Alert severity="info">
              {t("qualityScore")}:{" "}
              {(() => {
                const included = assignment.template.items.filter(
                  (item) =>
                    !(assignment.waivers as Record<string, unknown>)[
                      item.key
                    ] &&
                    ["done", "exception"].includes(answers[item.key]?.state),
                );
                return included.length
                  ? `${Math.round((100 * included.filter((item) => answers[item.key]?.state === "done").length) / included.length)}%`
                  : "\u2014";
              })()}
              <Typography variant="body2">{t("qualityScoringHelp")}</Typography>
            </Alert>
          )}
          {assignment.quality_findings?.map((finding) => (
            <Typography key={finding.item_key}>
              {t("qualityFollowUp")} #{finding.work_id}: {finding.item_key} (
              {t(finding.status)})
            </Typography>
          ))}
          {error && <Alert severity="error">{error.message}</Alert>}
          {pendingSubmit && submit.isError && (
            <Alert severity="warning">{t("uncertainSubmission")}</Alert>
          )}
          <Alert severity="info">{t("photoSafety")}</Alert>
          {assignment.template.items.map((item) => (
            <Card key={item.key}>
              <CardContent>
                <Stack spacing={2}>
                  {assignment.template.kind === "quality_walk" && (
                    <Typography variant="overline" color="text.secondary">
                      {i18n.language === "es"
                        ? item.section_es
                        : item.section_en}
                    </Typography>
                  )}
                  <Typography variant="h6">
                    {i18n.language === "es" ? item.label_es : item.label_en}
                  </Typography>
                  {(assignment.waivers as Record<string, { reason: string }>)[
                    item.key
                  ] && (
                    <Alert severity="warning">
                      {t("waive")}:{" "}
                      {
                        (
                          assignment.waivers as Record<
                            string,
                            { reason: string }
                          >
                        )[item.key].reason
                      }
                    </Alert>
                  )}
                  <TextField
                    select
                    label={t("status")}
                    value={answers[item.key]?.state ?? ""}
                    disabled={!editable || busy}
                    onChange={(e) =>
                      updateAnswer(item.key, {
                        state: e.target.value as Answer["state"],
                      })
                    }
                  >
                    <MenuItem value="" disabled>
                      {t("unanswered")}
                    </MenuItem>
                    {["done", "na", "exception"].map((state) => (
                      <MenuItem key={state} value={state}>
                        {t(
                          assignment.template.kind === "quality_walk"
                            ? state === "done"
                              ? "qualityPass"
                              : state === "exception"
                                ? "qualityFail"
                                : state
                            : state,
                        )}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    label={t("reason")}
                    multiline
                    value={answers[item.key]?.reason ?? ""}
                    disabled={!editable || busy}
                    onChange={(e) =>
                      updateAnswer(item.key, { reason: e.target.value })
                    }
                  />
                  {item.photo_required && (
                    <Typography variant="body2">
                      {t("photoRequired")}
                    </Typography>
                  )}
                  {editable && (
                    <Button component="label" disabled={busy}>
                      {t("uploadPhoto")}
                      <input
                        hidden
                        type="file"
                        accept="image/jpeg,image/png"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) photo.mutate({ key: item.key, file });
                          e.target.value = "";
                        }}
                      />
                    </Button>
                  )}
                  <Stack direction="row">
                    {answers[item.key]?.evidence_ids.map((id, index) => (
                      <Button key={id} onClick={() => downloading.mutate(id)}>
                        {t("open")} {index + 1}
                      </Button>
                    ))}
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
          ))}
          {role === "gm" &&
            ["draft", "returned"].includes(assignment.status) && (
              <Stack spacing={2}>
                <TextField
                  select
                  label={t("waive")}
                  value={waiverKey}
                  onChange={(e) => setWaiverKey(e.target.value)}
                >
                  {assignment.template.items.map((item) => (
                    <MenuItem key={item.key} value={item.key}>
                      {i18n.language === "es" ? item.label_es : item.label_en}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  label={t("waiverReason")}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <Button
                  disabled={busy || !reason.trim() || !waiverKey}
                  onClick={() => waive.mutate()}
                >
                  {t("waive")}
                </Button>
              </Stack>
            )}
          {role !== "employee" &&
            ["submitted", "reviewed", "approved"].includes(
              assignment.status,
            ) && (
              <Stack spacing={2}>
                <TextField
                  label={t("reason")}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <Stack direction="row">
                  {(assignment.status === "approved"
                    ? role === "gm"
                      ? ["reopen"]
                      : []
                    : role === "gm"
                      ? ["approve", "return"]
                      : ["review", "return"]
                  ).map((decision) => (
                    <Button
                      key={decision}
                      disabled={
                        busy ||
                        (["return", "reopen"].includes(decision) &&
                          !reason.trim())
                      }
                      onClick={() => action.mutate(decision)}
                    >
                      {t(decision)}
                    </Button>
                  ))}
                </Stack>
              </Stack>
            )}
          <Button onClick={() => setHistory(!history)}>{t("history")}</Button>
          {history &&
            revisions.data?.map((row) => (
              <Card key={row.id}>
                <CardContent>
                  <Typography>
                    {t("version")} {row.revision} ·{" "}
                    {new Date(row.submitted_at).toLocaleString()}
                  </Typography>
                  {Object.entries(
                    (row.snapshot as { answers: Record<string, Answer> })
                      .answers,
                  ).map(([key, value]) => (
                    <Typography key={key}>
                      {key}: {t(value.state)} — {value.reason}
                    </Typography>
                  ))}
                </CardContent>
              </Card>
            ))}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          {t("close")}
        </Button>
        {(editable || pendingSubmit) && (
          <>
            <Button
              onClick={() => save.mutate()}
              disabled={busy || !!pendingSubmit}
            >
              {t("saveProgress")}
            </Button>
            <Button
              variant="contained"
              onClick={() => submit.mutate()}
              disabled={busy}
            >
              {t(pendingSubmit ? "retrySubmission" : "submit")}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}

export function Checklists({
  quality = false,
  property,
  username,
  role,
}: {
  property: string;
  username: string;
  role: string;
  quality?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [active, setActive] = useState<Assignment | null>(null);
  const [templateEditor, setTemplateEditor] = useState<Template | boolean>(
    false,
  );
  const [assigning, setAssigning] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showCompletion, setShowCompletion] = useState(false);
  const list = useQuery({
    queryKey: ["checklists", property, page, quality],
    queryFn: ({ signal }) =>
      get<Page<Assignment>>(
        `properties/${property}/checklists/?page=${page}${quality ? "&kind=quality_walk" : ""}`,
        true,
        signal,
      ),
  });
  const templates = useQuery({
    queryKey: ["templates", property],
    queryFn: () => listAll<Template>(`properties/${property}/templates/`),
    enabled: showTemplates,
  });
  const summary = useQuery({
    queryKey: ["summary", property],
    queryFn: () =>
      get<components["schemas"]["SummaryOutput"]>(
        `properties/${property}/summary/`,
      ),
  });
  const publish = useMutation({
    mutationFn: (id: number) =>
      write(`properties/${property}/templates/${id}/publish/`, {}),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["templates", property] }),
  });
  const starters = useMutation({
    mutationFn: () =>
      write(
        `properties/${property}/templates/${quality ? "quality-starter" : "starter-drafts"}/`,
        {},
      ),
    onSuccess: () => {
      setShowTemplates(true);
      void client.invalidateQueries({ queryKey: ["templates", property] });
    },
  });
  return (
    <Box sx={{ mt: 3 }}>
      <Stack
        direction="row"
        spacing={2}
        useFlexGap
        sx={{ mb: 3, flexWrap: "wrap" }}
      >
        <Button onClick={() => setShowCompletion(true)}>
          {t("completionReport")}
        </Button>
        <Chip label={`${t("overdue")}: ${summary.data?.overdue ?? "—"}`} />
        {role !== "employee" && (
          <Button onClick={() => setAssigning(true)}>
            {t("assignChecklist")}
          </Button>
        )}
        {role === "gm" && (
          <>
            <Button onClick={() => setShowTemplates(!showTemplates)}>
              {t("templates")}
            </Button>
            <Button onClick={() => setTemplateEditor(true)}>
              {t("newTemplate")}
            </Button>
            <Button
              disabled={starters.isPending}
              onClick={() => starters.mutate()}
            >
              {t(quality ? "qualityStarter" : "starterDrafts")}
            </Button>
          </>
        )}
      </Stack>
      {(list.isError || templates.isError || summary.isError) && (
        <Alert severity="error">{t("unavailable")}</Alert>
      )}
      {publish.isError && (
        <Alert severity="error">{publish.error.message}</Alert>
      )}
      {starters.error && (
        <Alert severity="error">{starters.error.message}</Alert>
      )}
      {showCompletion && (
        <CompletionReport
          property={property}
          onClose={() => setShowCompletion(false)}
        />
      )}
      {showTemplates && (
        <Stack spacing={2} sx={{ mb: 3 }}>
          {templates.data
            ?.filter((row) => !quality || row.kind === "quality_walk")
            .map((row) => (
              <Card key={row.id}>
                <CardContent>
                  <Stack direction="row" spacing={2} alignItems="center">
                    <Typography sx={{ flexGrow: 1 }}>
                      {i18n.language === "es" ? row.title_es : row.title_en} · v
                      {row.version} · {row.shift}
                    </Typography>
                    <Chip label={t(row.published ? "published" : "draft")} />
                    {!row.published && (
                      <Button
                        disabled={publish.isPending}
                        onClick={() => publish.mutate(row.id)}
                      >
                        {t("publish")}
                      </Button>
                    )}
                    <Button onClick={() => setTemplateEditor(row)}>
                      {t("newVersion")}
                    </Button>
                  </Stack>
                </CardContent>
              </Card>
            ))}
        </Stack>
      )}
      <Box sx={{ overflowX: "auto" }}>
        <Table>
          <TableHead>
            <TableRow>
              {[
                "businessDate",
                "templates",
                "employeeSelect",
                "status",
                "action",
              ].map((k) => (
                <TableCell key={k}>{t(k)}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {list.data?.results.map((row) => (
              <TableRow key={row.id}>
                <TableCell>
                  {row.business_date} · {row.template.shift}
                </TableCell>
                <TableCell>
                  {i18n.language === "es"
                    ? row.template.title_es
                    : row.template.title_en}
                </TableCell>
                <TableCell>{row.assignee_name}</TableCell>
                <TableCell>{t(row.status)}</TableCell>
                <TableCell>
                  <Button onClick={() => setActive(row)}>{t("open")}</Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
      {list.data?.count === 0 && (
        <Typography sx={{ p: 3 }}>{t("empty")}</Typography>
      )}
      <Button disabled={!list.data?.previous} onClick={() => setPage(page - 1)}>
        {t("previous")}
      </Button>
      <Button disabled={!list.data?.next} onClick={() => setPage(page + 1)}>
        {t("next")}
      </Button>
      {templateEditor && (
        <TemplateEditor
          quality={quality}
          property={property}
          initial={
            typeof templateEditor === "object" ? templateEditor : undefined
          }
          onClose={() => setTemplateEditor(false)}
        />
      )}
      {assigning && (
        <AssignDialog
          quality={quality}
          property={property}
          onClose={() => setAssigning(false)}
        />
      )}
      {active && (
        <ChecklistEditor
          property={property}
          record={active}
          username={username}
          role={role}
          onClose={() => setActive(null)}
        />
      )}
    </Box>
  );
}

export function Handover({ property }: { property: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const query = useQuery({
    queryKey: ["handover", property, page],
    queryFn: () =>
      get<Page<components["schemas"]["HandoverOutput"]>>(
        `properties/${property}/handover/?page=${page}`,
      ),
  });
  const mutation = useMutation({
    mutationFn: () =>
      write(`properties/${property}/handover/${selected}/resolve/`, {
        resolution: reason,
      }),
    onSuccess: () => {
      setSelected(null);
      setReason("");
      void client.invalidateQueries({ queryKey: ["handover", property] });
    },
  });
  return (
    <Stack spacing={2} sx={{ mt: 3 }}>
      {query.isError && <Alert severity="error">{t("unavailable")}</Alert>}
      {query.data?.results.map((row) => (
        <Card key={row.id}>
          <CardContent>
            <Typography>{row.note}</Typography>
            {row.resolved_at ? (
              <Typography>
                {row.resolution} · {new Date(row.resolved_at).toLocaleString()}
              </Typography>
            ) : (
              <Button onClick={() => setSelected(row.id)}>
                {t("resolve")}
              </Button>
            )}
          </CardContent>
        </Card>
      ))}
      {query.data?.count === 0 && <Typography>{t("empty")}</Typography>}
      <Stack direction="row">
        <Button
          disabled={!query.data?.previous}
          onClick={() => setPage(page - 1)}
        >
          {t("previous")}
        </Button>
        <Button disabled={!query.data?.next} onClick={() => setPage(page + 1)}>
          {t("next")}
        </Button>
      </Stack>
      <Dialog
        open={selected !== null}
        onClose={() => setSelected(null)}
        fullWidth
      >
        <DialogTitle>{t("resolve")}</DialogTitle>
        <DialogContent>
          {mutation.isError && (
            <Alert severity="error">{mutation.error.message}</Alert>
          )}
          <TextField
            fullWidth
            multiline
            label={t("resolution")}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            sx={{ mt: 2 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelected(null)}>{t("cancel")}</Button>
          <Button
            disabled={!reason.trim() || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {t("save")}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
