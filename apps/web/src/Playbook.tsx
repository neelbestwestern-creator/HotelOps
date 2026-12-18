import { useState } from "react";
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
  LinearProgress,
  MenuItem,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { get, listAll, write, type Page, type Property } from "./api";
import type { components } from "../../../packages/contracts/api";
import i18n from "./i18n";

const en = {
  pbTitle: "Playbook",
  myTraining: "My training",
  pbTeam: "Team training",
  pbCourses: "Course library",
  pbIntro:
    "Learn your property's procedures and keep track of required training.",
  pbNew: "Create course",
  pbPublish: "Publish course",
  pbAssign: "Assign training",
  pbRead: "Read course",
  pbContinue: "Continue learning",
  pbRecord: "View learning record",
  pbEmpty: "No training records in this view.",
  pbCourseEmpty:
    "No courses published yet. Your GM can add approved training content.",
  pbTitleEn: "Course title (English)",
  pbTitleEs: "Course title (Spanish)",
  pbLessonEn: "Lesson title (English)",
  pbLessonEs: "Lesson title (Spanish)",
  pbBodyEn: "Lesson content (English)",
  pbBodyEs: "Lesson content (Spanish)",
  pbMinutes: "Estimated minutes",
  pbAdd: "Add lesson",
  pbRemove: "Remove last lesson",
  pbLesson: "Lesson",
  pbPublishHelp:
    "Published content is fixed. Publish a new course to correct it. Use approved procedures in both languages; do not include guest, payment or private personnel information.",
  pbConfirmPublish:
    "I reviewed both languages and approve this course for property staff.",
  pbStaff: "Staff member",
  pbDue: "Due date",
  pbClose: "Close",
  pbSave: "Assign",
  pbNext: "Next lesson",
  pbPrevious: "Previous lesson",
  pbAck: "I have read and understood this lesson.",
  pbCompleteLesson: "Record acknowledgment",
  pbAcknowledged: "Acknowledged",
  pbCompleted: "Completed",
  pbArchive: "Archive course",
  pbArchiveHelp:
    "This removes the course from the library and prevents new assignments. Existing assignments and learning records remain available.",
  pbArchived: "Archived course",
  pbAll: "All statuses",
  pb_assigned: "Assigned",
  pb_overdue: "Overdue",
  pb_complete: "Complete",
  pbProgress: "{{progress}}% complete",
  pbSize: "{{count}} lessons · approximately {{minutes}} minutes",
  pbCount: "{{count}} records · page {{page}}",
  pbPageNext: "Next page",
  pbPagePrevious: "Previous page",
  pbRecordHelp:
    "Acknowledgments record reading and understanding. They are not a professional certification or a skills assessment.",
  pbNoPeople: "No eligible active staff are available.",
  pbSaved: "Saved.",
};
const es: typeof en = {
  pbTitle: "Manual de formación",
  myTraining: "Mi formación",
  pbTeam: "Formación del equipo",
  pbCourses: "Biblioteca de cursos",
  pbIntro:
    "Aprenda los procedimientos de su propiedad y consulte su formación obligatoria.",
  pbNew: "Crear curso",
  pbPublish: "Publicar curso",
  pbAssign: "Asignar formación",
  pbRead: "Leer curso",
  pbContinue: "Continuar formación",
  pbRecord: "Ver registro",
  pbEmpty: "No hay registros en esta vista.",
  pbCourseEmpty:
    "No hay cursos publicados. El gerente puede agregar contenido aprobado.",
  pbTitleEn: "Título del curso (inglés)",
  pbTitleEs: "Título del curso (español)",
  pbLessonEn: "Título de lección (inglés)",
  pbLessonEs: "Título de lección (español)",
  pbBodyEn: "Contenido (inglés)",
  pbBodyEs: "Contenido (español)",
  pbMinutes: "Minutos estimados",
  pbAdd: "Agregar lección",
  pbRemove: "Quitar última lección",
  pbLesson: "Lección",
  pbPublishHelp:
    "El contenido publicado es fijo. Publique otro curso para corregirlo. Use procedimientos aprobados en ambos idiomas; no incluya datos privados de huéspedes, pagos o personal.",
  pbConfirmPublish: "Revisé ambos idiomas y apruebo el curso para el personal.",
  pbStaff: "Empleado",
  pbDue: "Fecha límite",
  pbClose: "Cerrar",
  pbSave: "Asignar",
  pbNext: "Siguiente lección",
  pbPrevious: "Lección anterior",
  pbAck: "He leído y comprendido esta lección.",
  pbCompleteLesson: "Registrar confirmación",
  pbAcknowledged: "Confirmado",
  pbCompleted: "Completado",
  pbArchive: "Archivar curso",
  pbArchiveHelp:
    "Quita el curso de la biblioteca e impide nuevas asignaciones. Conserva las asignaciones y los registros existentes.",
  pbArchived: "Curso archivado",
  pbAll: "Todos los estados",
  pb_assigned: "Asignado",
  pb_overdue: "Vencido",
  pb_complete: "Completado",
  pbProgress: "{{progress}}% completado",
  pbSize: "{{count}} lecciones · aproximadamente {{minutes}} minutos",
  pbCount: "{{count}} registros · página {{page}}",
  pbPageNext: "Página siguiente",
  pbPagePrevious: "Página anterior",
  pbRecordHelp:
    "Las confirmaciones registran lectura y comprensión. No constituyen una certificación profesional ni una evaluación de habilidades.",
  pbNoPeople: "No hay empleados activos disponibles.",
  pbSaved: "Guardado.",
};
Object.entries({ en, es }).forEach(([lang, labels]) =>
  i18n.addResourceBundle(lang, "translation", labels, true, true),
);
type Course = components["schemas"]["CourseOutput"];
type Summary = components["schemas"]["CourseSummary"];
type Training = components["schemas"]["TrainingOutput"];
type Lesson = components["schemas"]["Lesson"];
type Person = components["schemas"]["ParticipantOutput"];
const blankLesson = (): Lesson => ({
  title_en: "",
  title_es: "",
  body_en: "",
  body_es: "",
  minutes: 5,
});

