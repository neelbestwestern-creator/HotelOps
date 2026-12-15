import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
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
import type { components } from "../../../packages/contracts/api";
import { download, listAll, upload, write } from "./api";
import i18n from "./i18n";

const labels = {
  en: {
    finance: "Expenses & payment exceptions",
    chargebacks: "Chargebacks",
    newExpense: "Add expense",
    businessDate: "Business date",
    expenseDescription: "Description",
    category: "Category",
    glCode: "GL code",
    amount: "Amount",
    currency: "Currency",
    receipt: "Attach receipt",
    documents: "Documents",
    submitExpense: "Submit expense",
    reconcile: "Record reconciliation",
    financeReference: "External ledger / portal reference",
    financeNote: "Review note / correction reason",
    paymentException: "Payment exception",
    lastFour: "Card last four digits only",
    privacyHelp:
      "Use masked payment records. Never upload full card numbers, security codes, guest ID images, or unrelated guest information. Redact documents before uploading.",
    financeHelp:
      "Approvals record internal decisions. Payments, refunds and portal submissions are handled manually outside HotelOps.",
    newCase: "Add chargeback case",
    assignee: "Assigned employee",
    caseReference: "Processor case reference",
    processor: "Processor",
    reasonCode: "Processor reason code",
    reservationReference: "Reservation reference",
    deadline: "Response deadline (local time)",
    responseText: "Factual response supported by evidence",
    save_response: "Save response",
    waive: "Record GM waiver",
    mark_submitted: "Record manual submission",
    outcome: "Record outcome",
    won: "Won",
    lost: "Lost",
    partial: "Partially recovered",
    recoveredAmount: "Amount recovered",
    packet: "Download approved packet",
    attachEvidence: "Attach evidence",
    requiredSlots:
      "Internal preparation checklist; verify processor requirements",
    financeEmpty: "No records yet.",
    editExpense: "Save corrected details",
    paymentKind: "Exception type",
    resolvePayment: "Verify resolution",
    submitted: "Submitted",
    approved: "Approved",
    rejected: "Needs correction",
    reviewed: "Reviewed",
    reconciled: "Reconciled",
    open: "Open",
    closed: "Closed",
    resolve: "Resolve",
    approve: "Approve",
    review: "Review",
    reject: "Return for correction",
    folio: "Folio",
    authorization: "Authorization",
    registration: "Registration (no ID image)",
    service_record: "Service record",
    transaction_record: "Transaction record",
    cancellation_policy: "Cancellation policy",
    communication: "Communication",
    other: "Other",
    fraud: "Fraud",
    services_not_provided: "Services not provided",
    duplicate: "Duplicate",
    cancelled: "Cancelled",
    declined_authorization: "Declined authorization",
    missing_authorization: "Missing authorization",
    balance: "Balance",
    duplicate_charge: "Duplicate charge",
    refund: "Refund",
    direct_bill: "Direct bill",
    clc: "CLC",
  },
  es: {
    finance: "Gastos y excepciones de pago",
    chargebacks: "Contracargos",
    newExpense: "Agregar gasto",
    businessDate: "Fecha operativa",
    expenseDescription: "Descripción",
    category: "Categoría",
    glCode: "Cuenta contable",
    amount: "Importe",
    currency: "Moneda",
    receipt: "Adjuntar recibo",
    documents: "Documentos",
    submitExpense: "Enviar gasto",
    reconcile: "Registrar conciliación",
    financeReference: "Referencia contable / del portal",
    financeNote: "Nota de revisión / motivo de corrección",
    paymentException: "Excepción de pago",
    lastFour: "Solo los últimos cuatro dígitos",
    privacyHelp:
      "Usa registros de pago enmascarados. No subas números completos de tarjeta, códigos de seguridad, imágenes de identificación ni datos de huéspedes ajenos al caso. Oculta los datos sensibles antes de subir.",
    financeHelp:
      "Las aprobaciones registran decisiones internas. Pagos, reembolsos y envíos al portal se realizan manualmente fuera de HotelOps.",
    newCase: "Agregar contracargo",
    assignee: "Empleado asignado",
    caseReference: "Referencia del caso",
    processor: "Procesador",
    reasonCode: "Código de motivo del procesador",
    reservationReference: "Referencia de reserva",
    deadline: "Fecha límite (hora local)",
    responseText: "Respuesta factual respaldada por pruebas",
    save_response: "Guardar respuesta",
    waive: "Registrar exención del gerente",
    mark_submitted: "Registrar envío manual",
    outcome: "Registrar resultado",
    won: "Ganado",
    lost: "Perdido",
    partial: "Recuperación parcial",
    recoveredAmount: "Importe recuperado",
    packet: "Descargar expediente aprobado",
    attachEvidence: "Adjuntar prueba",
    requiredSlots:
      "Lista interna de preparación; verifica los requisitos del procesador",
    financeEmpty: "Aún no hay registros.",
    editExpense: "Guardar correcciones",
    paymentKind: "Tipo de excepción",
    resolvePayment: "Verificar resolución",
    submitted: "Enviado",
    approved: "Aprobado",
    rejected: "Requiere corrección",
    reviewed: "Revisado",
    reconciled: "Conciliado",
    open: "Abierto",
    closed: "Cerrado",
    resolve: "Resolver",
    approve: "Aprobar",
    review: "Revisar",
    reject: "Devolver para corregir",
    folio: "Folio",
    authorization: "Autorización",
    registration: "Registro (sin identificación)",
    service_record: "Registro de servicio",
    transaction_record: "Registro de transacción",
    cancellation_policy: "Política de cancelación",
    communication: "Comunicación",
    other: "Otro",
    fraud: "Fraude",
    services_not_provided: "Servicios no prestados",
    duplicate: "Duplicado",
    cancelled: "Cancelado",
    declined_authorization: "Autorización rechazada",
    missing_authorization: "Falta autorización",
    balance: "Saldo",
    duplicate_charge: "Cargo duplicado",
    refund: "Reembolso",
    direct_bill: "Facturación directa",
    clc: "CLC",
  },
};
Object.entries(labels).forEach(([language, bundle]) =>
  i18n.addResourceBundle(language, "translation", bundle, true, true),
);
type Expense = components["schemas"]["ExpenseOutput"];
type Case = components["schemas"]["CaseOutput"];
type Payment = components["schemas"]["PaymentOutput"];
type Person = components["schemas"]["ParticipantOutput"];
type Evidence = components["schemas"]["EvidenceOutput"];

