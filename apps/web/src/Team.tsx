import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Box,
  Button,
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
import { useForm } from "react-hook-form";
import type { components } from "../../../packages/contracts/api";
import { get, write, type Page, type Property } from "./api";
import i18n from "./i18n";

i18n.addResourceBundle(
  "en",
  "translation",
  {
    team: "Team",
    audit: "Audit history",
    createUser: "Add employee",
    search: "Search team",
    name: "Name",
    firstName: "First name",
    lastName: "Last name",
    email: "Email",
    role: "Role",
    department: "Department",
    active: "Active",
    inactive: "Inactive",
    save: "Save",
    cancel: "Cancel",
    close: "Close",
    edit: "Edit",
    reset_password: "Issue temporary password",
    revoke_sessions: "Sign out all sessions",
    deactivate: "Deactivate account",
    reactivate: "Reactivate account",
    confirmAction: "Confirm account action",
    temporaryPassword: "Temporary password",
    temporaryHelp:
      "Shown once. Deliver privately to the employee. It expires in 24 hours and must be changed on first sign-in.",
    changePassword: "Change password",
    currentPassword: "Current password",
    newPassword: "New password",
    confirmPassword: "Confirm new password",
    passwordHelp:
      "Use at least 12 characters. After saving, sign in again with your new password.",
    mismatch: "The new passwords do not match.",
    front_desk: "Front desk",
    night_audit: "Night audit",
    housekeeping: "Housekeeping",
    maintenance: "Maintenance",
    breakfast: "Breakfast",
    laundry: "Laundry",
    accounting: "Accounting",
    previous: "Previous",
    next: "Next",
    empty: "No records found",
    all: "All",
    assignments: "Property assignments",
    actor: "Actor",
    action: "Action",
    time: "Time",
  },
  true,
  true,
);
i18n.addResourceBundle(
  "es",
  "translation",
  {
    team: "Equipo",
    audit: "Historial de auditoría",
    createUser: "Agregar empleado",
    search: "Buscar equipo",
    name: "Nombre",
    firstName: "Nombre",
    lastName: "Apellido",
    email: "Correo electrónico",
    role: "Rol",
    department: "Departamento",
    active: "Activo",
    inactive: "Inactivo",
    save: "Guardar",
    cancel: "Cancelar",
    close: "Cerrar",
    edit: "Editar",
    reset_password: "Emitir contraseña temporal",
    revoke_sessions: "Cerrar todas las sesiones",
    deactivate: "Desactivar cuenta",
    reactivate: "Reactivar cuenta",
    confirmAction: "Confirmar acción de cuenta",
    temporaryPassword: "Contraseña temporal",
    temporaryHelp:
      "Se muestra una sola vez. Entrégala en privado al empleado. Caduca en 24 horas y debe cambiarse al iniciar sesión.",
    changePassword: "Cambiar contraseña",
    currentPassword: "Contraseña actual",
    newPassword: "Nueva contraseña",
    confirmPassword: "Confirmar nueva contraseña",
    passwordHelp:
      "Usa al menos 12 caracteres. Después de guardar, inicia sesión con la nueva contraseña.",
    mismatch: "Las contraseñas nuevas no coinciden.",
    front_desk: "Recepción",
    night_audit: "Auditoría nocturna",
    housekeeping: "Limpieza",
    maintenance: "Mantenimiento",
    breakfast: "Desayuno",
    laundry: "Lavandería",
    accounting: "Contabilidad",
    previous: "Anterior",
    next: "Siguiente",
    empty: "No se encontraron registros",
    all: "Todos",
    assignments: "Hoteles asignados",
    actor: "Responsable",
    action: "Acción",
    time: "Fecha y hora",
  },
  true,
  true,
);

type Member = components["schemas"]["TeamOutput"];
type Temp = components["schemas"]["TemporaryOutput"];
const departments = [
  "front_desk",
  "night_audit",
  "housekeeping",
  "maintenance",
  "breakfast",
  "laundry",
  "accounting",
];
const roles = ["gm", "supervisor", "employee"];