export function Playbook({
  property,
  user,
}: {
  property: Property;
  user: number;
}) {
  const { t, i18n } = useTranslation();
  const cache = useQueryClient();
  const base = `properties/${property.id}/playbook/`;
  const manager = property.role !== "employee";
  const [view, setView] = useState("mine");
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("all");
  const [creating, setCreating] = useState(false);
  const [assigning, setAssigning] = useState<Summary | null>(null);
  const [archiving, setArchiving] = useState<Summary | null>(null);
  const [reading, setReading] = useState<{
    course: Summary;
    assignment?: Training;
  } | null>(null);
  const [index, setIndex] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const title = (c: { title_en: string; title_es: string }) =>
    i18n.language === "es" ? c.title_es : c.title_en;
  const rows = useQuery({
    queryKey: ["training", property.id, view, page, status],
    queryFn: () =>
      get<Page<Training>>(
        `${base}assignments/?mine=${view === "mine" ? "true" : "false"}&status=${status}&page=${page}`,
      ),
    enabled: view !== "courses",
  });
  const courses = useQuery({
    queryKey: ["courses", property.id, page],
    queryFn: () => get<Page<Summary>>(`${base}courses/?page=${page}`),
    enabled: view === "courses",
  });
  const people = useQuery({
    queryKey: ["training-people", property.id],
    queryFn: () => listAll<Person>(`properties/${property.id}/participants/`),
    enabled: !!assigning && manager,
  });
  const content = useQuery({
    queryKey: ["course", property.id, reading?.course.id],
    queryFn: () => get<Course>(`${base}courses/${reading!.course.id}/`),
    enabled: !!reading,
  });
  const refresh = () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: ["training", property.id] }),
      cache.invalidateQueries({ queryKey: ["courses", property.id] }),
      cache.invalidateQueries({ queryKey: ["my-work", property.id] }),
    ]);
  const assign = useMutation({
    mutationFn: (values: { assignee_id: number; due_date: string }) =>
      write(`${base}assignments/`, { ...values, course_id: assigning!.id }),
    onSuccess: async () => {
      setAssigning(null);
      await refresh();
    },
  });
  const archive = useMutation({
    mutationFn: () => write(`${base}courses/${archiving!.id}/archive/`, {}),
    onSuccess: async () => {
      setArchiving(null);
      await refresh();
    },
  });
  const acknowledge = useMutation({
    mutationFn: () =>
      write<Training>(
        `${base}assignments/${reading!.assignment!.id}/acknowledge/`,
        { lesson: index, acknowledge: true },
      ),
    onSuccess: async (row) => {
      setReading({ course: row.course, assignment: row });
      setConfirmed(false);
      await refresh();
    },
  });
  const openReader = (course: Summary, assignment?: Training) => {
    const done = (assignment?.acknowledged ?? {}) as Record<string, string>;
    setIndex(
      Array.from({ length: course.lesson_count }, (_, n) => n).find(
        (n) => !done[String(n)],
      ) ?? 0,
    );
    setConfirmed(false);
    acknowledge.reset();
    setReading({ course, assignment });
  };
  const lesson = content.data?.lessons[index];
  const stamp = (
    reading?.assignment?.acknowledged as Record<string, string> | undefined
  )?.[String(index)];
  const current = view === "courses" ? courses : rows;
  return (
    <Stack spacing={2}>
      <Stack
        direction="row"
        justifyContent="space-between"
        gap={1}
        flexWrap="wrap"
      >
        <Typography variant="h5">{t("pbTitle")}</Typography>
        {property.role === "gm" && (
          <Button variant="contained" onClick={() => setCreating(true)}>
            {t("pbNew")}
          </Button>
        )}
      </Stack>
      <Typography color="text.secondary">{t("pbIntro")}</Typography>
      <Tabs
        value={view}
        variant="scrollable"
        allowScrollButtonsMobile
        onChange={(_, value) => {
          setView(value);
          setPage(1);
        }}
      >
        <Tab value="mine" label={t("myTraining")} />
        {manager && <Tab value="team" label={t("pbTeam")} />}
        <Tab value="courses" label={t("pbCourses")} />
      </Tabs>
      {view !== "courses" && (
        <TextField
          select
          label={t("status")}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          sx={{ maxWidth: 300 }}
        >
          {["all", "assigned", "overdue", "complete"].map((s) => (
            <MenuItem key={s} value={s}>
              {t(s === "all" ? "pbAll" : `pb_${s}`)}
            </MenuItem>
          ))}
        </TextField>
      )}
      {current.isPending && <Typography>{t("loading")}</Typography>}
      {current.isError && (
        <Alert
          severity="error"
          action={
            <Button onClick={() => void current.refetch()}>{t("retry")}</Button>
          }
        >
          {t("unavailable")}
        </Alert>
      )}
      {current.data?.count === 0 && (
        <Alert severity="info">
          {t(view === "courses" ? "pbCourseEmpty" : "pbEmpty")}
        </Alert>
      )}
      {view !== "courses" &&
        rows.data?.results.map((row) => (
          <Card key={row.id}>
            <CardContent>
              <Stack spacing={1.5}>
                <Typography variant="h6">{title(row.course)}</Typography>
                <Stack direction="row" gap={1} flexWrap="wrap">
                  <Chip
                    label={t(`pb_${row.status}`)}
                    color={row.status === "overdue" ? "warning" : "default"}
                  />
                  {row.course.archived && <Chip label={t("pbArchived")} />}
                </Stack>
                <Typography>
                  {row.assignee_name} · {t("pbDue")}: {row.due_date}
                </Typography>
                <LinearProgress
                  aria-label={t("pbProgress", { progress: row.progress })}
                  variant="determinate"
                  value={row.progress}
                />
                <Typography variant="body2">
                  {t("pbProgress", { progress: row.progress })}
                </Typography>
                {row.completed_at && (
                  <Typography variant="body2">
                    {t("pbCompleted")}:{" "}
                    {new Date(row.completed_at).toLocaleString(i18n.language)}
                  </Typography>
                )}
                <Button onClick={() => openReader(row.course, row)}>
                  {t(
                    row.assignee_id === user && !row.completed_at
                      ? "pbContinue"
                      : "pbRecord",
                  )}
                </Button>
              </Stack>
            </CardContent>
          </Card>
        ))}
      {view === "courses" &&
        courses.data?.results.map((course) => (
          <Card key={course.id}>
            <CardContent>
              <Stack spacing={1}>
                <Typography variant="h6">{title(course)}</Typography>
                <Typography color="text.secondary">
                  {t("pbSize", {
                    count: course.lesson_count,
                    minutes: course.minutes,
                  })}
                </Typography>
                <Stack direction="row" gap={1} flexWrap="wrap">
                  <Button onClick={() => openReader(course)}>
                    {t("pbRead")}
                  </Button>
                  {manager && (
                    <Button
                      onClick={() => {
                        assign.reset();
                        setAssigning(course);
                      }}
                    >
                      {t("pbAssign")}
                    </Button>
                  )}
                  {property.role === "gm" && (
                    <Button
                      onClick={() => {
                        archive.reset();
                        setArchiving(course);
                      }}
                    >
                      {t("pbArchive")}
                    </Button>
                  )}
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        ))}
      {current.data && (
        <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center">
          <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
            {t("pbPagePrevious")}
          </Button>
          <Typography>
            {t("pbCount", { count: current.data.count, page })}
          </Typography>
          <Button
            disabled={!current.data.next}
            onClick={() => setPage(page + 1)}
          >
            {t("pbPageNext")}
          </Button>
        </Stack>
      )}
      {creating && (
        <CourseEditor
          base={base}
          onClose={() => setCreating(false)}
          onSaved={async () => {
            setCreating(false);
            setView("courses");
            setPage(1);
            await refresh();
          }}
        />
      )}
      <Dialog
        open={!!assigning}
        onClose={() => !assign.isPending && setAssigning(null)}
        fullWidth
      >
        <DialogTitle>
          {t("pbAssign")}: {assigning && title(assigning)}
        </DialogTitle>
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault();
            const values = new FormData(e.currentTarget);
            assign.mutate({
              assignee_id: Number(values.get("person")),
              due_date: String(values.get("due")),
            });
          }}
        >
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {people.isPending && <Typography>{t("loading")}</Typography>}
              {people.isError && (
                <Alert severity="error">{t("unavailable")}</Alert>
              )}
              {people.data?.length === 0 && (
                <Alert severity="info">{t("pbNoPeople")}</Alert>
              )}
              <TextField
                select
                required
                name="person"
                label={t("pbStaff")}
                defaultValue=""
                disabled={assign.isPending}
              >
                {people.data?.map((person) => (
                  <MenuItem key={person.user_id} value={person.user_id}>
                    {person.username} · {t(person.department)}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                required
                name="due"
                label={t("pbDue")}
                type="date"
                slotProps={{ inputLabel: { shrink: true } }}
                disabled={assign.isPending}
              />
              {assign.error && (
                <Alert severity="error">{assign.error.message}</Alert>
              )}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button
              disabled={assign.isPending}
              onClick={() => setAssigning(null)}
            >
              {t("pbClose")}
            </Button>
            <Button
              type="submit"
              disabled={assign.isPending || !people.data?.length}
            >
              {t("pbSave")}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
      <Dialog
        open={!!archiving}
        onClose={() => !archive.isPending && setArchiving(null)}
      >
        <DialogTitle>{t("pbArchive")}</DialogTitle>
        <DialogContent>
          <Typography>{t("pbArchiveHelp")}</Typography>
          {archive.error && (
            <Alert severity="error">{archive.error.message}</Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            disabled={archive.isPending}
            onClick={() => setArchiving(null)}
          >
            {t("pbClose")}
          </Button>
          <Button disabled={archive.isPending} onClick={() => archive.mutate()}>
            {t("pbArchive")}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={!!reading}
        onClose={() => !acknowledge.isPending && setReading(null)}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle>{reading && title(reading.course)}</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            {content.isPending && <Typography>{t("loading")}</Typography>}
            {content.isError && (
              <Alert
                severity="error"
                action={
                  <Button onClick={() => void content.refetch()}>
                    {t("retry")}
                  </Button>
                }
              >
                {t("unavailable")}
              </Alert>
            )}
            {lesson && (
              <>
                <Typography variant="overline">
                  {t("pbLesson")} {index + 1} / {content.data!.lessons.length}
                </Typography>
                <Typography variant="h6">{title(lesson)}</Typography>
                <Typography
                  sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                >
                  {i18n.language === "es" ? lesson.body_es : lesson.body_en}
                </Typography>
                {stamp && (
                  <Alert severity="success">
                    {t("pbAcknowledged")}:{" "}
                    {new Date(stamp).toLocaleString(i18n.language)}
                  </Alert>
                )}
                {reading?.assignment?.assignee_id === user && !stamp && (
                  <>
                    <FormControlLabel
                      control={
                        <Checkbox
                          checked={confirmed}
                          disabled={acknowledge.isPending}
                          onChange={(e) => setConfirmed(e.target.checked)}
                        />
                      }
                      label={t("pbAck")}
                    />
                    <Button
                      variant="contained"
                      disabled={!confirmed || acknowledge.isPending}
                      onClick={() => acknowledge.mutate()}
                    >
                      {t("pbCompleteLesson")}
                    </Button>
                  </>
                )}
                <Stack direction="row" justifyContent="space-between">
                  <Button
                    disabled={index === 0 || acknowledge.isPending}
                    onClick={() => {
                      setIndex(index - 1);
                      setConfirmed(false);
                      acknowledge.reset();
                    }}
                  >
                    {t("pbPrevious")}
                  </Button>
                  <Button
                    disabled={
                      index === content.data!.lessons.length - 1 ||
                      acknowledge.isPending
                    }
                    onClick={() => {
                      setIndex(index + 1);
                      setConfirmed(false);
                      acknowledge.reset();
                    }}
                  >
                    {t("pbNext")}
                  </Button>
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  {t("pbRecordHelp")}
                </Typography>
              </>
            )}
            {acknowledge.error && (
              <Alert severity="error">{acknowledge.error.message}</Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button
            disabled={acknowledge.isPending}
            onClick={() => setReading(null)}
          >
            {t("pbClose")}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

function CourseEditor({
  base,
  onClose,
  onSaved,
}: {
  base: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [titleEn, setTitleEn] = useState("");
  const [titleEs, setTitleEs] = useState("");
  const [lessons, setLessons] = useState<Lesson[]>([blankLesson()]);
  const [approved, setApproved] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const changed = () => {
    setKey(crypto.randomUUID());
    setApproved(false);
  };
  const publish = useMutation({
    mutationFn: () =>
      write(`${base}courses/`, {
        title_en: titleEn,
        title_es: titleEs,
        lessons,
        idempotency_key: key,
      }),
    onSuccess: onSaved,
  });
  return (
    <Dialog
      open
      fullWidth
      maxWidth="md"
      onClose={() => !publish.isPending && onClose()}
    >
      <DialogTitle>{t("pbNew")}</DialogTitle>
      <Box
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (approved) publish.mutate();
        }}
      >
        <DialogContent>
          <Stack spacing={2}>
            <Alert severity="info">{t("pbPublishHelp")}</Alert>
            <TextField
              required
              label={t("pbTitleEn")}
              value={titleEn}
              disabled={publish.isPending}
              slotProps={{ htmlInput: { maxLength: 200 } }}
              onChange={(e) => {
                setTitleEn(e.target.value);
                changed();
              }}
            />
            <TextField
              required
              label={t("pbTitleEs")}
              value={titleEs}
              disabled={publish.isPending}
              slotProps={{ htmlInput: { maxLength: 200 } }}
              onChange={(e) => {
                setTitleEs(e.target.value);
                changed();
              }}
            />
            {lessons.map((lesson, n) => (
              <Card key={n}>
                <CardContent>
                  <Stack spacing={2}>
                    <Typography variant="h6">
                      {t("pbLesson")} {n + 1}
                    </Typography>
                    {(
                      [
                        ["title_en", "pbLessonEn"],
                        ["title_es", "pbLessonEs"],
                        ["body_en", "pbBodyEn"],
                        ["body_es", "pbBodyEs"],
                      ] as const
                    ).map(([field, label]) => (
                      <TextField
                        key={field}
                        required
                        label={t(label)}
                        value={lesson[field]}
                        disabled={publish.isPending}
                        multiline={field.startsWith("body")}
                        minRows={field.startsWith("body") ? 4 : undefined}
                        slotProps={{
                          htmlInput: {
                            maxLength: field.startsWith("body") ? 10000 : 200,
                          },
                        }}
                        onChange={(e) => {
                          setLessons(
                            lessons.map((item, i) =>
                              i === n
                                ? { ...item, [field]: e.target.value }
                                : item,
                            ),
                          );
                          changed();
                        }}
                      />
                    ))}
                    <TextField
                      required
                      label={t("pbMinutes")}
                      type="number"
                      value={lesson.minutes}
                      disabled={publish.isPending}
                      slotProps={{ htmlInput: { min: 1, max: 120, step: 1 } }}
                      onChange={(e) => {
                        setLessons(
                          lessons.map((item, i) =>
                            i === n
                              ? { ...item, minutes: Number(e.target.value) }
                              : item,
                          ),
                        );
                        changed();
                      }}
                    />
                  </Stack>
                </CardContent>
              </Card>
            ))}
            <Stack direction="row" gap={1}>
              <Button
                disabled={publish.isPending || lessons.length >= 30}
                onClick={() => {
                  setLessons([...lessons, blankLesson()]);
                  changed();
                }}
              >
                {t("pbAdd")}
              </Button>
              <Button
                disabled={publish.isPending || lessons.length === 1}
                onClick={() => {
                  setLessons(lessons.slice(0, -1));
                  changed();
                }}
              >
                {t("pbRemove")}
              </Button>
            </Stack>
            <FormControlLabel
              control={
                <Checkbox
                  checked={approved}
                  disabled={publish.isPending}
                  onChange={(e) => setApproved(e.target.checked)}
                />
              }
              label={t("pbConfirmPublish")}
            />
            {publish.error && (
              <Alert severity="error">{publish.error.message}</Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={publish.isPending} onClick={onClose}>
            {t("pbClose")}
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={!approved || publish.isPending}
          >
            {t("pbPublish")}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