function useSave(property: string) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({
      path,
      body,
      method,
    }: {
      path: string;
      body: unknown;
      method?: string;
    }) => write(path, body, method),
    onSuccess: () =>
      cache.invalidateQueries({ queryKey: ["finance", property] }),
  });
}
function Errors({ error }: { error: Error | null }) {
  return error ? <Alert severity="error">{error.message}</Alert> : null;
}
function Field({
  name,
  label,
  type = "text",
  value,
  options,
  required = true,
}: {
  name: string;
  label: string;
  type?: string;
  value?: string | number;
  options?: string[];
  required?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <TextField
      name={name}
      label={t(label)}
      type={type}
      defaultValue={value ?? ""}
      required={required}
      select={!!options}
      slotProps={{
        inputLabel: { shrink: true },
        htmlInput: type === "number" ? { step: "0.01", min: 0 } : {},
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
  submit,
  label,
  pending,
}: {
  children: ReactNode;
  submit: (data: Record<string, string>) => void;
  label: string;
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
export function Documents({
  property,
  path,
  version,
  evidence,
  editable,
  slots,
  onUploaded,
}: {
  property: string;
  path: string;
  version: number;
  evidence: Evidence[];
  editable: boolean;
  slots?: string[];
  onUploaded?: (file: Evidence) => void;
}) {
  const { t } = useTranslation();
  const cache = useQueryClient();
  const [slot, setSlot] = useState(slots?.[0] ?? "");
  const send = useMutation({
    mutationFn: (file: File) => {
      const data = new FormData();
      data.append("file", file);
      data.append("version", String(version));
      if (slots) data.append("category", slot);
      return upload<Evidence>(path + "evidence/", data);
    },
    onSuccess: async (file) => {
      onUploaded?.(file);
      await cache.invalidateQueries({ queryKey: ["finance", property] });
      await cache.invalidateQueries({ queryKey: ["work", property] });
    },
  });
  const fetchFile = useMutation({
    mutationFn: (id: string) =>
      download(
        `properties/${property}/evidence/${id}/`,
        `evidence-${id}.${evidence.find((file) => file.id === id)?.mime_type === "application/pdf" ? "pdf" : "jpg"}`,
      ),
  });
  return (
    <Stack spacing={1}>
      <Typography>{t("documents")}</Typography>
      {evidence.map((file, index) => (
        <Button key={file.id} onClick={() => fetchFile.mutate(file.id)}>
          {t("documents")} {index + 1} · {Math.ceil(file.size / 1024)} KB
        </Button>
      ))}
      {editable && (
        <>
          {slots && (
            <TextField
              select
              label={t("category")}
              value={slot}
              onChange={(e) => setSlot(e.target.value)}
            >
              {slots.map((x) => (
                <MenuItem key={x} value={x}>
                  {t(x)}
                </MenuItem>
              ))}
            </TextField>
          )}
          <Button component="label" disabled={send.isPending}>
            {t("attachEvidence")}
            <input
              hidden
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) send.mutate(file);
                e.target.value = "";
              }}
            />
          </Button>
        </>
      )}
      <Errors error={send.error || fetchFile.error} />
    </Stack>
  );
}
function ExpenseFields({ expense }: { expense?: Expense }) {
  return (
    <>
      <Field
        name="business_date"
        label="businessDate"
        type="date"
        value={expense?.business_date}
      />
      <Field
        name="description"
        label="expenseDescription"
        value={expense?.description}
      />
      <Field name="category" label="category" value={expense?.category} />
      <Field
        name="gl_code"
        label="glCode"
        value={expense?.gl_code}
        required={false}
      />
      <Field
        name="amount"
        label="amount"
        type="number"
        value={expense?.amount}
      />
      <Field
        name="currency"
        label="currency"
        value={expense?.currency ?? "USD"}
      />
    </>
  );
}
function ExpenseCard({
  row,
  property,
  role,
  userId,
  department,
}: {
  row: Expense;
  property: string;
  role: string;
  userId: number;
  department: string;
}) {
  const { t } = useTranslation();
  const save = useSave(property);
  const [note, setNote] = useState("");
  const [reference, setReference] = useState("");
  const path = `properties/${property}/expenses/${row.id}/`;
  const own = row.submitted_by_id === userId;
  const editable = own && ["draft", "rejected"].includes(row.status);
  const manager =
    role === "gm" || (role === "supervisor" && department === "accounting");
  const act = (action: string) =>
    save.mutate({
      path: path + "action/",
      body: { version: row.version, action, note, reference },
    });
  return (
    <Card>
      <CardContent>
        <Stack spacing={2}>
          <Typography variant="h6">
            {row.description} · {row.currency} {row.amount}
          </Typography>
          <Typography>
            {row.business_date} · {t(row.status)}
          </Typography>
          {editable && (
            <Form
              label="editExpense"
              pending={save.isPending}
              submit={(data) =>
                save.mutate({
                  path,
                  body: { ...data, version: row.version },
                  method: "PATCH",
                })
              }
            >
              <ExpenseFields expense={row} />
            </Form>
          )}
          <Documents
            property={property}
            path={path}
            version={row.version}
            evidence={row.evidence}
            editable={editable}
          />
          {editable && (
            <Button
              disabled={save.isPending || !row.evidence.length}
              onClick={() => act("submit")}
            >
              {t("submitExpense")}
            </Button>
          )}
          {manager && (
            <>
              <TextField
                label={t("financeNote")}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <TextField
                label={t("financeReference")}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
              {["submitted", "reviewed"].includes(row.status) && (
                <Stack direction="row" spacing={1}>
                  {[
                    "review",
                    "reject",
                    ...(role === "gm" ? ["approve"] : []),
                  ].map((action) => (
                    <Button
                      key={action}
                      disabled={
                        save.isPending || (action === "reject" && !note.trim())
                      }
                      onClick={() => act(action)}
                    >
                      {t(action)}
                    </Button>
                  ))}
                </Stack>
              )}
              {role === "gm" && row.status === "approved" && (
                <Button
                  disabled={save.isPending || !reference.trim()}
                  onClick={() => act("reconcile")}
                >
                  {t("reconcile")}
                </Button>
              )}
            </>
          )}
          {row.revisions.map((revision) => (
            <Typography key={revision.id} variant="body2">
              {new Date(revision.created_at).toLocaleString()} ·{" "}
              {revision.actor_name} · {t(revision.action)} · {revision.note}
            </Typography>
          ))}
          <Errors error={save.error} />
        </Stack>
      </CardContent>
    </Card>
  );
}
function PaymentCard({
  row,
  property,
  role,
}: {
  row: Payment;
  property: string;
  role: string;
}) {
  const { t } = useTranslation();
  const save = useSave(property);
  return (
    <Card>
      <CardContent>
        <Typography>
          {t(row.kind)} · {row.reference} · {row.currency} {row.amount} ·{" "}
          {t(row.status)}
        </Typography>
        <Typography>{row.notes}</Typography>
        <Typography>{row.resolution}</Typography>
        {role !== "employee" && row.status !== "resolved" && (
          <Form
            label="resolvePayment"
            pending={save.isPending}
            submit={(data) =>
              save.mutate({
                path: `properties/${property}/payments/${row.id}/resolve/`,
                body: { ...data, version: row.version },
              })
            }
          >
            <Field name="resolution" label="financeNote" />
          </Form>
        )}
        <Errors error={save.error} />
      </CardContent>
    </Card>
  );
}
export function Finance({
  property,
  role,
  userId,
  department,
}: {
  property: string;
  role: string;
  userId: number;
  department: string;
}) {
  const { t } = useTranslation();
  const save = useSave(property);
  const base = `properties/${property}/`;
  const paymentAccess =
    role === "gm" ||
    ["front_desk", "night_audit", "accounting"].includes(department);
  const expenses = useQuery({
    queryKey: ["finance", property, "expenses"],
    queryFn: () => listAll<Expense>(base + "expenses/"),
  });
  const payments = useQuery({
    queryKey: ["finance", property, "payments"],
    queryFn: () => listAll<Payment>(base + "payments/"),
    enabled: paymentAccess,
  });
  return (
    <Stack spacing={3} sx={{ mt: 3 }}>
      <Typography variant="h5">{t("finance")}</Typography>
      <Alert severity="info">{t("financeHelp")}</Alert>
      <Alert severity="info">{t("privacyHelp")}</Alert>
      <Card>
        <CardContent>
          <Form
            label="newExpense"
            pending={save.isPending}
            submit={(data) =>
              save.mutate({ path: base + "expenses/", body: data })
            }
          >
            <ExpenseFields />
          </Form>
        </CardContent>
      </Card>
      <Errors error={save.error || expenses.error || payments.error} />
      {expenses.data?.length === 0 && (
        <Typography>{t("financeEmpty")}</Typography>
      )}
      {expenses.data?.map((row) => (
        <ExpenseCard
          key={`${row.id}-${row.version}`}
          row={row}
          property={property}
          role={role}
          department={department}
          userId={userId}
        />
      ))}
      {paymentAccess && (
        <>
          <Typography variant="h5">{t("paymentException")}</Typography>
          <Form
            label="paymentException"
            pending={save.isPending}
            submit={(data) =>
              save.mutate({ path: base + "payments/", body: data })
            }
          >
            <Field
              name="kind"
              label="paymentKind"
              options={[
                "declined_authorization",
                "missing_authorization",
                "balance",
                "duplicate_charge",
                "refund",
                "direct_bill",
                "clc",
              ]}
            />
            <Field name="reference" label="financeReference" />
            <Field name="last_four" label="lastFour" required={false} />
            <Field name="amount" label="amount" type="number" />
            <Field name="currency" label="currency" value="USD" />
            <Field name="notes" label="financeNote" />
          </Form>
          {payments.data?.map((row) => (
            <PaymentCard
              key={`${row.id}-${row.version}`}
              row={row}
              property={property}
              role={role}
            />
          ))}
        </>
      )}
    </Stack>
  );
}
function CaseCard({
  row,
  property,
  role,
}: {
  row: Case;
  property: string;
  role: string;
}) {
  const { t } = useTranslation();
  const save = useSave(property);
  const path = `properties/${property}/chargebacks/${row.id}/`;
  const [response, setResponse] = useState(row.response);
  const [note, setNote] = useState("");
  const [reference, setReference] = useState("");
  const [category, setCategory] = useState(row.required_evidence[0] ?? "folio");
  const [outcome, setOutcome] = useState("won");
  const [recovered, setRecovered] = useState("");
  const packet = useMutation({
    mutationFn: () => download(path + "packet/", `chargeback-${row.id}.pdf`),
  });
  const act = (action: string) =>
    save.mutate({
      path: path + "action/",
      body: {
        version: row.version,
        action,
        response,
        note,
        reference,
        category,
        ...(action === "outcome"
          ? { outcome, recovered_amount: recovered }
          : {}),
      },
    });
  return (
    <Card>
      <CardContent>
        <Stack spacing={2}>
          <Typography variant="h6">
            {row.case_reference} · {row.processor} · {row.currency} {row.amount}
          </Typography>
          <Typography
            color={
              row.status === "open" && new Date(row.deadline) < new Date()
                ? "error"
                : undefined
            }
          >
            {t(row.status)} · {t("deadline")}:{" "}
            {new Date(row.deadline).toLocaleString()}
          </Typography>
          <Typography>
            {t("reasonCode")}: {row.reason_code} · {t(row.category)}
          </Typography>
          <Typography>
            {t("requiredSlots")}:{" "}
            {row.required_evidence.map((x) => t(x)).join(", ")}
          </Typography>
          <Documents
            property={property}
            path={path}
            version={row.version}
            evidence={row.documents.map((x) => x.evidence)}
            editable={row.status === "open"}
            slots={[...new Set([...row.required_evidence, "other"])]}
          />
          {row.documents.map((doc) => (
            <Typography variant="body2" key={doc.evidence.id}>
              {doc.sequence}. {t(doc.category)}
            </Typography>
          ))}
          <TextField
            multiline
            minRows={3}
            label={t("responseText")}
            value={response}
            onChange={(e) => setResponse(e.target.value)}
            disabled={row.status !== "open"}
          />
          {row.status === "open" && (
            <Button
              disabled={save.isPending}
              onClick={() => act("save_response")}
            >
              {t("save_response")}
            </Button>
          )}
          {role === "gm" && row.status === "open" && (
            <>
              <TextField
                select
                label={t("category")}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {row.required_evidence.map((x) => (
                  <MenuItem key={x} value={x}>
                    {t(x)}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label={t("financeNote")}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <Button
                disabled={save.isPending || !note.trim()}
                onClick={() => act("waive")}
              >
                {t("waive")}
              </Button>
              <Button
                variant="contained"
                disabled={
                  save.isPending ||
                  response !== row.response ||
                  !row.response.trim()
                }
                onClick={() => act("approve")}
              >
                {t("approve")}
              </Button>
            </>
          )}
          {row.status !== "open" && (
            <Button disabled={packet.isPending} onClick={() => packet.mutate()}>
              {t("packet")}
            </Button>
          )}
          {role === "gm" && row.status === "approved" && (
            <>
              <TextField
                label={t("financeReference")}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
              <Button
                disabled={save.isPending || !reference.trim()}
                onClick={() => act("mark_submitted")}
              >
                {t("mark_submitted")}
              </Button>
            </>
          )}
          {role === "gm" && row.status === "submitted" && (
            <>
              <TextField
                select
                label={t("outcome")}
                value={outcome}
                onChange={(e) => setOutcome(e.target.value)}
              >
                {["won", "lost", "partial"].map((x) => (
                  <MenuItem key={x} value={x}>
                    {t(x)}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                type="number"
                label={t("recoveredAmount")}
                value={recovered}
                onChange={(e) => setRecovered(e.target.value)}
              />
              <Button
                disabled={save.isPending || recovered === ""}
                onClick={() => act("outcome")}
              >
                {t("outcome")}
              </Button>
            </>
          )}
          {row.status === "closed" && (
            <Typography>
              {t(row.outcome)} · {t("recoveredAmount")}: {row.currency}{" "}
              {row.recovered_amount}
            </Typography>
          )}
          <Errors error={save.error || packet.error} />
        </Stack>
      </CardContent>
    </Card>
  );
}
export function Chargebacks({
  property,
  role,
}: {
  property: string;
  role: string;
}) {
  const { t } = useTranslation();
  const save = useSave(property);
  const base = `properties/${property}/`;
  const cases = useQuery({
    queryKey: ["finance", property, "cases"],
    queryFn: () => listAll<Case>(base + "chargebacks/"),
  });
  const people = useQuery({
    queryKey: ["participants", property],
    queryFn: () => listAll<Person>(base + "participants/"),
    enabled: role === "gm",
  });
  return (
    <Stack spacing={3} sx={{ mt: 3 }}>
      <Typography variant="h5">{t("chargebacks")}</Typography>
      <Alert severity="info">{t("financeHelp")}</Alert>
      <Alert severity="info">{t("privacyHelp")}</Alert>
      {role === "gm" && (
        <Card>
          <CardContent>
            <Form
              label="newCase"
              pending={save.isPending}
              submit={(data) =>
                save.mutate({
                  path: base + "chargebacks/",
                  body: {
                    ...data,
                    assignee_id: Number(data.assignee_id),
                    deadline: new Date(data.deadline).toISOString(),
                  },
                })
              }
            >
              <Field name="case_reference" label="caseReference" />
              <Field name="processor" label="processor" />
              <Field name="reason_code" label="reasonCode" />
              <Field
                name="category"
                label="category"
                options={[
                  "fraud",
                  "services_not_provided",
                  "duplicate",
                  "cancelled",
                  "other",
                ]}
              />
              <Field name="amount" label="amount" type="number" />
              <Field name="currency" label="currency" value="USD" />
              <Field name="last_four" label="lastFour" required={false} />
              <Field
                name="reservation_reference"
                label="reservationReference"
              />
              <Field name="deadline" label="deadline" type="datetime-local" />
              <TextField
                select
                name="assignee_id"
                label={t("assignee")}
                required
                defaultValue=""
              >
                {people.data?.map((person) => (
                  <MenuItem key={person.user_id} value={person.user_id}>
                    {person.username}
                  </MenuItem>
                ))}
              </TextField>
            </Form>
          </CardContent>
        </Card>
      )}
      <Errors error={save.error || cases.error || people.error} />
      {cases.data?.length === 0 && <Typography>{t("financeEmpty")}</Typography>}
      {cases.data?.map((row) => (
        <CaseCard
          key={`${row.id}-${row.version}`}
          row={row}
          property={property}
          role={role}
        />
      ))}
    </Stack>
  );
}
