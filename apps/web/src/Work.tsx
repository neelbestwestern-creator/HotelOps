import { useState } from "react";
import { Documents } from "./Finance";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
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
import { get, write, listAll, type Page } from "./api";
import i18n from "./i18n";

i18n.addResourceBundle(
  "en",
  "translation",
  {
    rooms: "Rooms",
    newRoom: "Add room",
    roomNumber: "Room number",
    roomType: "Room type",
    floor: "Floor",
    outOfOrder: "Out of order",
    readiness: "Readiness",
    dirty: "Needs service",
    in_progress: "In progress",
    inspection: "Awaiting inspection",
    ready: "Ready",
    assigned: "Assigned",
    complete: "Complete",
    reclean: "Reclean",
    start: "Start work",
    pass: "Pass inspection",
    plannedMinutes: "Planned minutes",
    assignRoom: "Assign housekeeping",
    checkout: "Checkout clean",
    stayover: "Requested stayover",
    cart: "Cart restock",
    serviceRequested: "Guest requested stayover service",
    guestAbsent: "Guest is not present",
    noBelongings: "I will not handle personal belongings",
    inspectionNote: "Inspection findings",
    work: "Work queues",
    newWork: "Report work",
    compliance: "Compliance",
    service_recovery: "Service recovery",
    description: "Description",
    title: "Title",
    kind: "Type",
    equipment: "Equipment / permit reference",
    priority: "Priority",
    low: "Low",
    normal: "Normal",
    urgent: "Urgent",
    dueDate: "Due date",
    recurrenceDays: "Repeat after verification (days)",
    none: "None",
    notes: "Notes",
    cost: "Recorded cost",
    verify: "Verify closure",
    verification: "Awaiting verification",
    closed: "Closed",
    note: "Add note",
    assign: "Assign",
    workHelp:
      "Use operational details and reservation references only. Do not enter guest identity or payment-card information.",
    housekeepingPolicy:
      "Planning: checkout 30 min, requested stayover 15 min, cart 10 min. Shift 09:00–17:30; lunch 13:00–13:30 and two 10-minute breaks. No automatic wage deductions.",
  },
  true,
  true,
);
i18n.addResourceBundle(
  "es",
  "translation",
  {
    rooms: "Habitaciones",
    newRoom: "Agregar habitación",
    roomNumber: "Número de habitación",
    roomType: "Tipo de habitación",
    floor: "Piso",
    outOfOrder: "Fuera de servicio",
    readiness: "Disponibilidad",
    dirty: "Necesita servicio",
    in_progress: "En curso",
    inspection: "Pendiente de inspección",
    ready: "Lista",
    assigned: "Asignado",
    complete: "Completado",
    reclean: "Volver a limpiar",
    start: "Iniciar trabajo",
    pass: "Aprobar inspección",
    plannedMinutes: "Minutos previstos",
    assignRoom: "Asignar limpieza",
    checkout: "Limpieza de salida",
    stayover: "Estancia con servicio solicitado",
    cart: "Reponer carrito",
    serviceRequested: "El huésped solicitó servicio",
    guestAbsent: "El huésped no está presente",
    noBelongings: "No tocaré pertenencias personales",
    inspectionNote: "Resultados de inspección",
    work: "Colas de trabajo",
    newWork: "Reportar trabajo",
    compliance: "Cumplimiento",
    service_recovery: "Recuperación del servicio",
    description: "Descripción",
    title: "Título",
    kind: "Tipo",
    equipment: "Equipo / referencia de permiso",
    priority: "Prioridad",
    low: "Baja",
    normal: "Normal",
    urgent: "Urgente",
    dueDate: "Fecha límite",
    recurrenceDays: "Repetir después de verificar (días)",
    none: "Ninguno",
    notes: "Notas",
    cost: "Costo registrado",
    verify: "Verificar cierre",
    verification: "Pendiente de verificación",
    closed: "Cerrado",
    note: "Agregar nota",
    assign: "Asignar",
    workHelp:
      "Usa detalles operativos y referencias de reserva. No ingreses datos de identidad ni tarjetas de huéspedes.",
    housekeepingPolicy:
      "Planificación: salida 30 min, estancia solicitada 15 min, carrito 10 min. Turno 09:00–17:30; almuerzo 13:00–13:30 y dos descansos de 10 minutos. Sin deducciones salariales automáticas.",
  },
  true,
  true,
);

