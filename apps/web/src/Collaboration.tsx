import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { get, write, type Page, type Property } from "./api";
import type { components } from "../../../packages/contracts/api";
import i18n from "./i18n";

const en = {
  opsDiscussions: "Property discussions",
  opsMyWork: "My Work",
  opsTimeOff: "Time off",
  opsDiscussionHelp:
    "Share operational updates with this property's team. Keep guest, payment and private personnel information out of discussions.",
  opsMessage: "Message",
  opsPost: "Post update",
  opsReply: "Reply",
  opsReplies: "Replies",
  opsTask: "Create follow-up task",
  opsTaskLinked: "Linked task",
  opsBack: "Back to discussions",
  opsEmpty: "Nothing here yet.",
  opsPrevious: "Previous",
  opsNext: "Next",
  opsPage: "Page",
  opsOpen: "Open workspace",
  opsWorkHelp:
    "Your open work and reviews for the selected property. Up to 25 items per group; open the workspace for the complete list.",
  opsLeaveHelp:
    "Request full calendar days or hours for one day. Supervisors review; the GM decides. This records requests only and does not calculate leave balances, payroll or shift coverage. Requests apply to this property only.",
  opsRequest: "Request time off",
  opsStart: "Start date",
  opsEnd: "End date",
  opsHours: "Hours (leave blank for full days)",
  opsReason: "Brief reason (optional)",
  opsPrivacy:
    "Visible to your department supervisor and GM. Avoid medical or other sensitive details.",
  opsDays: "Full calendar days",
  opsDecisionNote: "Decision / cancellation note",
  opsSubmit: "Submit request",
  opsCancel: "Cancel request",
  opsReview: "Recommend to GM",
  opsApprove: "Approve",
  opsDecline: "Decline",
  opsSave: "Save decision",
  opsClose: "Close",
  opsAll: "Team requests",
  opsMine: "My requests",
  opsReload: "Refresh",
  opsDue: "Due",
  opsCreated: "Created",
  opsSuccess: "Saved.",
  myChecklists: "My checklists & quality walks",
  myTasks: "My tasks",
  myRooms: "My room assignments",
  myCases: "My chargebacks",
  myExpenses: "Expenses to finish",
  myLeave: "My time off",
  checklistReviews: "Checklist reviews",
  taskReviews: "Tasks to assign or verify",
  leaveReviews: "Time-off reviews",
  roomReviews: "Room inspections",
  expenseReviews: "Expense reviews",
  ops_pending: "Pending review",
  ops_reviewed: "Reviewed",
  ops_approved: "Approved",
  ops_declined: "Declined",
  ops_cancelled: "Cancelled",
};
const es: typeof en = {
  opsDiscussions: "Conversaciones de la propiedad",
  opsMyWork: "Mi trabajo",
  opsTimeOff: "Tiempo libre",
  opsDiscussionHelp:
    "Comparta novedades operativas con el equipo de esta propiedad. No publique datos de huéspedes, pagos ni información privada del personal.",
  opsMessage: "Mensaje",
  opsPost: "Publicar novedad",
  opsReply: "Responder",
  opsReplies: "Respuestas",
  opsTask: "Crear tarea de seguimiento",
  opsTaskLinked: "Tarea vinculada",
  opsBack: "Volver a conversaciones",
  opsEmpty: "Todavía no hay registros.",
  opsPrevious: "Anterior",
  opsNext: "Siguiente",
  opsPage: "Página",
  opsOpen: "Abrir sección",
  opsWorkHelp:
    "Su trabajo y revisiones pendientes en esta propiedad. Hasta 25 elementos por grupo; abra la sección para ver la lista completa.",
  opsLeaveHelp:
    "Solicite días completos o horas para un solo día. Los supervisores revisan y el gerente decide. No calcula saldos, nómina ni cobertura de turnos. La solicitud corresponde solo a esta propiedad.",
  opsRequest: "Solicitar tiempo libre",
  opsStart: "Fecha inicial",
  opsEnd: "Fecha final",
  opsHours: "Horas (en blanco para días completos)",
  opsReason: "Motivo breve (opcional)",
  opsPrivacy:
    "Visible para su supervisor y gerente. Evite datos médicos u otros detalles sensibles.",
  opsDays: "Días completos",
  opsDecisionNote: "Nota de decisión o cancelación",
  opsSubmit: "Enviar solicitud",
  opsCancel: "Cancelar solicitud",
  opsReview: "Recomendar al gerente",
  opsApprove: "Aprobar",
  opsDecline: "Rechazar",
  opsSave: "Guardar decisión",
  opsClose: "Cerrar",
  opsAll: "Solicitudes del equipo",
  opsMine: "Mis solicitudes",
  opsReload: "Actualizar",
  opsDue: "Vence",
  opsCreated: "Creado",
  opsSuccess: "Guardado.",
  myChecklists: "Mis listas e inspecciones",
  myTasks: "Mis tareas",
  myRooms: "Mis habitaciones",
  myCases: "Mis contracargos",
  myExpenses: "Gastos por completar",
  myLeave: "Mi tiempo libre",
  checklistReviews: "Revisiones de listas",
  taskReviews: "Tareas por asignar o verificar",
  leaveReviews: "Revisiones de tiempo libre",
  roomReviews: "Inspecciones de habitaciones",
  expenseReviews: "Revisiones de gastos",
  ops_pending: "Pendiente de revisión",
  ops_reviewed: "Revisado",
  ops_approved: "Aprobado",
  ops_declined: "Rechazado",
  ops_cancelled: "Cancelado",
};
i18n.addResourceBundle("en", "translation", en, true, true);
i18n.addResourceBundle("es", "translation", es, true, true);
type Post = components["schemas"]["PostOutput"];
type Leave = components["schemas"]["LeaveOutput"];
type Group = components["schemas"]["MyWorkGroup"];
const departments = [
  "front_desk",
  "night_audit",
  "housekeeping",
  "maintenance",
  "breakfast",
  "laundry",
  "accounting",
];

