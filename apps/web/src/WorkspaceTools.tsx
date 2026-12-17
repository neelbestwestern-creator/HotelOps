import { useState } from "react";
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
  TextField,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  get,
  write,
  upload,
  download,
  listAll,
  type Page,
  type Property,
} from "./api";
import type { components } from "../../../packages/contracts/api";
import i18n from "./i18n";

const en = {
  wsCalendar: "Calendar",
  wsFind: "Search",
  wsLibrary: "Document library",
  wsCalendarHelp:
    "Shared events for this property, in Pacific time. Supervisors manage their department; the GM manages all events. Keep private personnel details in Time off.",
  wsNewEvent: "New calendar event",
  wsDate: "Date",
  wsDay: "Day",
  wsWeek: "Week",
  wsMonth: "Month",
  wsStart: "Starts (Pacific time)",
  wsEnd: "Ends (Pacific time)",
  wsLocation: "Location",
  wsDescription: "Description",
  wsCancelled: "Cancelled",
  wsCancelEvent: "Cancel this event",
  wsEmpty: "No records in this view.",
  wsPrevious: "Previous",
  wsNext: "Next",
  wsSave: "Save",
  wsClose: "Close",
  wsLibraryHelp:
    "Shared property documents. Employees can read; supervisors and GMs can upload. GM-only folders are visible only to GMs. Uploads require private storage and malware scanning.",
  wsFolder: "Folder",
  wsFolders: "All folders",
  wsNewFolder: "New folder",
  wsFolderName: "Folder name",
  wsVisibility: "Who can read",
  wsStaff: "Property staff",
  wsManagement: "GM only",
  wsUpload: "Upload document",
  wsFile: "PDF or photo",
  wsFileHelp:
    "PDF up to 10 MB; JPEG/PNG up to 5 MB. Scanning must succeed. No card numbers, CVV or guest identity documents.",
  wsSearch: "Search document titles",
  wsDownload: "Download",
  wsArchive: "Archive document",
  wsArchiveReason: "Reason for archiving",
  wsArchiveHelp:
    "Archiving removes this document from the library and blocks downloads. The stored file and audit record are retained.",
  wsShowing:
    "Showing {{shown}} of {{count}} records. Use page controls for the rest.",
  wsNoFolders:
    "The GM needs to create a folder before documents can be uploaded.",
  wsSaved: "Saved.",
  wsTimeZone: "Pacific time",
  wsPage: "Page",
  wsTitle: "Title",
};
const es: typeof en = {
  wsCalendar: "Calendario",
  wsFind: "Buscar",
  wsLibrary: "Biblioteca de documentos",
  wsCalendarHelp:
    "Eventos compartidos de esta propiedad en hora del Pacífico. El supervisor administra su departamento; el gerente, todos. Use Tiempo libre para asuntos privados del personal.",
  wsNewEvent: "Nuevo evento",
  wsDate: "Fecha",
  wsDay: "Día",
  wsWeek: "Semana",
  wsMonth: "Mes",
  wsStart: "Inicio (hora del Pacífico)",
  wsEnd: "Fin (hora del Pacífico)",
  wsLocation: "Lugar",
  wsDescription: "Descripción",
  wsCancelled: "Cancelado",
  wsCancelEvent: "Cancelar este evento",
  wsEmpty: "No hay registros en esta vista.",
  wsPrevious: "Anterior",
  wsNext: "Siguiente",
  wsSave: "Guardar",
  wsClose: "Cerrar",
  wsLibraryHelp:
    "Documentos compartidos de la propiedad. Los empleados leen; supervisores y gerentes cargan archivos. Las carpetas exclusivas del gerente solo son visibles para gerentes. Se requiere almacenamiento privado y análisis de archivos.",
  wsFolder: "Carpeta",
  wsFolders: "Todas las carpetas",
  wsNewFolder: "Nueva carpeta",
  wsFolderName: "Nombre de carpeta",
  wsVisibility: "Quién puede leer",
  wsStaff: "Personal de la propiedad",
  wsManagement: "Solo gerente",
  wsUpload: "Cargar documento",
  wsFile: "PDF o foto",
  wsFileHelp:
    "PDF hasta 10 MB; JPEG/PNG hasta 5 MB. El análisis debe ser satisfactorio. No incluya números de tarjeta, CVV ni documentos de identidad de huéspedes.",
  wsSearch: "Buscar títulos de documentos",
  wsDownload: "Descargar",
  wsArchive: "Archivar documento",
  wsArchiveReason: "Motivo para archivar",
  wsArchiveHelp:
    "Archivar retira el documento de la biblioteca y bloquea descargas. Se conservan el archivo y el registro de auditoría.",
  wsShowing:
    "Mostrando {{shown}} de {{count}} registros. Use los controles de página para ver el resto.",
  wsNoFolders: "El gerente debe crear una carpeta antes de cargar documentos.",
  wsSaved: "Guardado.",
  wsTimeZone: "Hora del Pacífico",
  wsPage: "Página",
  wsTitle: "Título",
};
Object.entries({ en, es }).forEach(([lang, labels]) =>
  i18n.addResourceBundle(lang, "translation", labels, true, true),
);
type Event = components["schemas"]["CalendarOutput"];
type Folder = components["schemas"]["FolderOutput"];
type Document = components["schemas"]["LibraryOutput"];
const departments = [
  "front_desk",
  "night_audit",
  "housekeeping",
  "maintenance",
  "breakfast",
  "laundry",
  "accounting",
];
function pacific(value: string | Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const part = (name: string) => parts.find((p) => p.type === name)!.value;
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}
function Pager({
  page,
  setPage,
  data,
}: {
  page: number;
  setPage: (n: number) => void;
  data?: Page<unknown>;
}) {
  const { t } = useTranslation();
  return (
    <Stack spacing={1}>
      <Typography variant="caption">
        {t("wsShowing", {
          shown: data?.results.length ?? 0,
          count: data?.count ?? 0,
        })}
      </Typography>
      <Stack direction="row" gap={1} alignItems="center">
        <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
          {t("wsPrevious")}
        </Button>
        <Typography>
          {t("wsPage")} {page}
        </Typography>
        <Button disabled={!data?.next} onClick={() => setPage(page + 1)}>
          {t("wsNext")}
        </Button>
      </Stack>
    </Stack>
  );
}

