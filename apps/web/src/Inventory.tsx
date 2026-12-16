import { useState, useRef } from "react";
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
import { get, write, listAll, download, type Page } from "./api";
import i18n from "./i18n";

i18n.addResourceBundle(
  "en",
  "translation",
  {
    inventory: "Market inventory",
    catalog: "SKU catalog",
    newSKU: "Add product",
    product: "Product",
    skuCode: "SKU code",
    vendor: "Vendor",
    target: "Target stock",
    packSize: "Case pack size",
    roundPack: "Round to case packs",
    unitCost: "Unit cost",
    sellable: "Sellable units",
    count_shelf_sellable: "Sellable shelf units",
    count_storage_sellable: "Sellable storage units",
    count_expired: "Expired units (excluded)",
    count_damaged: "Damaged units (excluded)",
    notRecorded: "Not recorded",
    inbound: "Confirmed inbound",
    orderUnits: "Suggested units",
    sundayCount: "Submit Sunday count",
    countHelp:
      "Count shelf and storage stock. Exclude expired or damaged items. Every active product needs a count; blank is not zero.",
    correctionReason: "GM correction reason",
    purchaseDrafts: "Purchase drafts",
    generatePurchase: "Create purchase draft",
    mark_ordered: "Record manual order",
    reference: "Order reference / reason",
    receive: "Record receiving",
    receivedUnits: "Units received",
    discrepancy: "Receiving discrepancy",
    ordered: "Ordered",
    received: "Received",
    cancelled: "Cancelled",
    cancelPurchase: "Cancel purchase",
    purchaseHelp:
      "Approval does not place an order. Record the vendor confirmation only after ordering manually.",
    noCounts: "No submitted count is available. Missing counts are not zero.",
  },
  true,
  true,
);
i18n.addResourceBundle(
  "es",
  "translation",
  {
    inventory: "Inventario de tienda",
    catalog: "Catálogo de productos",
    newSKU: "Agregar producto",
    product: "Producto",
    skuCode: "Código SKU",
    vendor: "Proveedor",
    target: "Existencia objetivo",
    packSize: "Unidades por caja",
    roundPack: "Redondear a cajas completas",
    unitCost: "Costo unitario",
    sellable: "Unidades vendibles",
    count_shelf_sellable: "Unidades vendibles en estante",
    count_storage_sellable: "Unidades vendibles en almac\u00e9n",
    count_expired: "Unidades vencidas (excluidas)",
    count_damaged: "Unidades da\u00f1adas (excluidas)",
    notRecorded: "Sin registrar",
    inbound: "Entrada confirmada",
    orderUnits: "Unidades sugeridas",
    sundayCount: "Enviar conteo del domingo",
    countHelp:
      "Cuenta estantes y almacén. Excluye productos vencidos o dañados. Cada producto activo requiere un conteo; vacío no significa cero.",
    correctionReason: "Motivo de corrección del gerente",
    purchaseDrafts: "Borradores de compra",
    generatePurchase: "Crear borrador de compra",
    mark_ordered: "Registrar pedido manual",
    reference: "Referencia de pedido / motivo",
    receive: "Registrar recepción",
    receivedUnits: "Unidades recibidas",
    discrepancy: "Diferencia en recepción",
    ordered: "Pedido",
    received: "Recibido",
    cancelled: "Cancelado",
    cancelPurchase: "Cancelar compra",
    purchaseHelp:
      "La aprobación no hace el pedido. Registra la confirmación del proveedor después de pedir manualmente.",
    noCounts:
      "No hay un conteo enviado. Los conteos faltantes no equivalen a cero.",
  },
  true,
  true,
);

type SKU = components["schemas"]["SKUOutput"];
type Count = components["schemas"]["CountOutput"];
type Purchase = components["schemas"]["PurchaseOutput"];
type StockLine = {
  sku_id: number;
  code: string;
  name: string;
  sellable: number;
  shelf_sellable?: number | null;
  storage_sellable?: number | null;
  expired?: number | null;
  damaged?: number | null;
  target: number;
  inbound: number;
  units: number;
  estimated_cost: string;
};