function Pager({
  page,
  next,
  setPage,
}: {
  page: number;
  next: boolean;
  setPage: (page: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <Stack direction="row" spacing={2} alignItems="center">
      <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
        {t("opsPrevious")}
      </Button>
      <Typography>
        {t("opsPage")} {page}
      </Typography>
      <Button disabled={!next} onClick={() => setPage(page + 1)}>
        {t("opsNext")}
      </Button>
    </Stack>
  );
}

export function Discussions({
  property,
  onNavigate,
}: {
  property: Property;
  onNavigate: (section: string) => void;
}) {
  const { t } = useTranslation();
  const cache = useQueryClient();
  const [parent, setParent] = useState<Post | null>(null);
  const [page, setPage] = useState(1);
  const [body, setBody] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [task, setTask] = useState<Post | null>(null);
  const base = `properties/${property.id}/discussions/`;
  const rows = useQuery({
    queryKey: ["discussions", property.id, parent?.id, page],
    queryFn: () =>
      get<Page<Post>>(
        `${base}?page=${page}${parent ? `&parent=${parent.id}` : ""}`,
      ),
  });
  const save = useMutation({
    mutationFn: () =>
      write(base, {
        body,
        parent_id: parent?.id ?? null,
        idempotency_key: key,
      }),
    onSuccess: () => {
      setBody("");
      setKey(crypto.randomUUID());
      setPage(1);
      void cache.invalidateQueries({ queryKey: ["discussions", property.id] });
    },
  });
  const create = useMutation({
    mutationFn: (values: Record<string, FormDataEntryValue>) =>
      write<Post>(`${base}${task!.id}/task/`, values),
    onSuccess: (updated) => {
      if (parent?.id === updated.id) setParent(updated);
      setTask(null);
      void cache.invalidateQueries({ queryKey: ["discussions", property.id] });
      void cache.invalidateQueries({ queryKey: ["my-work", property.id] });
    },
  });
  const card = (row: Post) => (
    <Card key={row.id} variant="outlined">
      <CardContent>
        <Stack direction="row" justifyContent="space-between" gap={2}>
          <Typography fontWeight={700}>{row.author_name}</Typography>
          <Typography variant="caption">
            {new Date(row.created_at).toLocaleString()}
          </Typography>
        </Stack>
        <Typography
          sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", my: 2 }}
        >
          {row.body}
        </Typography>
        <Stack direction="row" flexWrap="wrap" gap={1}>
          {!parent && (
            <Button
              onClick={() => {
                setParent(row);
                setPage(1);
                setBody("");
                setKey(crypto.randomUUID());
                save.reset();
              }}
            >
              {t("opsReplies")} ({row.reply_count})
            </Button>
          )}
          {row.work_id ? (
            <Button onClick={() => onNavigate("work")}>
              {t("opsTaskLinked")} #{row.work_id}
            </Button>
          ) : (
            property.role !== "employee" && (
              <Button
                onClick={() => {
                  create.reset();
                  setTask(row);
                }}
              >
                {t("opsTask")}
              </Button>
            )
          )}
        </Stack>
      </CardContent>
    </Card>
  );
  return (
    <Stack spacing={2}>
      <Typography variant="h5">{t("opsDiscussions")}</Typography>
      <Alert severity="info">{t("opsDiscussionHelp")}</Alert>
      {parent && (
        <>
          <Button
            sx={{ alignSelf: "flex-start" }}
            onClick={() => {
              setParent(null);
              setPage(1);
              setBody("");
              setKey(crypto.randomUUID());
              save.reset();
            }}
          >
            {t("opsBack")}
          </Button>
          {card(parent)}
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
        <TextField
          multiline
          minRows={3}
          required
          label={t("opsMessage")}
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            setKey(crypto.randomUUID());
          }}
          slotProps={{ htmlInput: { maxLength: 5000 } }}
        />
        <Button
          type="submit"
          variant="contained"
          disabled={save.isPending || !body.trim()}
          sx={{ alignSelf: "flex-start" }}
        >
          {t(parent ? "opsReply" : "opsPost")}
        </Button>
      </Stack>
      {save.isError && <Alert severity="error">{save.error.message}</Alert>}
      {rows.isPending && <Typography>{t("loading")}</Typography>}
      {rows.isError && (
        <Alert
          severity="error"
          action={
            <Button onClick={() => void rows.refetch()}>{t("retry")}</Button>
          }
        >
          {t("unavailable")}
        </Alert>
      )}
      {rows.data?.results.map(card)}
      {rows.data?.count === 0 && (
        <Typography color="text.secondary">{t("opsEmpty")}</Typography>
      )}
      <Pager page={page} setPage={setPage} next={!!rows.data?.next} />
      <Dialog
        open={!!task}
        onClose={() => !create.isPending && setTask(null)}
        fullWidth
      >
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(Object.fromEntries(new FormData(e.currentTarget)));
          }}
        >
          <DialogTitle>{t("opsTask")}</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {create.isError && (
                <Alert severity="error">{create.error.message}</Alert>
              )}
              <TextField
                required
                name="title"
                label={t("title")}
                defaultValue={task?.body.slice(0, 200)}
                slotProps={{ htmlInput: { maxLength: 200 } }}
              />
              <TextField
                select
                name="department"
                label={t("department")}
                defaultValue={property.department}
              >
                {(property.role === "gm"
                  ? departments
                  : [property.department]
                ).map((d) => (
                  <MenuItem key={d} value={d}>
                    {t(d)}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                required
                type="date"
                name="due_date"
                label={t("opsDue")}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button disabled={create.isPending} onClick={() => setTask(null)}>
              {t("opsClose")}
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {t("opsTask")}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Stack>
  );
}

export function MyWork({
  property,
  onNavigate,
}: {
  property: string;
  onNavigate: (section: string) => void;
}) {
  const { t } = useTranslation();
  const rows = useQuery({
    queryKey: ["my-work", property],
    queryFn: () => get<Group[]>(`properties/${property}/my-work/`),
    refetchInterval: 60000,
  });
  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between">
        <Typography variant="h5">{t("opsMyWork")}</Typography>
        <Button onClick={() => void rows.refetch()} disabled={rows.isFetching}>
          {t("opsReload")}
        </Button>
      </Stack>
      <Typography color="text.secondary">{t("opsWorkHelp")}</Typography>
      {rows.isPending && <Typography>{t("loading")}</Typography>}
      {rows.isError && <Alert severity="error">{t("unavailable")}</Alert>}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" },
          gap: 2,
        }}
      >
        {rows.data?.map((group) => (
          <Card key={group.key} variant="outlined">
            <CardContent>
              <Stack direction="row" justifyContent="space-between" gap={2}>
                <Typography variant="h6">{t(group.key)}</Typography>
                <Chip label={group.count} />
              </Stack>
              {!group.count && (
                <Typography sx={{ my: 2 }} color="text.secondary">
                  {t("opsEmpty")}
                </Typography>
              )}
              {group.items.map((row) => (
                <Box
                  key={row.id}
                  sx={{ py: 1.5, borderBottom: 1, borderColor: "divider" }}
                >
                  <Typography fontWeight={600}>
                    #{row.id} · {row.title}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {t(`ops_${row.status}`, t(row.status))}
                    {row.due ? ` · ${row.due.slice(0, 10)}` : ""}
                  </Typography>
                </Box>
              ))}
              <Button sx={{ mt: 1 }} onClick={() => onNavigate(group.section)}>
                {t("opsOpen")}
              </Button>
            </CardContent>
          </Card>
        ))}
      </Box>
    </Stack>
  );
}

