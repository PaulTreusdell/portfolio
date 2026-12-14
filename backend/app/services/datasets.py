import csv
import math
import re
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from io import BytesIO, StringIO
from pathlib import PurePath
from typing import TYPE_CHECKING
from zipfile import ZipFile

import numpy as np
import pandas as pd
from openpyxl import load_workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE

from app.config import get_settings
from app.schemas.data import Scalar

if TYPE_CHECKING:
    from openpyxl.worksheet._read_only import ReadOnlyWorksheet


class DataError(ValueError):
    pass


@dataclass
class Dataset:
    frame: pd.DataFrame
    names: dict[str, str]


@dataclass
class ImportedDataset:
    data: Dataset
    filename: str
    sheets: list[str]
    sheet: str | None


def check_dimensions(rows: int, columns: int) -> None:
    settings = get_settings()
    if columns > settings.max_columns or max(1, rows) * columns > settings.max_dataset_cells:
        raise DataError(
            f"The dataset exceeds the local limit of {settings.max_columns:,} columns "
            f"or {settings.max_dataset_cells:,} cells."
        )


def column_names(values: tuple) -> dict[str, str]:
    names: dict[str, str] = {}
    used: set[str] = set()
    header_text = [str(value) if value is not None else "" for value in values]
    original_names = {name for name in header_text if name.strip()}
    for index, value in enumerate(header_text):
        has_name = bool(value.strip())
        base = value if has_name else f"Column {index + 1}"
        name = base
        suffix = 2
        # A generated name must leave explicitly named columns available for their original owners.
        while name in used or (name in original_names and (name != base or not has_name)):
            name = f"{base} ({suffix})"
            suffix += 1
        names[f"c{index}"] = name
        used.add(name)
    return names


NUMBER = re.compile(r"[+-]?(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][+-]?[0-9]+)?|[+-]?\.[0-9]+")


def infer_csv(series: pd.Series) -> pd.Series:
    values = series.dropna()
    if values.empty:
        return series.astype("string")
    if values.str.fullmatch(NUMBER).all():
        try:
            numbers = pd.to_numeric(series, errors="raise", dtype_backend="numpy_nullable")
            if np.isfinite(numbers.dropna()).all():
                return numbers
        except (ValueError, OverflowError):
            pass
    if values.str.casefold().isin(["true", "false"]).all():
        return series.str.casefold().map({"true": True, "false": False}).astype("boolean")
    return series.astype("string")


def parse_csv(raw: bytes) -> Dataset:
    try:
        content = raw.decode("utf-8-sig")
    except UnicodeError as error:
        raise DataError("CSV files must use UTF-8 encoding.") from error
    if "\x00" in content:
        raise DataError("The CSV contains invalid binary data.")
    reader = csv.reader(StringIO(content, newline=""), strict=True)
    rows = []
    try:
        header = next((row for row in reader if row), None)
        if not header:
            raise DataError("The CSV is empty or has no header.")
        width = len(header)
        check_dimensions(0, width)
        for row in reader:
            if row and len(row) != width:
                raise DataError(
                    f"Malformed CSV near line {reader.line_num}. Expected {width} fields, found {len(row)}."
                )
            check_dimensions(len(rows) + 1, width)
            if row:
                rows.append([value if value != "" else None for value in row])
            else:
                rows.append([None] * width)
    except csv.Error as error:
        raise DataError(f"Malformed CSV near line {reader.line_num}. Check the quoting and field lengths.") from error
    if not rows or not any(any(value is not None for value in row) for row in rows):
        raise DataError("The CSV has no data rows.")
    names = column_names(tuple(header))
    return Dataset(pd.DataFrame(rows, columns=list(names)).apply(infer_csv), names)


def read_worksheet(worksheet: 'ReadOnlyWorksheet') -> Dataset | None:
    # Some exporters report incorrect worksheet bounds.
    worksheet.reset_dimensions()
    records: list[tuple] = []
    width = 0
    for row in worksheet.iter_rows(values_only=True):
        trimmed = len(row)
        while trimmed and row[trimmed - 1] is None:
            trimmed -= 1
        if trimmed or records:
            width = max(width, trimmed)
            check_dimensions(len(records) + 1, width)
            records.append(row[:trimmed])
    while records and not records[-1]:
        records.pop()
    if len(records) < 2:
        return None
    header = records[0]
    names = column_names(header + (None,) * (width - len(header)))
    rows = [row + (None,) * (width - len(row)) for row in records[1:]]
    return Dataset(pd.DataFrame(rows, columns=list(names)).convert_dtypes(), names)