export function PasswordForm() {
  const { t } = useTranslation();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const mutation = useMutation({
    mutationFn: () =>
      write("auth/password/", {
        current_password: current,
        new_password: next,
      }),
    onSuccess: () => window.location.assign("/"),
  });
  return (
    <Stack
      component="form"
      spacing={3}
      sx={{ maxWidth: 520, mx: "auto", py: 5 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (next === confirm) mutation.mutate();
      }}
    >
      <Typography variant="h5">{t("changePassword")}</Typography>
      <Typography>{t("passwordHelp")}</Typography>
      {mutation.isError && (
        <Alert severity="error">{mutation.error.message}</Alert>
      )}
      <TextField
        label={t("currentPassword")}
        required
        type="password"
        autoComplete="current-password"
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
      />
      <TextField
        label={t("newPassword")}
        required
        type="password"
        autoComplete="new-password"
        slotProps={{ htmlInput: { minLength: 12 } }}
        value={next}
        onChange={(e) => setNext(e.target.value)}
      />
      <TextField
        label={t("confirmPassword")}
        required
        type="password"
        autoComplete="new-password"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        error={!!confirm && confirm !== next}
        helperText={confirm && confirm !== next ? t("mismatch") : ""}
      />
      <Button
        type="submit"
        variant="contained"
        disabled={mutation.isPending || next !== confirm}
      >
        {t("save")}
      </Button>
    </Stack>
  );
}