export function TimeOff({
  property,
  user,
}: {
  property: Property;
  user: number;
}) {
  const { t } = useTranslation();
  const cache = useQueryClient();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [decision, setDecision] = useState<{
    row: Leave;
    action: string;
  } | null>(null);
  const base = `properties/${property.id}/time-off/`;
  const rows = useQuery({
    queryKey: ["timeoff", property.id, page],
    queryFn: () => get<Page<Leave>>(`${base}?page=${page}`),
  });
  const invalidate = () => {
    void cache.invalidateQueries({ queryKey: ["timeoff", property.id] });
    void cache.invalidateQueries({ queryKey: ["my-work", property.id] });
  };
  const create = useMutation({
    mutationFn: (values: Record<string, FormDataEntryValue>) =>
      write(base, {
        ...values,
        hours: values.hours || null,
        idempotency_key: key,
      }),
    onSuccess: () => {
      setOpen(false);
      setKey(crypto.randomUUID());
      setPage(1);
      invalidate();
    },
  });
  const act = useMutation({
    mutationFn: (note: string) =>
      write(`${base}${decision!.row.id}/action/`, {
        action: decision!.action,
        version: decision!.row.version,
        note,
      }),
    onSuccess: () => {
      setDecision(null);
      invalidate();
    },
  });
  function actions(row: Leave) {
    const own = row.requester_id === user;
    const pending = ["pending", "reviewed"].includes(row.status || "");
    const options: string[] = [];
    if (!own && property.role !== "employee" && row.status === "pending")
      options.push("review");
    if (!own && property.role === "gm" && pending)
      options.push("approve", "decline");
    if (
      (own || property.role === "gm") &&
      (pending || (row.status === "approved" && property.role === "gm"))
    )
      options.push("cancel");
    return options;
  }
  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" gap={2}>
        <Typography variant="h5">{t("opsTimeOff")}</Typography>
        <Button
          variant="contained"
          onClick={() => {
            create.reset();
            setKey(crypto.randomUUID());
            setOpen(true);
          }}
        >
          {t("opsRequest")}
        </Button>
      </Stack>
      <Alert severity="info">{t("opsLeaveHelp")}</Alert>
      {rows.isPending && <Typography>{t("loading")}</Typography>}
      {rows.isError && (
        <Alert
          severity="error"
          action={
            <Button onClick={() => void rows.refetch()}>{t("retry")}</Button>
          }
        >
          {t("unavailable")}
        </Alert>
      )}
      {rows.data?.count === 0 && <Typography>{t("opsEmpty")}</Typography>}
      {rows.data?.results.map((row) => (
        <Card key={row.id} variant="outlined">
          <CardContent>
            <Stack direction="row" gap={2} justifyContent="space-between">
              <Typography variant="h6">
                {row.requester_name} · #{row.id}
              </Typography>
              <Chip label={t(`ops_${row.status}`)} />
            </Stack>
            <Typography sx={{ my: 1 }}>
              {row.start_date} — {row.end_date} ·{" "}
              {row.hours ? `${row.hours} h` : t("opsDays")}
            </Typography>
            <Typography
              sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
            >
              {row.reason}
            </Typography>
            {row.decisions.map((d, index) => (
              <Typography
                key={index}
                variant="body2"
                color="text.secondary"
                sx={{ mt: 1 }}
              >
                {d.actor_name} ·{" "}
                {t(`ops${d.action[0].toUpperCase() + d.action.slice(1)}`)} ·{" "}
                {new Date(d.created_at).toLocaleString()}: {d.note}
              </Typography>
            ))}
            <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 1 }}>
              {actions(row).map((action) => (
                <Button
                  key={action}
                  onClick={() => {
                    act.reset();
                    setDecision({ row, action });
                  }}
                >
                  {t(`ops${action[0].toUpperCase() + action.slice(1)}`)}
                </Button>
              ))}
            </Stack>
          </CardContent>
        </Card>
      ))}
      <Pager page={page} setPage={setPage} next={!!rows.data?.next} />
      <Dialog
        open={open}
        onClose={() => !create.isPending && setOpen(false)}
        fullWidth
      >
        <Box
          component="form"
          onChange={() => setKey(crypto.randomUUID())}
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(Object.fromEntries(new FormData(e.currentTarget)));
          }}
        >
          <DialogTitle>{t("opsRequest")}</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {create.isError && (
                <Alert severity="error">{create.error.message}</Alert>
              )}
              <TextField
                required
                type="date"
                name="start_date"
                label={t("opsStart")}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField
                required
                type="date"
                name="end_date"
                label={t("opsEnd")}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField
                type="number"
                name="hours"
                label={t("opsHours")}
                slotProps={{ htmlInput: { min: 0.25, max: 24, step: 0.25 } }}
              />
              <TextField
                multiline
                name="reason"
                label={t("opsReason")}
                helperText={t("opsPrivacy")}
                slotProps={{ htmlInput: { maxLength: 1000 } }}
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button disabled={create.isPending} onClick={() => setOpen(false)}>
              {t("opsClose")}
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {t("opsSubmit")}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
      <Dialog
        open={!!decision}
        onClose={() => !act.isPending && setDecision(null)}
        fullWidth
      >
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault();
            act.mutate(String(new FormData(e.currentTarget).get("note")));
          }}
        >
          <DialogTitle>
            {decision &&
              t(
                `ops${decision.action[0].toUpperCase() + decision.action.slice(1)}`,
              )}
          </DialogTitle>
          <DialogContent>
            {act.isError && <Alert severity="error">{act.error.message}</Alert>}
            <TextField
              sx={{ mt: 2 }}
              fullWidth
              required
              multiline
              name="note"
              label={t("opsDecisionNote")}
              slotProps={{ htmlInput: { maxLength: 1000 } }}
            />
          </DialogContent>
          <DialogActions>
            <Button disabled={act.isPending} onClick={() => setDecision(null)}>
              {t("opsClose")}
            </Button>
            <Button type="submit" disabled={act.isPending}>
              {t("opsSave")}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Stack>
  );
}
