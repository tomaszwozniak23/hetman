"""Eksport analizy porownawczej obligacji do polskiego CSV oraz Excela (.xlsx)."""

from __future__ import annotations

import csv
from pathlib import Path
from typing import Any, Mapping, Sequence


def _format_pl_value(value: Any) -> str:
    """Formatuje liczby zmiennoprzecinkowe z polskim przecinkiem dziesietnym do CSV."""
    if isinstance(value, float):
        return f"{value:.4f}".replace(".", ",")
    if value is None:
        return ""
    return str(value)


def export_comparison_csv(
    rows: Sequence[Mapping[str, Any]],
    filepath: str | Path,
) -> Path:
    """Zapisuje tabele porownawcza w formacie gotowym na polski Excel (UTF-8 BOM, ';')."""
    if not rows:
        raise ValueError("Brak danych do eksportu CSV.")

    out_path = Path(filepath)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    headers = list(rows[0].keys())

    with out_path.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.writer(fh, delimiter=";")
        writer.writerow(headers)
        for row in rows:
            writer.writerow([_format_pl_value(row.get(col)) for col in headers])

    return out_path


def export_comparison_excel(
    summary_rows: Sequence[Mapping[str, Any]],
    schedule_rows: Sequence[Mapping[str, Any]],
    assumptions: Mapping[str, Any],
    filepath: str | Path,
) -> Path:
    """Generuje profesjonalny, 3-zakladkowy skoroszyt Excel (.xlsx) w stylu HETMAN."""
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Alignment, Font, PatternFill
        from openpyxl.utils import get_column_letter
    except ImportError as exc:
        raise ImportError(
            "Do eksportu Excela potrzebna jest biblioteka openpyxl. Zainstaluj: pip install openpyxl"
        ) from exc

    if not summary_rows:
        raise ValueError("Brak danych podsumowania do eksportu Excel.")

    out_path = Path(filepath)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    wb = Workbook()
    header_fill = PatternFill(start_color="0A0C10", end_color="0A0C10", fill_type="solid")
    header_font = Font(name="Calibri", size=11, bold=True, color="D4A24C")
    body_font = Font(name="Calibri", size=10, color="111114")

    def _populate_sheet(ws: Any, data: Sequence[Mapping[str, Any]]) -> None:
        if not data:
            ws.append(["Brak danych w tej sekcji"])
            return
        headers = list(data[0].keys())
        ws.append(headers)
        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=1, column=col_idx)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(horizontal="center", vertical="center")

        for row in data:
            ws.append([row.get(col) for col in headers])

        for row_cells in ws.iter_rows(min_row=2, max_row=ws.max_row):
            for cell in row_cells:
                cell.font = body_font
                if isinstance(cell.value, float):
                    cell.number_format = "#,##0.00"

        for col_idx, header in enumerate(headers, start=1):
            max_len = max(
                len(str(header)),
                *(len(str(ws.cell(row=r, column=col_idx).value or "")) for r in range(2, ws.max_row + 1)),
            )
            ws.column_dimensions[get_column_letter(col_idx)].width = min(max_len + 5, 42)
        ws.freeze_panes = "A2"

    # Zakladka 1: Podsumowanie
    ws_summary = wb.active
    ws_summary.title = "Podsumowanie_Porownania"
    _populate_sheet(ws_summary, summary_rows)

    # Zakladka 2: Harmonogram przeplywow
    ws_schedule = wb.create_sheet("Harmonogram_Przeplywow")
    _populate_sheet(ws_schedule, schedule_rows)

    # Zakladka 3: Zalozenia i wzory
    ws_assumptions = wb.create_sheet("Zalozenia_i_Wzory")
    assumption_rows = [{"Parametr": k, "Wartosc": v} for k, v in assumptions.items()]
    _populate_sheet(ws_assumptions, assumption_rows)

    wb.save(out_path)
    return out_path