export function PropertyCalendar({ property }: { property: Property }) {
  const { t, i18n } = useTranslation();
  const cache = useQueryClient();
  const [date, setDate] = useState(() => pacific(new Date()).slice(0, 10));
  const [view, setView] = useState("week");
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<Event | "new" | null>(null);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const anchor = new Date(
    `${date || pacific(new Date()).slice(0, 10)}T12:00:00Z`,
  );
  if (view === "week")
    anchor.setUTCDate(anchor.getUTCDate() - ((anchor.getUTCDay() + 6) % 7));
  if (view === "month") anchor.setUTCDate(1);
  const end = new Date(anchor);
  if (view === "month") end.setUTCMonth(end.getUTCMonth() + 1);
  else end.setUTCDate(end.getUTCDate() + (view === "week" ? 7 : 1));
  const startDay = anchor.toISOString().slice(0, 10),
    endDay = end.toISOString().slice(0, 10);
  const base = `properties/${property.id}/calendar/`;
  const rows = useQuery({
    queryKey: ["calendar", property.id, startDay, endDay, page],
    queryFn: () =>
      get<Page<Event>>(
        `${base}?start=${startDay}T00:00:00&end=${endDay}T00:00:00&page=${page}`,
      ),
  });
  const save = useMutation({
    mutationFn: (values: Record<string, FormDataEntryValue>) =>
      write<Event>(
        edit === "new" ? base : `${base}${(edit as Event).id}/`,
        {
          ...values,
          ...(edit === "new"
            ? { idempotency_key: key }
            : {
                version: (edit as Event).version,
                cancelled: values.cancelled === "on",
              }),
        },
        edit === "new" ? "POST" : "PUT",
      ),
    onSuccess: () => {
      setEdit(null);
      void cache.invalidateQueries({ queryKey: ["calendar", property.id] });
    },
  });
  const event = edit && edit !== "new" ? edit : null;
  const canEdit =
    property.role === "gm" ||
    (property.role === "supervisor" &&
      (!event || event.department === property.department));
  const days = Array.from(
    { length: Math.round((end.getTime() - anchor.getTime()) / 86400000) },
    (_, i) => {
      const d = new Date(anchor);
      d.setUTCDate(d.getUTCDate() + i);
      return d.toISOString().slice(0, 10);
    },
  );
  return (
    <Stack spacing={2}>
      <Stack direction="row" gap={2} justifyContent="space-between">
        <Typography variant="h5">{t("wsCalendar")}</Typography>
        {property.role !== "employee" && (
          <Button
            variant="contained"
            onClick={() => {
              save.reset();
              setKey(crypto.randomUUID());
              setEdit("new");
            }}
          >
            {t("wsNewEvent")}
          </Button>
        )}
      </Stack>
      <Typography color="text.secondary">{t("wsCalendarHelp")}</Typography>
      <Stack direction="row" flexWrap="wrap" gap={1}>
        <TextField
          type="date"
          size="small"
          label={t("wsDate")}
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            setPage(1);
          }}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        {["day", "week", "month"].map((v) => (
          <Button
            key={v}
            aria-pressed={view === v}
            variant={view === v ? "contained" : "outlined"}
            onClick={() => {
              setView(v);
              setPage(1);
            }}
          >
            {t(`ws${v[0].toUpperCase() + v.slice(1)}`)}
          </Button>
        ))}
      </Stack>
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
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2,minmax(0,1fr))",
            lg: view === "day" ? "1fr" : "repeat(7,minmax(0,1fr))",
          },
          gap: 1,
        }}
      >
        {days.map((day) => (
          <Card key={day} variant="outlined">
            <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
              <Typography variant="subtitle2">
                {new Intl.DateTimeFormat(i18n.language, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  timeZone: "UTC",
                }).format(new Date(`${day}T12:00:00Z`))}
              </Typography>
              {rows.data?.results
                .filter(
                  (r) =>
                    pacific(r.starts_at).slice(0, 10) <= day &&
                    pacific(new Date(new Date(r.ends_at).getTime() - 1)).slice(
                      0,
                      10,
                    ) >= day,
                )
                .map((r) => (
                  <Button
                    key={r.id}
                    fullWidth
                    sx={{
                      display: "block",
                      textAlign: "left",
                      overflowWrap: "anywhere",
                      mt: 1,
                      bgcolor: "action.hover",
                    }}
                    onClick={() => {
                      save.reset();
                      setEdit(r);
                    }}
                  >
                    <Typography variant="caption" display="block">
                      {r.cancelled
                        ? t("wsCancelled")
                        : pacific(r.starts_at).slice(11)}
                    </Typography>
                    {r.title}
                  </Button>
                ))}
            </CardContent>
          </Card>
        ))}
      </Box>
      {rows.data?.count === 0 && <Typography>{t("wsEmpty")}</Typography>}
      <Pager page={page} setPage={setPage} data={rows.data} />
      <Dialog
        open={!!edit}
        onClose={() => !save.isPending && setEdit(null)}
        fullWidth
      >
        <Box
          component="form"
          onChange={() => {
            if (edit === "new") setKey(crypto.randomUUID());
          }}
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(Object.fromEntries(new FormData(e.currentTarget)));
          }}
        >
          <DialogTitle>{event ? event.title : t("wsNewEvent")}</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {save.isError && (
                <Alert severity="error">{save.error.message}</Alert>
              )}
              <TextField
                required
                disabled={!canEdit}
                name="title"
                label={t("wsTitle")}
                defaultValue={event?.title ?? ""}
                slotProps={{ htmlInput: { maxLength: 200 } }}
              />
              <TextField
                required
                disabled={!canEdit}
                type="datetime-local"
                name="starts_at"
                label={t("wsStart")}
                defaultValue={
                  event ? pacific(event.starts_at) : `${date}T09:00`
                }
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField
                required
                disabled={!canEdit}
                type="datetime-local"
                name="ends_at"
                label={t("wsEnd")}
                defaultValue={event ? pacific(event.ends_at) : `${date}T10:00`}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField
                select
                disabled={!canEdit}
                name="department"
                label={t("department")}
                defaultValue={event?.department ?? property.department}
              >
                {(property.role === "gm"
                  ? departments
                  : [event?.department ?? property.department]
                ).map((d) => (
                  <MenuItem key={d} value={d}>
                    {t(d)}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                disabled={!canEdit}
                name="location"
                label={t("wsLocation")}
                defaultValue={event?.location ?? ""}
                slotProps={{ htmlInput: { maxLength: 200 } }}
              />
              <TextField
                multiline
                disabled={!canEdit}
                name="description"
                label={t("wsDescription")}
                defaultValue={event?.description ?? ""}
                slotProps={{ htmlInput: { maxLength: 4000 } }}
              />
              {event && (
                <FormControlLabel
                  control={
                    <Checkbox
                      disabled={!canEdit}
                      name="cancelled"
                      defaultChecked={event.cancelled}
                    />
                  }
                  label={t("wsCancelEvent")}
                />
              )}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button disabled={save.isPending} onClick={() => setEdit(null)}>
              {t("wsClose")}
            </Button>
            {canEdit && (
              <Button type="submit" disabled={save.isPending}>
                {t("wsSave")}
              </Button>
            )}
          </DialogActions>
        </Box>
      </Dialog>
    </Stack>
  );
}

export function PropertyLibrary({ property }: { property: Property }) {
  const { t } = useTranslation();
  const cache = useQueryClient();
  const [page, setPage] = useState(1);
  const [folder, setFolder] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"folder" | "upload" | null>(null);
  const [archive, setArchive] = useState<Document | null>(null);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const base = `properties/${property.id}/library/`;
  const folders = useQuery({
    queryKey: ["library-folders", property.id],
    queryFn: () => listAll<Folder>(`${base}folders/`),
  });
  const docs = useQuery({
    queryKey: ["library-docs", property.id, page, folder, query],
    queryFn: () =>
      get<Page<Document>>(
        `${base}documents/?page=${page}&folder=${folder}&search=${encodeURIComponent(query)}`,
      ),
  });
  const create = useMutation({
    mutationFn: (values: Record<string, FormDataEntryValue>) =>
      write(`${base}folders/`, values),
    onSuccess: () => {
      setMode(null);
      void cache.invalidateQueries({
        queryKey: ["library-folders", property.id],
      });
    },
  });
  const send = useMutation({
    mutationFn: (form: FormData) => {
      form.set("idempotency_key", key);
      return upload(`${base}documents/`, form);
    },
    onSuccess: () => {
      setMode(null);
      setPage(1);
      void cache.invalidateQueries({ queryKey: ["library-docs", property.id] });
    },
  });
  const fetchFile = useMutation({
    mutationFn: (doc: Document) =>
      download(
        `properties/${property.id}/evidence/${doc.evidence.id}/`,
        `document-${doc.id}.${doc.evidence.mime_type === "application/pdf" ? "pdf" : "jpg"}`,
      ),
  });
  const retire = useMutation({
    mutationFn: (reason: string) =>
      write(`${base}documents/${archive!.id}/archive/`, {
        version: archive!.version,
        reason,
      }),
    onSuccess: () => {
      setArchive(null);
      void cache.invalidateQueries({ queryKey: ["library-docs", property.id] });
    },
  });
  return (
    <Stack spacing={2}>
      <Typography variant="h5">{t("wsLibrary")}</Typography>
      <Alert severity="info">{t("wsLibraryHelp")}</Alert>
      <Stack direction="row" gap={1} flexWrap="wrap">
        {property.role === "gm" && (
          <Button
            variant="outlined"
            onClick={() => {
              create.reset();
              setMode("folder");
            }}
          >
            {t("wsNewFolder")}
          </Button>
        )}
        {property.role !== "employee" && (
          <Button
            variant="contained"
            disabled={!folders.data?.length}
            onClick={() => {
              send.reset();
              setKey(crypto.randomUUID());
              setMode("upload");
            }}
          >
            {t("wsUpload")}
          </Button>
        )}
      </Stack>
      {folders.data?.length === 0 && (
        <Typography>{t("wsNoFolders")}</Typography>
      )}
      <Stack
        component="form"
        direction={{ xs: "column", sm: "row" }}
        gap={2}
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(search);
          setPage(1);
        }}
      >
        <TextField
          select
          label={t("wsFolder")}
          value={folder}
          onChange={(e) => {
            setFolder(e.target.value);
            setPage(1);
          }}
          sx={{ minWidth: 180 }}
        >
          <MenuItem value="">{t("wsFolders")}</MenuItem>
          {folders.data?.map((f) => (
            <MenuItem key={f.id} value={String(f.id)}>
              {f.name}
              {f.visibility === "management" ? ` (${t("wsManagement")})` : ""}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          label={t("wsSearch")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          slotProps={{ htmlInput: { maxLength: 200 } }}
          sx={{ flex: 1 }}
        />
        <Button type="submit">{t("wsFind")}</Button>
      </Stack>
      {(docs.isPending || folders.isPending) && (
        <Typography>{t("loading")}</Typography>
      )}
      {(docs.isError || folders.isError) && (
        <Alert
          severity="error"
          action={
            <Button
              onClick={() => {
                void docs.refetch();
                void folders.refetch();
              }}
            >
              {t("retry")}
            </Button>
          }
        >
          {t("unavailable")}
        </Alert>
      )}
      {fetchFile.isError && (
        <Alert severity="error">{fetchFile.error.message}</Alert>
      )}
      {docs.data?.count === 0 && <Typography>{t("wsEmpty")}</Typography>}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "repeat(2,minmax(0,1fr))" },
          gap: 2,
        }}
      >
        {docs.data?.results.map((doc) => (
          <Card key={doc.id}>
            <CardContent>
              <Typography variant="overline">{doc.folder_name}</Typography>
              <Typography variant="h6" sx={{ overflowWrap: "anywhere" }}>
                {doc.title}
              </Typography>
              <Typography sx={{ whiteSpace: "pre-wrap", my: 1 }}>
                {doc.description}
              </Typography>
              <Typography variant="caption">
                {doc.uploaded_by_name} ·{" "}
                {new Date(doc.created_at).toLocaleDateString()} ·{" "}
                {Math.ceil(doc.evidence.size / 1024)} KB
              </Typography>
              <Stack direction="row" gap={1}>
                <Button
                  disabled={fetchFile.isPending}
                  onClick={() => fetchFile.mutate(doc)}
                >
                  {t("wsDownload")}
                </Button>
                {property.role === "gm" && (
                  <Button
                    onClick={() => {
                      retire.reset();
                      setArchive(doc);
                    }}
                  >
                    {t("wsArchive")}
                  </Button>
                )}
              </Stack>
            </CardContent>
          </Card>
        ))}
      </Box>
      <Pager page={page} setPage={setPage} data={docs.data} />
      <Dialog
        open={!!mode}
        onClose={() => !create.isPending && !send.isPending && setMode(null)}
        fullWidth
      >
        <Box
          component="form"
          onChange={() => setKey(crypto.randomUUID())}
          onSubmit={(e) => {
            e.preventDefault();
            const values = new FormData(e.currentTarget);
            if (mode === "folder") create.mutate(Object.fromEntries(values));
            else send.mutate(values);
          }}
        >
          <DialogTitle>
            {t(mode === "folder" ? "wsNewFolder" : "wsUpload")}
          </DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {(create.isError || send.isError) && (
                <Alert severity="error">
                  {create.error?.message || send.error?.message}
                </Alert>
              )}
              {mode === "folder" ? (
                <>
                  <TextField
                    required
                    name="name"
                    label={t("wsFolderName")}
                    slotProps={{ htmlInput: { maxLength: 100 } }}
                  />
                  <TextField
                    select
                    name="visibility"
                    label={t("wsVisibility")}
                    defaultValue="staff"
                  >
                    <MenuItem value="staff">{t("wsStaff")}</MenuItem>
                    <MenuItem value="management">{t("wsManagement")}</MenuItem>
                  </TextField>
                </>
              ) : (
                <>
                  <TextField
                    required
                    name="title"
                    label={t("wsTitle")}
                    slotProps={{ htmlInput: { maxLength: 200 } }}
                  />
                  <TextField
                    required
                    select
                    name="folder_id"
                    label={t("wsFolder")}
                    defaultValue={folder || folders.data?.[0]?.id}
                  >
                    {folders.data?.map((f) => (
                      <MenuItem key={f.id} value={f.id}>
                        {f.name}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    multiline
                    name="description"
                    label={t("wsDescription")}
                    slotProps={{ htmlInput: { maxLength: 1000 } }}
                  />
                  <TextField
                    required
                    type="file"
                    name="file"
                    label={t("wsFile")}
                    helperText={t("wsFileHelp")}
                    slotProps={{
                      inputLabel: { shrink: true },
                      htmlInput: {
                        accept: "application/pdf,image/jpeg,image/png",
                      },
                    }}
                  />
                </>
              )}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button
              disabled={create.isPending || send.isPending}
              onClick={() => setMode(null)}
            >
              {t("wsClose")}
            </Button>
            <Button type="submit" disabled={create.isPending || send.isPending}>
              {t("wsSave")}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
      <Dialog
        open={!!archive}
        onClose={() => !retire.isPending && setArchive(null)}
        fullWidth
      >
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault();
            retire.mutate(String(new FormData(e.currentTarget).get("reason")));
          }}
        >
          <DialogTitle>{t("wsArchive")}</DialogTitle>
          <DialogContent>
            <Typography>{t("wsArchiveHelp")}</Typography>
            {retire.isError && (
              <Alert severity="error">{retire.error.message}</Alert>
            )}
            <TextField
              required
              fullWidth
              multiline
              sx={{ mt: 2 }}
              name="reason"
              label={t("wsArchiveReason")}
              slotProps={{ htmlInput: { maxLength: 1000 } }}
            />
          </DialogContent>
          <DialogActions>
            <Button
              disabled={retire.isPending}
              onClick={() => setArchive(null)}
            >
              {t("wsClose")}
            </Button>
            <Button type="submit" disabled={retire.isPending}>
              {t("wsArchive")}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Stack>
  );
}