function StockTable({ lines }: { lines: StockLine[] }) {
  const { t } = useTranslation();
  return (
    <Box sx={{ overflowX: "auto" }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            {["product", "sellable", "target", "inbound", "orderUnits"].map(
              (key) => (
                <TableCell key={key}>{t(key)}</TableCell>
              ),
            )}
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((line) => (
            <TableRow key={line.sku_id}>
              <TableCell>
                {line.code} · {line.name}
              </TableCell>
              <TableCell>
                {line.sellable}
                <Typography
                  variant="caption"
                  component="div"
                  color="text.secondary"
                >
                  {(
                    [
                      "shelf_sellable",
                      "storage_sellable",
                      "expired",
                      "damaged",
                    ] as const
                  )
                    .map(
                      (key) =>
                        `${t(`count_${key}`)}: ${line[key] ?? t("notRecorded")}`,
                    )
                    .join(" / ")}
                </Typography>
              </TableCell>
              <TableCell>{line.target}</TableCell>
              <TableCell>{line.inbound}</TableCell>
              <TableCell>{line.units}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}

function SKUForm({
  property,
  initial,
  onClose,
}: {
  property: string;
  initial?: SKU;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [form, setForm] = useState({
    code: initial?.code ?? "",
    name: initial?.name ?? "",
    vendor: initial?.vendor ?? "",
    target: initial?.target ?? 0,
    pack_size: initial?.pack_size ?? 1,
    round_to_pack: initial?.round_to_pack ?? true,
    unit_cost: initial?.unit_cost ?? "0.00",
    active: initial?.active ?? true,
  });
  const mutation = useMutation({
    mutationFn: () =>
      write(
        `properties/${property}/inventory/skus/${initial ? `${initial.id}/` : ""}`,
        { ...form, ...(initial ? { version: initial.version } : {}) },
        initial ? "PATCH" : "POST",
      ),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["skus", property] });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth>
      <DialogTitle>{t(initial ? "edit" : "newSKU")}</DialogTitle>
      <DialogContent>
        <Stack
          component="form"
          id="sku-form"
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
            label={t("skuCode")}
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
          />
          <TextField
            required
            label={t("product")}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <TextField
            label={t("vendor")}
            value={form.vendor}
            onChange={(e) => setForm({ ...form, vendor: e.target.value })}
          />
          <TextField
            required
            type="number"
            label={t("target")}
            slotProps={{ htmlInput: { min: 0, max: 1000000 } }}
            value={form.target}
            onChange={(e) =>
              setForm({ ...form, target: Number(e.target.value) })
            }
          />
          <TextField
            required
            type="number"
            label={t("packSize")}
            slotProps={{ htmlInput: { min: 1, max: 10000 } }}
            value={form.pack_size}
            onChange={(e) =>
              setForm({ ...form, pack_size: Number(e.target.value) })
            }
          />
          <TextField
            required
            type="number"
            label={t("unitCost")}
            slotProps={{ htmlInput: { min: 0, step: "0.01" } }}
            value={form.unit_cost}
            onChange={(e) => setForm({ ...form, unit_cost: e.target.value })}
          />
          <FormControlLabel
            label={t("roundPack")}
            control={
              <Checkbox
                checked={form.round_to_pack}
                onChange={(_, checked) =>
                  setForm({ ...form, round_to_pack: checked })
                }
              />
            }
          />
          <FormControlLabel
            label={t("active")}
            control={
              <Checkbox
                checked={form.active}
                onChange={(_, checked) => setForm({ ...form, active: checked })}
              />
            }
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("cancel")}</Button>
        <Button type="submit" form="sku-form" disabled={mutation.isPending}>
          {t("save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function CountForm({
  property,
  skus,
  gm,
  onClose,
}: {
  property: string;
  skus: SKU[];
  gm: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [values, setValues] = useState<Record<number, Record<string, string>>>(
    {},
  );
  const [requestKey] = useState(crypto.randomUUID());
  const active = skus.filter((sku) => sku.active);
  const mutation = useMutation({
    mutationFn: () =>
      write(`properties/${property}/inventory/counts/`, {
        business_date: date,
        idempotency_key: requestKey,
        correction_reason: reason,
        lines: active.map((sku) => ({
          sku_id: sku.id,
          ...Object.fromEntries(
            ["shelf_sellable", "storage_sellable", "expired", "damaged"].map(
              (key) => [
                key,
                values[sku.id]?.[key] === undefined ||
                values[sku.id][key] === ""
                  ? null
                  : Number(values[sku.id][key]),
              ],
            ),
          ),
        })),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["counts", property] });
      void client.invalidateQueries({ queryKey: ["purchases", property] });
      onClose();
    },
  });
  return (
    <Dialog open fullWidth onClose={mutation.isPending ? undefined : onClose}>
      <DialogTitle>{t("sundayCount")}</DialogTitle>
      <DialogContent>
        <Stack
          component="form"
          id="count-form"
          spacing={2}
          sx={{ pt: 2 }}
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
        >
          <Alert severity="info">{t("countHelp")}</Alert>
          {mutation.isError && (
            <Alert severity="error">{mutation.error.message}</Alert>
          )}
          <TextField
            required
            type="date"
            label={t("businessDate")}
            slotProps={{ inputLabel: { shrink: true } }}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          {active.map((sku) => (
            <Box
              key={sku.id}
              component="fieldset"
              sx={{
                border: 1,
                borderColor: "divider",
                borderRadius: 2,
                p: 2,
                m: 0,
                minWidth: 0,
              }}
            >
              <Typography component="legend" sx={{ px: 1, fontWeight: 600 }}>
                {sku.code} &middot; {sku.name}
              </Typography>
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                  gap: 2,
                }}
              >
                {[
                  "shelf_sellable",
                  "storage_sellable",
                  "expired",
                  "damaged",
                ].map((key) => (
                  <TextField
                    key={key}
                    required
                    type="number"
                    slotProps={{ htmlInput: { min: 0, max: 1000000, step: 1 } }}
                    label={`${sku.code} - ${t(`count_${key}`)}`}
                    value={values[sku.id]?.[key] ?? ""}
                    onChange={(e) =>
                      setValues({
                        ...values,
                        [sku.id]: { ...values[sku.id], [key]: e.target.value },
                      })
                    }
                  />
                ))}
              </Box>
            </Box>
          ))}
          {gm && (
            <TextField
              label={t("correctionReason")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={mutation.isPending}>
          {t("cancel")}
        </Button>
        <Button
          type="submit"
          form="count-form"
          disabled={mutation.isPending || active.length === 0}
        >
          {t("submit")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function PurchaseDetail({
  property,
  initial,
  onClose,
}: {
  property: string;
  initial: Purchase;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [purchase, setPurchase] = useState(initial);
  const [reference, setReference] = useState("");
  const [quantities, setQuantities] = useState<Record<number, string>>({});
  const receiptKeys = useRef<Record<number, string>>({});
  const [note, setNote] = useState("");
  const refresh = (value: Purchase) => {
    setPurchase(value);
    void client.invalidateQueries({ queryKey: ["purchases", property] });
  };
  const action = useMutation({
    mutationFn: (name: string) =>
      write<Purchase>(
        `properties/${property}/inventory/purchases/${purchase.id}/action/`,
        { version: purchase.version, action: name, reference },
      ),
    onSuccess: refresh,
  });
  const receipt = useMutation({
    mutationFn: (line: number) =>
      write<Purchase>(
        `properties/${property}/inventory/purchases/${purchase.id}/receive/`,
        {
          line_id: line,
          units: Number(quantities[line]),
          discrepancy: note,
          idempotency_key: (receiptKeys.current[line] ??= crypto.randomUUID()),
        },
      ),
    onSuccess: (value, line) => {
      delete receiptKeys.current[line];
      setQuantities((current) => ({ ...current, [line]: "" }));
      refresh(value);
    },
  });
  const exportFile = useMutation({
    mutationFn: (kind: string) =>
      download(
        `properties/${property}/inventory/purchases/${purchase.id}/export/${kind}/`,
        `purchase.${kind}`,
      ),
  });
  const error = action.error || receipt.error || exportFile.error;
  return (
    <Dialog open fullWidth maxWidth="md" onClose={onClose}>
      <DialogTitle>
        {t("purchaseDrafts")} · {purchase.business_date} · {t(purchase.status)}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={3}>
          <Alert severity="info">{t("purchaseHelp")}</Alert>
          {error && <Alert severity="error">{error.message}</Alert>}
          <StockTable lines={purchase.snapshot as StockLine[]} />
          <Stack direction="row">
            <Button onClick={() => exportFile.mutate("pdf")}>PDF</Button>
            <Button onClick={() => exportFile.mutate("xlsx")}>XLSX</Button>
          </Stack>
          {["draft", "approved"].includes(purchase.status) && (
            <>
              <TextField
                label={t("reference")}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
              <Stack direction="row">
                <Button
                  disabled={
                    action.isPending ||
                    (purchase.status === "approved" && !reference.trim())
                  }
                  onClick={() =>
                    action.mutate(
                      purchase.status === "draft" ? "approve" : "mark_ordered",
                    )
                  }
                >
                  {t(purchase.status === "draft" ? "approve" : "mark_ordered")}
                </Button>
                <Button
                  disabled={action.isPending || !reference.trim()}
                  onClick={() => action.mutate("cancel")}
                >
                  {t("cancelPurchase")}
                </Button>
              </Stack>
            </>
          )}
          {purchase.status === "ordered" && (
            <>
              <TextField
                label={t("discrepancy")}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              {purchase.lines.map((line) => (
                <Stack
                  direction="row"
                  spacing={2}
                  key={line.id}
                  alignItems="center"
                >
                  <Typography sx={{ flexGrow: 1 }}>
                    {line.name} · {line.received_units}/{line.ordered_units}
                  </Typography>
                  <TextField
                    type="number"
                    label={t("receivedUnits")}
                    value={quantities[line.id] ?? ""}
                    onChange={(e) =>
                      setQuantities({
                        ...quantities,
                        [line.id]: e.target.value,
                      })
                    }
                    slotProps={{ htmlInput: { min: 1 } }}
                  />
                  <Button
                    disabled={
                      receipt.isPending || Number(quantities[line.id] ?? 0) <= 0
                    }
                    onClick={() => receipt.mutate(line.id)}
                  >
                    {t("receive")}
                  </Button>
                </Stack>
              ))}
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

export function Inventory({ property, gm }: { property: string; gm: boolean }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [skuEditor, setSkuEditor] = useState<SKU | boolean>(false);
  const [counting, setCounting] = useState(false);
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const [page, setPage] = useState(1);
  const [purchasePage, setPurchasePage] = useState(1);
  const [showCatalog, setShowCatalog] = useState(false);
  const skus = useQuery({
    queryKey: ["skus", property],
    queryFn: () => listAll<SKU>(`properties/${property}/inventory/skus/`),
  });
  const counts = useQuery({
    queryKey: ["counts", property, page],
    queryFn: () =>
      get<Page<Count>>(`properties/${property}/inventory/counts/?page=${page}`),
  });
  const purchases = useQuery({
    queryKey: ["purchases", property, purchasePage],
    queryFn: () =>
      get<Page<Purchase>>(
        `properties/${property}/inventory/purchases/?page=${purchasePage}`,
      ),
    enabled: gm,
  });
  const generate = useMutation({
    mutationFn: (id: number) =>
      write<Purchase>(`properties/${property}/inventory/purchases/`, {
        count_id: id,
      }),
    onSuccess: (value) => {
      setPurchase(value);
      void client.invalidateQueries({ queryKey: ["purchases", property] });
    },
  });
  return (
    <Stack spacing={3} sx={{ mt: 3 }}>
      {(skus.isError || counts.isError || purchases.isError) && (
        <Alert severity="error">{t("unavailable")}</Alert>
      )}
      {generate.isError && (
        <Alert severity="error">{generate.error.message}</Alert>
      )}
      <Stack direction="row" spacing={2}>
        <Button
          variant="contained"
          disabled={!skus.data?.some((sku) => sku.active)}
          onClick={() => setCounting(true)}
        >
          {t("sundayCount")}
        </Button>
        <Button onClick={() => setShowCatalog(!showCatalog)}>
          {t("catalog")}
        </Button>
        {gm && (
          <Button onClick={() => setSkuEditor(true)}>{t("newSKU")}</Button>
        )}
      </Stack>
      {showCatalog &&
        skus.data?.map((sku) => (
          <Card key={sku.id}>
            <CardContent>
              <Stack direction="row" spacing={2} alignItems="center">
                <Typography sx={{ flexGrow: 1 }}>
                  {sku.code} · {sku.name} · {t("target")}: {sku.target} ·{" "}
                  {t("packSize")}: {sku.pack_size} ·{" "}
                  {t(sku.active ? "active" : "inactive")}
                </Typography>
                {gm && (
                  <Button onClick={() => setSkuEditor(sku)}>{t("edit")}</Button>
                )}
              </Stack>
            </CardContent>
          </Card>
        ))}
      {counts.data?.count === 0 && (
        <Alert severity="warning">{t("noCounts")}</Alert>
      )}
      {counts.data?.results.map((count) => (
        <Card key={count.id}>
          <CardContent>
            <Typography variant="h6">
              {count.business_date} · {t("version")} {count.revision}
            </Typography>
            <StockTable lines={count.snapshot as StockLine[]} />
            {gm && (
              <Button
                disabled={generate.isPending}
                onClick={() => generate.mutate(count.id)}
              >
                {t("generatePurchase")}
              </Button>
            )}
          </CardContent>
        </Card>
      ))}
      <Stack direction="row">
        <Button
          disabled={!counts.data?.previous}
          onClick={() => setPage(page - 1)}
        >
          {t("previous")}
        </Button>
        <Button disabled={!counts.data?.next} onClick={() => setPage(page + 1)}>
          {t("next")}
        </Button>
      </Stack>
      {gm && (
        <>
          <Typography variant="h5">{t("purchaseDrafts")}</Typography>
          {purchases.data?.results.map((row) => (
            <Card key={row.id}>
              <CardContent>
                <Stack direction="row" justifyContent="space-between">
                  <Typography>
                    {row.business_date} · {t(row.status)} ·{" "}
                    {row.order_reference}
                  </Typography>
                  <Button onClick={() => setPurchase(row)}>{t("open")}</Button>
                </Stack>
              </CardContent>
            </Card>
          ))}
          <Stack direction="row">
            <Button
              disabled={!purchases.data?.previous}
              onClick={() => setPurchasePage(purchasePage - 1)}
            >
              {t("previous")}
            </Button>
            <Button
              disabled={!purchases.data?.next}
              onClick={() => setPurchasePage(purchasePage + 1)}
            >
              {t("next")}
            </Button>
          </Stack>
        </>
      )}
      {skuEditor && (
        <SKUForm
          property={property}
          initial={typeof skuEditor === "object" ? skuEditor : undefined}
          onClose={() => setSkuEditor(false)}
        />
      )}
      {counting && (
        <CountForm
          property={property}
          skus={skus.data ?? []}
          gm={gm}
          onClose={() => setCounting(false)}
        />
      )}
      {purchase && (
        <PurchaseDetail
          property={property}
          initial={purchase}
          onClose={() => setPurchase(null)}
        />
      )}
    </Stack>
  );
}