type Room = components["schemas"]["RoomOutput"];
type Job = components["schemas"]["RoomJobOutput"];
type WorkItem = components["schemas"]["WorkOutput"];
type Person = components["schemas"]["ParticipantOutput"];
const departments = [
  "front_desk",
  "night_audit",
  "housekeeping",
  "maintenance",
  "breakfast",
  "laundry",
  "accounting",
];

function RoomForm({
  property,
  room,
  onClose,
}: {
  property: string;
  room?: Room;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [form, setForm] = useState({
    number: room?.number ?? "",
    room_type: room?.room_type ?? "",
    floor: room?.floor ?? "",
    out_of_order: room?.out_of_order ?? false,
  });
  const mutation = useMutation({
    mutationFn: () =>
      write(
        `properties/${property}/rooms/${room ? `${room.id}/` : ""}`,
        { ...form, version: room?.version },
        room ? "PATCH" : "POST",
      ),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["rooms", property] });
      onClose();
    },
  });
  return (
    <Dialog open fullWidth onClose={onClose}>
      <DialogTitle>{t(room ? "edit" : "newRoom")}</DialogTitle>
      <DialogContent>
        <Stack
          component="form"
          id="room-form"
          spacing={2}
          sx={{ pt: 2 }}
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
        >
          {mutation.isError && (
            <Alert severity="error">{mutation.error.message}</Alert>
          )}
          <TextField
            required
            label={t("roomNumber")}
            value={form.number}
            onChange={(e) => setForm({ ...form, number: e.target.value })}
          />
          <TextField
            required
            label={t("roomType")}
            value={form.room_type}
            onChange={(e) => setForm({ ...form, room_type: e.target.value })}
          />
          <TextField
            label={t("floor")}
            value={form.floor}
            onChange={(e) => setForm({ ...form, floor: e.target.value })}
          />
          {room && (
            <FormControlLabel
              label={t("outOfOrder")}
              control={
                <Checkbox
                  checked={form.out_of_order}
                  onChange={(_, checked) =>
                    setForm({ ...form, out_of_order: checked })
                  }
                />
              }
            />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("cancel")}</Button>
        <Button type="submit" form="room-form" disabled={mutation.isPending}>
          {t("save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function JobForm({
  property,
  rooms,
  onClose,
}: {
  property: string;
  rooms: Room[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [form, setForm] = useState({
    room: "",
    employee: "",
    date: "",
    kind: "checkout",
    service: false,
  });
  const [key] = useState(crypto.randomUUID());
  const people = useQuery({
    queryKey: ["participants", property],
    queryFn: () => listAll<Person>(`properties/${property}/participants/`),
  });
  const mutation = useMutation({
    mutationFn: () =>
      write(`properties/${property}/housekeeping/`, {
        room_id: form.kind === "cart" ? null : Number(form.room),
        assignee_id: Number(form.employee),
        business_date: form.date,
        kind: form.kind,
        service_requested: form.service,
        idempotency_key: key,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["housekeeping", property] });
      void client.invalidateQueries({ queryKey: ["rooms", property] });
      onClose();
    },
  });
  return (
    <Dialog open fullWidth onClose={onClose}>
      <DialogTitle>{t("assignRoom")}</DialogTitle>
      <DialogContent>
        <Stack
          component="form"
          id="job-form"
          spacing={2}
          sx={{ pt: 2 }}
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
        >
          {mutation.isError && (
            <Alert severity="error">{mutation.error.message}</Alert>
          )}
          <TextField
            select
            required
            label={t("kind")}
            value={form.kind}
            onChange={(e) => setForm({ ...form, kind: e.target.value })}
          >
            {["checkout", "stayover", "cart"].map((k) => (
              <MenuItem key={k} value={k}>
                {t(k)}
              </MenuItem>
            ))}
          </TextField>
          {form.kind !== "cart" && (
            <TextField
              select
              required
              label={t("rooms")}
              value={form.room}
              onChange={(e) => setForm({ ...form, room: e.target.value })}
            >
              {rooms
                .filter((r) => !r.out_of_order)
                .map((r) => (
                  <MenuItem key={r.id} value={r.id}>
                    {r.number} · {r.room_type}
                  </MenuItem>
                ))}
            </TextField>
          )}
          <TextField
            select
            required
            label={t("employeeSelect")}
            value={form.employee}
            onChange={(e) => setForm({ ...form, employee: e.target.value })}
          >
            {people.data?.map((p) => (
              <MenuItem key={p.user_id} value={p.user_id}>
                {p.username} · {t(p.department)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            required
            type="date"
            label={t("businessDate")}
            slotProps={{ inputLabel: { shrink: true } }}
            value={form.date}
            onChange={(e) => setForm({ ...form, date: e.target.value })}
          />
          {form.kind === "stayover" && (
            <FormControlLabel
              label={t("serviceRequested")}
              control={
                <Checkbox
                  checked={form.service}
                  onChange={(_, checked) =>
                    setForm({ ...form, service: checked })
                  }
                />
              }
            />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("cancel")}</Button>
        <Button type="submit" form="job-form" disabled={mutation.isPending}>
          {t("save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function JobDetail({
  property,
  initial,
  user,
  inspect,
  onClose,
}: {
  property: string;
  initial: Job;
  user: number;
  inspect: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [job, setJob] = useState(initial);
  const [absent, setAbsent] = useState(false);
  const [policy, setPolicy] = useState(false);
  const [note, setNote] = useState("");
  const mutation = useMutation({
    mutationFn: (action: string) =>
      write<Job>(`properties/${property}/housekeeping/${job.id}/action/`, {
        version: job.version,
        action,
        guest_absent: absent,
        policy_acknowledged: policy,
        note,
      }),
    onSuccess: (value) => {
      setJob(value);
      void client.invalidateQueries({ queryKey: ["housekeeping", property] });
      void client.invalidateQueries({ queryKey: ["rooms", property] });
    },
  });
  return (
    <Dialog open fullWidth onClose={onClose}>
      <DialogTitle>
        {job.room_number ?? t("cart")} · {t(job.status)}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {mutation.isError && (
            <Alert severity="error">{mutation.error.message}</Alert>
          )}
          <Typography>
            {job.assignee_name} · {t(job.kind)} · {job.planned_minutes}{" "}
            {t("plannedMinutes")}
          </Typography>
          {job.assignee_id === user &&
            ["assigned", "reclean"].includes(job.status) && (
              <>
                <FormControlLabel
                  label={t("guestAbsent")}
                  control={
                    <Checkbox
                      checked={absent}
                      onChange={(_, checked) => setAbsent(checked)}
                    />
                  }
                />
                <FormControlLabel
                  label={t("noBelongings")}
                  control={
                    <Checkbox
                      checked={policy}
                      onChange={(_, checked) => setPolicy(checked)}
                    />
                  }
                />
                <Button
                  disabled={
                    mutation.isPending || !policy || (!!job.room_id && !absent)
                  }
                  onClick={() => mutation.mutate("start")}
                >
                  {t("start")}
                </Button>
              </>
            )}
          {job.assignee_id === user && job.status === "in_progress" && (
            <Button
              disabled={mutation.isPending}
              onClick={() => mutation.mutate("complete")}
            >
              {t("complete")}
            </Button>
          )}
          {inspect && job.status === "inspection" && (
            <>
              <TextField
                label={t("inspectionNote")}
                multiline
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <Stack direction="row">
                {["pass", "reclean"].map((a) => (
                  <Button
                    key={a}
                    disabled={!note.trim() || mutation.isPending}
                    onClick={() => mutation.mutate(a)}
                  >
                    {t(a)}
                  </Button>
                ))}
              </Stack>
            </>
          )}
          {job.inspections.map((record) => (
            <Card key={record.id}>
              <CardContent>
                {record.inspector_name} ·{" "}
                {t(record.passed ? "pass" : "reclean")}
                <Typography>{record.note}</Typography>
              </CardContent>
            </Card>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("close")}</Button>
      </DialogActions>
    </Dialog>
  );
}

export function Housekeeping({
  property,
  user,
  role,
  department,
}: {
  property: string;
  user: number;
  role: string;
  department: string;
}) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [roomEditor, setRoomEditor] = useState<Room | boolean>(false);
  const [assigning, setAssigning] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [showRooms, setShowRooms] = useState(false);
  const manager =
    role === "gm" || (role === "supervisor" && department === "housekeeping");
  const rooms = useQuery({
    queryKey: ["rooms", property],
    queryFn: () => listAll<Room>(`properties/${property}/rooms/`),
  });
  const jobs = useQuery({
    queryKey: ["housekeeping", property, page],
    queryFn: () =>
      get<Page<Job>>(`properties/${property}/housekeeping/?page=${page}`),
  });
  return (
    <Stack spacing={3} sx={{ mt: 3 }}>
      <Alert severity="info">{t("housekeepingPolicy")}</Alert>
      {(rooms.isError || jobs.isError) && (
        <Alert severity="error">{t("unavailable")}</Alert>
      )}
      <Stack direction="row">
        <Button onClick={() => setShowRooms(!showRooms)}>{t("rooms")}</Button>
        {role === "gm" && (
          <Button onClick={() => setRoomEditor(true)}>{t("newRoom")}</Button>
        )}
        {manager && (
          <Button onClick={() => setAssigning(true)}>{t("assignRoom")}</Button>
        )}
      </Stack>
      {showRooms && (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: 2,
          }}
        >
          {rooms.data?.map((room) => (
            <Card key={room.id}>
              <CardContent>
                <Typography variant="h6">{room.number}</Typography>
                <Typography>{room.room_type}</Typography>
                <Typography
                  color={room.out_of_order ? "error" : "text.secondary"}
                >
                  {t(room.out_of_order ? "outOfOrder" : room.readiness)}
                </Typography>
                {role === "gm" && (
                  <Button onClick={() => setRoomEditor(room)}>
                    {t("edit")}
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </Box>
      )}
      <Box sx={{ overflowX: "auto" }}>
        <Table>
          <TableHead>
            <TableRow>
              {[
                "businessDate",
                "rooms",
                "employeeSelect",
                "kind",
                "status",
                "action",
              ].map((k) => (
                <TableCell key={k}>{t(k)}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {jobs.data?.results.map((row) => (
              <TableRow key={row.id}>
                <TableCell>{row.business_date}</TableCell>
                <TableCell>{row.room_number ?? "—"}</TableCell>
                <TableCell>{row.assignee_name}</TableCell>
                <TableCell>
                  {t(row.kind)} · {row.planned_minutes} min
                </TableCell>
                <TableCell>{t(row.status)}</TableCell>
                <TableCell>
                  <Button onClick={() => setJob(row)}>{t("open")}</Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
      {jobs.data?.count === 0 && <Typography>{t("empty")}</Typography>}
      <Stack direction="row">
        <Button
          disabled={!jobs.data?.previous}
          onClick={() => setPage(page - 1)}
        >
          {t("previous")}
        </Button>
        <Button disabled={!jobs.data?.next} onClick={() => setPage(page + 1)}>
          {t("next")}
        </Button>
      </Stack>
      {roomEditor && (
        <RoomForm
          property={property}
          room={typeof roomEditor === "object" ? roomEditor : undefined}
          onClose={() => setRoomEditor(false)}
        />
      )}
      {assigning && (
        <JobForm
          property={property}
          rooms={rooms.data ?? []}
          onClose={() => setAssigning(false)}
        />
      )}
      {job && (
        <JobDetail
          property={property}
          initial={job}
          user={user}
          inspect={manager}
          onClose={() => setJob(null)}
        />
      )}
    </Stack>
  );
}

function WorkForm({
  property,
  role,
  department,
  onClose,
}: {
  property: string;
  role: string;
  department: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [form, setForm] = useState({
    kind: "maintenance",
    department: "maintenance",
    title: "",
    description: "",
    room: "",
    equipment: "",
    priority: "normal",
    assignee: "",
    due: "",
    recurrence: "",
  });
  const manager =
    role === "gm" || (role === "supervisor" && department === form.department);
  const rooms = useQuery({
    queryKey: ["rooms", property],
    queryFn: () => listAll<Room>(`properties/${property}/rooms/`),
  });
  const people = useQuery({
    queryKey: ["participants", property],
    queryFn: () => listAll<Person>(`properties/${property}/participants/`),
    enabled: manager,
  });
  const mutation = useMutation({
    mutationFn: () =>
      write(`properties/${property}/work/`, {
        kind: form.kind,
        department: form.department,
        title: form.title,
        description: form.description,
        room_id: form.room ? Number(form.room) : null,
        equipment: form.equipment,
        priority: form.priority,
        assignee_id: manager && form.assignee ? Number(form.assignee) : null,
        due_date: form.due,
        recurrence_days:
          manager && form.recurrence ? Number(form.recurrence) : null,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["work", property] });
      onClose();
    },
  });
  return (
    <Dialog open fullWidth onClose={onClose}>
      <DialogTitle>{t("newWork")}</DialogTitle>
      <DialogContent>
        <Stack
          component="form"
          id="work-form"
          spacing={2}
          sx={{ pt: 2 }}
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
        >
          <Alert severity="info">{t("workHelp")}</Alert>
          {mutation.isError && (
            <Alert severity="error">{mutation.error.message}</Alert>
          )}
          <TextField
            select
            label={t("kind")}
            value={form.kind}
            onChange={(e) =>
              setForm({
                ...form,
                kind: e.target.value,
                department:
                  e.target.value === "maintenance" ? "maintenance" : department,
              })
            }
          >
            {["maintenance", "compliance", "service_recovery"].map((k) => (
              <MenuItem key={k} value={k}>
                {t(k)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            disabled={form.kind === "maintenance"}
            label={t("department")}
            value={form.department}
            onChange={(e) => setForm({ ...form, department: e.target.value })}
          >
            {departments.map((d) => (
              <MenuItem key={d} value={d}>
                {t(d)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            required
            label={t("title")}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
          <TextField
            required
            multiline
            label={t("description")}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <TextField
            select
            label={t("rooms")}
            value={form.room}
            onChange={(e) => setForm({ ...form, room: e.target.value })}
          >
            <MenuItem value="">{t("none")}</MenuItem>
            {rooms.data?.map((r) => (
              <MenuItem key={r.id} value={r.id}>
                {r.number}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label={t("equipment")}
            value={form.equipment}
            onChange={(e) => setForm({ ...form, equipment: e.target.value })}
          />
          <TextField
            select
            label={t("priority")}
            value={form.priority}
            onChange={(e) => setForm({ ...form, priority: e.target.value })}
          >
            {["low", "normal", "urgent"].map((p) => (
              <MenuItem key={p} value={p}>
                {t(p)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            required
            type="date"
            label={t("dueDate")}
            slotProps={{ inputLabel: { shrink: true } }}
            value={form.due}
            onChange={(e) => setForm({ ...form, due: e.target.value })}
          />
          {manager && (
            <>
              <TextField
                select
                label={t("employeeSelect")}
                value={form.assignee}
                onChange={(e) => setForm({ ...form, assignee: e.target.value })}
              >
                <MenuItem value="">{t("none")}</MenuItem>
                {people.data?.map((p) => (
                  <MenuItem key={p.user_id} value={p.user_id}>
                    {p.username} · {t(p.department)}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                type="number"
                label={t("recurrenceDays")}
                slotProps={{ htmlInput: { min: 1, max: 3650 } }}
                value={form.recurrence}
                onChange={(e) =>
                  setForm({ ...form, recurrence: e.target.value })
                }
              />
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("cancel")}</Button>
        <Button type="submit" form="work-form" disabled={mutation.isPending}>
          {t("save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function WorkDetail({
  property,
  initial,
  role,
  department,
  user,
  onClose,
}: {
  property: string;
  initial: WorkItem;
  role: string;
  department: string;
  user: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [work, setWork] = useState(initial);
  const [note, setNote] = useState("");
  const [cost, setCost] = useState(work.cost);
  const [assignee, setAssignee] = useState("");
  const manager =
    role === "gm" || (role === "supervisor" && department === work.department);
  const people = useQuery({
    queryKey: ["participants", property],
    queryFn: () => listAll<Person>(`properties/${property}/participants/`),
    enabled: manager,
  });
  const mutation = useMutation({
    mutationFn: (action: string) =>
      write<WorkItem>(`properties/${property}/work/${work.id}/action/`, {
        version: work.version,
        action,
        note,
        cost,
        assignee_id: assignee ? Number(assignee) : null,
      }),
    onSuccess: (value) => {
      setWork(value);
      setNote("");
      void client.invalidateQueries({ queryKey: ["work", property] });
    },
  });
  const actions = ["note"];
  if (manager || work.assignee_id === user) {
    if (work.status === "open") actions.push("start");
    if (work.status === "in_progress") actions.push("complete");
  }
  if (manager) {
    actions.push("cancel");
    if (work.status === "verification") actions.push("verify", "return");
  }
  return (
    <Dialog open fullWidth onClose={onClose}>
      <DialogTitle>
        {work.title} · {t(work.status)}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Typography>{work.description}</Typography>
          <Typography>
            {t(work.department)} · {work.due_date} ·{" "}
            {work.assignee_name ?? t("none")}
          </Typography>
          {mutation.isError && (
            <Alert severity="error">{mutation.error.message}</Alert>
          )}
          {!["closed", "cancelled"].includes(work.status) && (
            <>
              <TextField
                label={t("notes")}
                required
                multiline
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <TextField
                label={t("cost")}
                type="number"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                slotProps={{ htmlInput: { min: 0, step: "0.01" } }}
              />
              <Stack direction="row" sx={{ flexWrap: "wrap" }}>
                {actions.map((a) => (
                  <Button
                    key={a}
                    disabled={!note.trim() || mutation.isPending}
                    onClick={() => mutation.mutate(a)}
                  >
                    {t(a)}
                  </Button>
                ))}
              </Stack>
              {manager && (
                <Stack direction="row" spacing={2}>
                  <TextField
                    select
                    label={t("employeeSelect")}
                    value={assignee}
                    sx={{ minWidth: 200 }}
                    onChange={(e) => setAssignee(e.target.value)}
                  >
                    {people.data?.map((p) => (
                      <MenuItem key={p.user_id} value={p.user_id}>
                        {p.username} · {t(p.department)}
                      </MenuItem>
                    ))}
                  </TextField>
                  <Button
                    disabled={!assignee || !note.trim() || mutation.isPending}
                    onClick={() => mutation.mutate("assign")}
                  >
                    {t("assign")}
                  </Button>
                </Stack>
              )}
            </>
          )}
          <Documents
            property={property}
            path={`properties/${property}/work/${work.id}/`}
            version={work.version}
            evidence={work.evidence}
            editable={!["closed", "cancelled"].includes(work.status)}
            onUploaded={(file) =>
              setWork({
                ...work,
                version: work.version + 1,
                evidence: [...work.evidence, file],
              })
            }
          />
          {work.history.map((event) => (
            <Card key={event.id}>
              <CardContent>
                {event.actor_name} · {t(event.action)} ·{" "}
                {new Date(event.created_at).toLocaleString()}
                <Typography>{event.note}</Typography>
              </CardContent>
            </Card>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("close")}</Button>
      </DialogActions>
    </Dialog>
  );
}

export function WorkQueue({
  property,
  role,
  department,
  user,
}: {
  property: string;
  role: string;
  department: string;
  user: number;
}) {
  const { t } = useTranslation();
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [active, setActive] = useState<WorkItem | null>(null);
  const query = useQuery({
    queryKey: ["work", property, kind, page],
    queryFn: () =>
      get<Page<WorkItem>>(
        `properties/${property}/work/?kind=${kind}&page=${page}`,
      ),
  });
  return (
    <Stack spacing={3} sx={{ mt: 3 }}>
      <Stack direction="row" spacing={2}>
        <TextField
          select
          label={t("kind")}
          value={kind}
          sx={{ minWidth: 200 }}
          onChange={(e) => {
            setKind(e.target.value);
            setPage(1);
          }}
        >
          <MenuItem value="">{t("all")}</MenuItem>
          {["maintenance", "compliance", "service_recovery"].map((k) => (
            <MenuItem key={k} value={k}>
              {t(k)}
            </MenuItem>
          ))}
        </TextField>
        <Button onClick={() => setCreating(true)} variant="contained">
          {t("newWork")}
        </Button>
      </Stack>
      {query.isError && <Alert severity="error">{t("unavailable")}</Alert>}
      {query.data?.results.map((row) => (
        <Card key={row.id}>
          <CardContent>
            <Stack direction="row" justifyContent="space-between">
              <Box>
                <Typography variant="h6">{row.title}</Typography>
                <Typography>
                  {t(row.kind)} · {t(row.priority ?? "normal")} · {row.due_date}{" "}
                  · {t(row.status)}
                </Typography>
              </Box>
              <Button onClick={() => setActive(row)}>{t("open")}</Button>
            </Stack>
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
      {creating && (
        <WorkForm
          property={property}
          role={role}
          department={department}
          onClose={() => setCreating(false)}
        />
      )}
      {active && (
        <WorkDetail
          property={property}
          initial={active}
          role={role}
          department={department}
          user={user}
          onClose={() => setActive(null)}
        />
      )}
    </Stack>
  );
}