function CreateEmployee({
  properties,
  property,
  onClose,
  onCreated,
}: {
  properties: Property[];
  property: string;
  onClose: () => void;
  onCreated: (value: Temp) => void;
}) {
  const { t } = useTranslation();
  const [ids, setIds] = useState([property]);
  const { register, handleSubmit } = useForm({
    defaultValues: {
      username: "",
      email: "",
      first_name: "",
      last_name: "",
      language: "en",
      role: "employee",
      department: "front_desk",
    },
  });
  const mutation = useMutation({
    mutationFn: (values: object) =>
      write<Temp>(`properties/${property}/team/`, {
        ...values,
        property_ids: ids,
      }),
    onSuccess: onCreated,
  });
  return (
    <Dialog open fullWidth onClose={mutation.isPending ? undefined : onClose}>
      <DialogTitle>{t("createUser")}</DialogTitle>
      <DialogContent>
        <Stack
          component="form"
          id="new-user"
          spacing={2}
          sx={{ pt: 1 }}
          onSubmit={handleSubmit((values) => mutation.mutate(values))}
        >
          {mutation.isError && (
            <Alert severity="error">{mutation.error.message}</Alert>
          )}
          <TextField label={t("username")} required {...register("username")} />
          <TextField
            label={t("email")}
            required
            type="email"
            {...register("email")}
          />
          <TextField
            label={t("firstName")}
            required
            {...register("first_name")}
          />
          <TextField label={t("lastName")} {...register("last_name")} />
          <TextField
            select
            label={t("language")}
            defaultValue="en"
            {...register("language")}
          >
            <MenuItem value="en">English</MenuItem>
            <MenuItem value="es">Español</MenuItem>
          </TextField>
          <TextField
            select
            label={t("role")}
            defaultValue="employee"
            {...register("role")}
          >
            {roles.map((role) => (
              <MenuItem key={role} value={role}>
                {t(role)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label={t("department")}
            defaultValue="front_desk"
            {...register("department")}
          >
            {departments.map((d) => (
              <MenuItem key={d} value={d}>
                {t(d)}
              </MenuItem>
            ))}
          </TextField>
          <Typography>{t("assignments")}</Typography>
          {properties
            .filter((p) => p.permissions.includes("manage_team"))
            .map((p) => (
              <FormControlLabel
                key={p.id}
                label={p.name}
                control={
                  <Checkbox
                    checked={ids.includes(p.id)}
                    disabled={p.id === property}
                    onChange={(_, checked) =>
                      setIds(
                        checked
                          ? [...ids, p.id]
                          : ids.filter((id) => id !== p.id),
                      )
                    }
                  />
                }
              />
            ))}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={mutation.isPending}>
          {t("cancel")}
        </Button>
        <Button type="submit" form="new-user" disabled={mutation.isPending}>
          {t("save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function Team({
  property,
  properties,
}: {
  property: string;
  properties: Property[];
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [action, setAction] = useState<{ member: Member; name: string } | null>(
    null,
  );
  const [temporary, setTemporary] = useState<Temp | null>(null);
  const list = useQuery({
    queryKey: ["team", property, page, search, filter],
    queryFn: ({ signal }) =>
      get<Page<Member>>(
        `properties/${property}/team/?page=${page}&search=${encodeURIComponent(search)}&role=${filter}`,
        true,
        signal,
      ),
  });
  const invalidate = () =>
    client.invalidateQueries({ queryKey: ["team", property] });
  const update = useMutation({
    mutationFn: (member: Member) =>
      write(
        `properties/${property}/team/${member.id}/`,
        {
          version: member.version,
          role: member.role,
          department: member.department,
          is_active: member.is_active,
        },
        "PATCH",
      ),
    onSuccess: () => {
      setEditing(null);
      void invalidate();
      void client.invalidateQueries({ queryKey: ["me"] });
    },
  });
  const run = useMutation({
    mutationFn: (value: { member: Member; name: string }) =>
      write<Partial<Temp>>(
        `properties/${property}/team/${value.member.id}/action/`,
        { action: value.name },
      ),
    onSuccess: (value) => {
      if (value.temporary_password) setTemporary(value as Temp);
      setAction(null);
      void invalidate();
      run.reset();
    },
  });
  return (
    <Box sx={{ mt: 3 }}>
      <Stack direction="row" spacing={2} sx={{ mb: 3 }}>
        <TextField
          label={t("search")}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <TextField
          select
          label={t("role")}
          value={filter}
          sx={{ minWidth: 150 }}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(1);
          }}
        >
          <MenuItem value="">{t("all")}</MenuItem>
          {roles.map((r) => (
            <MenuItem key={r} value={r}>
              {t(r)}
            </MenuItem>
          ))}
        </TextField>
        <Button variant="contained" onClick={() => setCreating(true)}>
          {t("createUser")}
        </Button>
      </Stack>
      {list.isError && <Alert severity="error">{t("unavailable")}</Alert>}
      <Box sx={{ overflowX: "auto" }}>
        <Table>
          <TableHead>
            <TableRow>
              {["name", "role", "department", "active", "action"].map((k) => (
                <TableCell key={k}>{t(k)}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {list.data?.results.map((member) => (
              <TableRow key={member.id}>
                <TableCell>
                  {member.name || member.username}
                  <Typography variant="caption" display="block">
                    {member.username} · {member.email}
                  </Typography>
                </TableCell>
                <TableCell>{t(member.role)}</TableCell>
                <TableCell>{t(member.department ?? "front_desk")}</TableCell>
                <TableCell>
                  {t(
                    member.is_active && member.account_active
                      ? "active"
                      : "inactive",
                  )}
                </TableCell>
                <TableCell>
                  <Button
                    onClick={() => {
                      update.reset();
                      setEditing(member);
                    }}
                  >
                    {t("edit")}
                  </Button>
                  <TextField
                    select
                    size="small"
                    value=""
                    label={t("action")}
                    sx={{ minWidth: 140 }}
                    onChange={(e) => {
                      run.reset();
                      setAction({ member, name: e.target.value });
                    }}
                  >
                    {[
                      "reset_password",
                      "revoke_sessions",
                      member.account_active ? "deactivate" : "reactivate",
                    ].map((a) => (
                      <MenuItem key={a} value={a}>
                        {t(a)}
                      </MenuItem>
                    ))}
                  </TextField>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
      {list.data?.count === 0 && (
        <Typography sx={{ p: 2 }}>{t("empty")}</Typography>
      )}
      <Stack direction="row" justifyContent="flex-end">
        <Button
          disabled={!list.data?.previous}
          onClick={() => setPage(page - 1)}
        >
          {t("previous")}
        </Button>
        <Button disabled={!list.data?.next} onClick={() => setPage(page + 1)}>
          {t("next")}
        </Button>
      </Stack>
      {creating && (
        <CreateEmployee
          property={property}
          properties={properties}
          onClose={() => setCreating(false)}
          onCreated={(value) => {
            setCreating(false);
            setTemporary(value);
            void invalidate();
          }}
        />
      )}
      <Dialog open={!!temporary} onClose={() => setTemporary(null)}>
        <DialogTitle>{t("temporaryPassword")}</DialogTitle>
        <DialogContent>
          <Alert severity="info">{t("temporaryHelp")}</Alert>
          <Typography
            component="code"
            sx={{
              display: "block",
              my: 3,
              userSelect: "all",
              overflowWrap: "anywhere",
            }}
          >
            {temporary?.temporary_password}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setTemporary(null)}>{t("close")}</Button>
        </DialogActions>
      </Dialog>
      <Dialog open={!!editing} onClose={() => setEditing(null)} fullWidth>
        <DialogTitle>
          {t("edit")} · {editing?.username}
        </DialogTitle>
        <DialogContent>
          {editing && (
            <Stack spacing={2} sx={{ pt: 1 }}>
              {update.isError && (
                <Alert severity="error">{update.error.message}</Alert>
              )}
              <TextField
                select
                label={t("role")}
                value={editing.role}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    role: e.target.value as Member["role"],
                  })
                }
              >
                {roles.map((r) => (
                  <MenuItem key={r} value={r}>
                    {t(r)}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                label={t("department")}
                value={editing.department}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    department: e.target.value as Member["department"],
                  })
                }
              >
                {departments.map((d) => (
                  <MenuItem key={d} value={d}>
                    {t(d)}
                  </MenuItem>
                ))}
              </TextField>
              <FormControlLabel
                label={t("active")}
                control={
                  <Checkbox
                    checked={editing.is_active}
                    onChange={(_, value) =>
                      setEditing({ ...editing, is_active: value })
                    }
                  />
                }
              />
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditing(null)}>{t("cancel")}</Button>
          <Button
            disabled={update.isPending}
            onClick={() => editing && update.mutate(editing)}
          >
            {t("save")}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={!!action} onClose={() => setAction(null)}>
        <DialogTitle>{t("confirmAction")}</DialogTitle>
        <DialogContent>
          {run.isError && <Alert severity="error">{run.error.message}</Alert>}
          {action && `${t(action.name)}: ${action.member.username}`}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAction(null)}>{t("cancel")}</Button>
          <Button
            disabled={run.isPending}
            onClick={() => action && run.mutate(action)}
          >
            {t("save")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

export function Audit({ property }: { property: string }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["audit", property, page],
    queryFn: ({ signal }) =>
      get<Page<components["schemas"]["AuditOutput"]>>(
        `properties/${property}/audit/?page=${page}`,
        true,
        signal,
      ),
  });
  return (
    <Box sx={{ mt: 3 }}>
      {query.isError && <Alert severity="error">{t("unavailable")}</Alert>}
      <Table>
        <TableHead>
          <TableRow>
            {["time", "actor", "action"].map((k) => (
              <TableCell key={k}>{t(k)}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {query.data?.results.map((row) => (
            <TableRow key={row.id}>
              <TableCell>{new Date(row.created_at).toLocaleString()}</TableCell>
              <TableCell>{row.actor_name}</TableCell>
              <TableCell>
                {row.action} · {row.target}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Button
        disabled={!query.data?.previous}
        onClick={() => setPage(page - 1)}
      >
        {t("previous")}
      </Button>
      <Button disabled={!query.data?.next} onClick={() => setPage(page + 1)}>
        {t("next")}
      </Button>
    </Box>
  );
}