def parse_excel(raw: bytes, sheet: str | None) -> tuple[Dataset, list[str], str]:
    try:
        with ZipFile(BytesIO(raw)) as archive:
            if sum(item.file_size for item in archive.infolist()) > get_settings().upload_limit * 8:
                raise DataError("The expanded workbook is too large to process.")
        workbook = load_workbook(BytesIO(raw), read_only=True, data_only=True, keep_links=False)
        try:
            sheets = [worksheet.title for worksheet in workbook.worksheets]
            if sheet is not None and sheet not in sheets:
                raise DataError("Choose a worksheet from this workbook.")
            sheets_to_read = [sheet] if sheet is not None else sheets
            for title in sheets_to_read:
                dataset = read_worksheet(workbook[title])
                if dataset is not None:
                    return dataset, sheets, title
        finally:
            workbook.close()
    except DataError:
        raise
    except Exception as error:
        raise DataError(
            "The Excel workbook could not be opened. Check that it is a valid, unencrypted XLSX file."
        ) from error
    if sheet is not None:
        raise DataError(f'Worksheet “{sheet}” has no data rows. Choose another worksheet if available.')
    raise DataError("The workbook has no worksheets with data rows.")


def import_dataset(raw: bytes, filename: str, sheet: str | None) -> ImportedDataset:
    filename = PurePath(filename.replace("\\", "/")).name
    suffix = PurePath(filename).suffix.lower()
    if suffix not in {".csv", ".xlsx"}:
        raise DataError("Choose a CSV or XLSX file.")
    if not raw:
        raise DataError("The uploaded file is empty.")
    if suffix == ".csv":
        if sheet is not None:
            raise DataError("Worksheet selection applies to XLSX files only.")
        return ImportedDataset(parse_csv(raw), filename, [], None)
    data, sheets, selected = parse_excel(raw, sheet)
    return ImportedDataset(data, filename, sheets, selected)


def json_value(value: object) -> Scalar:
    if pd.isna(value):
        return None
    if isinstance(value, np.generic):
        value = value.item()
    if isinstance(value, (date, datetime, time, timedelta)):
        return value.isoformat() if hasattr(value, "isoformat") else str(value)
    if isinstance(value, float) and not math.isfinite(value):
        return None
    # JavaScript clients cannot represent larger integers exactly in JSON numbers.
    if isinstance(value, int) and abs(value) > 2**53 - 1:
        return str(value)
    return value if isinstance(value, (str, int, float, bool)) else str(value)


FORMULA_PREFIX = re.compile(r"^[\s\x00-\x1f\x7f\ufeff\u200b]*[=+\-@＝＋－＠]")


def spreadsheet_text(value: str) -> str:
    if FORMULA_PREFIX.match(value) or value.startswith(("\t", "\r", "\n")):
        return "'" + value
    return value


def export_dataset(dataset: Dataset, file_format: str) -> bytes:
    excel = file_format == "xlsx"
    if excel and len(dataset.frame) >= 1_048_576:
        raise DataError("This dataset exceeds Excel's row limit. Export it as CSV instead.")

    def safe_value(value: object) -> object:
        if isinstance(value, str):
            value = spreadsheet_text(value)
            if excel and (len(value) > 32767 or ILLEGAL_CHARACTERS_RE.search(value)):
                raise DataError("A text value exceeds Excel's cell limits. Export as CSV or shorten the value.")
        if excel and isinstance(value, (int, np.integer)) and abs(int(value)) >= 10**15:
            return str(value)
        return value

    frame = dataset.frame.copy(deep=False)
    for column in frame:
        values = frame[column]
        if isinstance(values.dtype, pd.DatetimeTZDtype) and excel:
            frame[column] = values.dt.tz_convert("UTC").dt.tz_localize(None)
        elif pd.api.types.is_integer_dtype(values.dtype) and excel:
            if ((values >= 10**15) | (values <= -(10**15))).any():
                frame[column] = pd.Series([safe_value(value) for value in values], index=values.index, dtype=object)
        elif not (
            pd.api.types.is_numeric_dtype(values.dtype) or pd.api.types.is_datetime64_any_dtype(values.dtype)
        ):
            frame[column] = values.map(safe_value)
    frame.columns = [safe_value(dataset.names[column]) for column in frame]
    if excel:
        output = BytesIO()
        frame.to_excel(output, index=False, engine="openpyxl")
        return output.getvalue()
    return frame.to_csv(index=False).encode("utf-8-sig")
