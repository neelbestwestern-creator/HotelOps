from functools import partial
from io import BytesIO
from xml.sax.saxutils import escape
from django.http import HttpResponse
from openpyxl import Workbook
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.pagesizes import landscape, A4
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer


def spreadsheet_value(value):
    if isinstance(value, str) and value.startswith(("=", "+", "-", "@", "\t", "\r")):
        return "'" + value
    return value


def table_export(title, headers, rows, kind, filename):
    buffer = BytesIO()
    if kind == "xlsx":
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = "Report"
        sheet.append([title])
        sheet.append(headers)
        for row in rows:
            sheet.append([spreadsheet_value(value) for value in row])
        sheet.freeze_panes = "A3"
        sheet.auto_filter.ref = sheet.dimensions
        workbook.save(buffer)
        mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    else:
        styles = getSampleStyleSheet()
        content = [[Paragraph(escape(str(value)), styles["BodyText"]) for value in row] for row in [headers, *rows]]
        table = Table(content, repeatRows=1, colWidths=[730 / max(len(headers), 1)] * len(headers))
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e7e4d8")),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("GRID", (0, 0), (-1, -1), 0.3, colors.lightgrey),
                ]
            )
        )
        doc = SimpleDocTemplate(buffer, pagesize=landscape(A4), title=title)
        doc.build(
            [Paragraph(escape(title), styles["Title"]), Spacer(1, 12), table], canvasmaker=partial(Canvas, invariant=1)
        )
        mime = "application/pdf"
    response = HttpResponse(buffer.getvalue(), content_type=mime)
    response["Content-Disposition"] = f'attachment; filename="{filename}.{kind}"'
    response["Cache-Control"] = "no-store"
    return response
