import { Box } from "@mui/material";
import { DataGrid } from "@mui/x-data-grid";
import { esES } from "@mui/x-data-grid/locales";
import { useTranslation } from "react-i18next";

export default function SourceGrid({
  records,
}: {
  records: Record<string, unknown>[];
}) {
  const { i18n } = useTranslation();
  const fields = [...new Set(records.flatMap((row) => Object.keys(row)))];
  const display = (value: unknown) =>
    value == null
      ? "—"
      : typeof value === "object"
        ? Object.entries(value as Record<string, unknown>)
            .map(([key, detail]) => `${key}: ${String(detail)}`)
            .join("; ")
        : String(value);
  return (
    <Box
      sx={{
        height: Math.min(360, records.length * 44 + 110),
        width: "100%",
        minWidth: 0,
      }}
    >
      <DataGrid
        aria-label={
          i18n.language === "es" ? "Datos de la importación" : "Import data"
        }
        rows={records.map((row, index) => ({
          ...Object.fromEntries(
            fields.map((field) => [field, display(row[field])]),
          ),
          __row: index,
        }))}
        getRowId={(row) => row.__row}
        columns={fields.map((field) => ({
          field,
          headerName: field.replaceAll("_", " "),
          minWidth: 170,
          flex: 1,
          sortable: false,
        }))}
        initialState={{
          pagination: { paginationModel: { pageSize: 50, page: 0 } },
        }}
        pageSizeOptions={[25, 50, 100]}
        disableRowSelectionOnClick
        disableColumnMenu
        rowHeight={44}
        columnHeaderHeight={44}
        localeText={
          i18n.language === "es"
            ? esES.components.MuiDataGrid.defaultProps.localeText
            : undefined
        }
      />
    </Box>
  );
}
