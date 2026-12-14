import asyncio
import csv
import json
from io import BytesIO, StringIO

import httpx
import pytest
from openpyxl import Workbook, load_workbook

from app.main import app

SAMPLE = b"name,age,group\nAda,20,A\nBo,,B\nDee,31,A\nAda,20,A\n"


def request(method, path, **kwargs):
    async def send_request():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
            return await client.request(method, path, **kwargs)
    return asyncio.run(send_request())


def send(endpoint="inspect", data=SAMPLE, name="example.csv", **options):
    return request("POST", f"/api/data/{endpoint}", files={"file": (name, data)}, data={"options": json.dumps(options)})


def workbook_bytes():
    workbook = Workbook()
    workbook.active.title = "People"
    workbook.active.append(["City", "Score"])
    workbook.active.append(["New York", 3])
    alternate = workbook.create_sheet("Sales")
    alternate.append(["Product", "Revenue"])
    alternate.append(["Paper", 12.5])
    output = BytesIO()
    workbook.save(output)
    return output.getvalue()


def test_csv_inspection_reports_types_statistics_and_pages():
    result = send(page=1, page_size=2).json()
    assert result["filename"] == "example.csv"
    assert result["stats"] == {"rows": 4, "columns": 3, "missing": 1, "missing_percent": 8.33, "duplicates": 1}
    assert [row["id"] for row in result["rows"]] == [2, 3]
    age = result["columns"][1]
    assert (age["dtype"], age["missing"], age["missing_percent"], age["unique"]) == ("integer", 1, 25, 2)
    assert age["median"] == 20


def test_csv_preserves_data_under_an_unnamed_header_and_large_integer():
    response = send(data=b",\n001,9007199254740993\n")
    assert response.status_code == 200, response.text
    result = response.json()
    assert [column["name"] for column in result["columns"]] == ["Column 1", "Column 2"]
    assert result["rows"][0]["values"] == {"c0": "001", "c1": "9007199254740993"}


def test_excel_inspection_uses_selected_sheet():
    response = send(data=workbook_bytes(), name="data.xlsx", sheet="Sales")
    assert response.status_code == 200
    result = response.json()
    assert result["sheets"] == ["People", "Sales"]
    assert result["sheet"] == "Sales"
    assert [column["name"] for column in result["columns"]] == ["Product", "Revenue"]
    assert result["rows"][0]["values"] == {"c0": "Paper", "c1": 12.5}


def test_excel_import_selects_the_first_worksheet_with_data():
    workbook = load_workbook(BytesIO(workbook_bytes()))
    workbook.create_sheet("Instructions", index=0).append(["An empty worksheet"])
    output = BytesIO()
    workbook.save(output)
    response = send(data=output.getvalue(), name="data.xlsx")
    assert response.status_code == 200
    assert response.json()["sheet"] == "People"
    assert response.json()["sheets"] == ["Instructions", "People", "Sales"]
    assert send(data=output.getvalue(), name="data.xlsx", sheet="Instructions").status_code == 400


def test_mean_imputation_changes_only_the_missing_cell_and_retains_sort_identity():
    response = send("transform", operations=[{"operation": "impute", "strategy": "mean", "columns": ["c1"]}], sort_by="c1", sort_desc=True, page_size=2)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["stats"]["missing"] == 0
    assert result["columns"][1]["dtype"] == "float"
    assert [row["id"] for row in result["rows"]] == [2, 1]
    assert result["changes"] == [{"row_id": 1, "column_id": "c1", "previous": None, "current": pytest.approx(71 / 3), "kind": "modified"}]
    assert result["history"][0]["affected_cells"] == 1


def test_sequential_operations_and_comparison_preserve_original_ids():
    operations = [
        {"operation": "rename", "columns": ["c1"], "name": "Years"},
        {"operation": "deduplicate"},
        {"operation": "drop_columns", "columns": ["c2"]},
        {"operation": "convert", "columns": ["c1"], "dtype": "string"},
        {"operation": "add_column", "name": "Reviewed", "value": "yes"},
        {"operation": "sort", "columns": ["c0"], "descending": True},
    ]
    response = send("transform", operations=operations, view="compare")
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["stats"]["rows"] == 3
    assert [(column["id"], column["change"]) for column in result["columns"]] == [("c0", None), ("c1", "renamed"), ("t4c0", "added"), ("c2", "removed")]
    assert [row["id"] for row in result["rows"]] == [2, 1, 0, 3]
    assert result["rows"][-1]["removed"] is True
    assert result["history"][1]["removed_rows"] == 1
    assert result["history"][2]["removed_columns"] == ["group"]
    assert {"row_id": 2, "column_id": "c1", "previous": 31, "current": "31", "kind": "modified"} in result["changes"]
    original = send("transform", operations=operations, view="original").json()
    assert original["rows"] == send().json()["rows"]
    assert len(original["history"]) == 6


def test_removal_preview_shows_original_cells_without_applying_the_operation():
    candidate = {"operation": "drop_missing", "columns": ["c1"]}
    result = send("transform", candidate=candidate).json()
    assert result["history"] == []
    assert result["preview"]["removed_rows"] == 1
    assert result["preview"]["before_missing"] == 1
    assert result["preview"]["after_missing"] == 0
    assert result["preview"]["affected_cells"] == 3
    assert result["rows"][1]["values"]["c0"] == "Bo"
    assert result["rows"][1]["removed"] is True
    assert {"row_id": 1, "column_id": "c0", "previous": "Bo", "current": None, "kind": "removed"} in result["sample"]
    assert send("transform").json()["stats"]["rows"] == 4


def test_feature_operations_apply_to_explicit_columns_in_order():
    data = b"class,label,score\nLow, A ,10\nHigh, A ,20\nLow, B ,30\n"
    operations = [
        {"operation": "trim", "columns": ["c1"]},
        {"operation": "replace", "columns": ["c1"], "value": "A", "replacement": "C"},
        {"operation": "ordinal", "columns": ["c0"], "categories": ["Low", "High"]},
        {"operation": "normalize", "columns": ["c2"]},
        {"operation": "one_hot", "columns": ["c1"]},
        {"operation": "reorder", "columns": ["c2", "t4c0", "t4c1", "c0"]},
    ]
    response = send("transform", data=data, operations=operations)
    assert response.status_code == 200, response.text
    values = response.json()["rows"][1]["values"]
    assert values == {"c2": 0.5, "t4c0": 1, "t4c1": 0, "c0": 1}
    assert [column["name"] for column in response.json()["columns"]] == ["score", "label_C", "label_B", "class"]


@pytest.mark.parametrize("operation,status", [
    ({"operation": "rename", "columns": ["c0"]}, 422),
    ({"operation": "drop_columns", "columns": ["c0", "c1", "c2"]}, 400),
    ({"operation": "convert", "columns": ["c0"], "dtype": "integer"}, 400),
    ({"operation": "impute", "columns": ["c0"], "strategy": "median"}, 400),
    ({"operation": "deduplicate", "unexpected": 12}, 422),
    ({"operation": "sort", "columns": ["c99"]}, 400),
])
def test_invalid_transformation_requests(operation, status):
    response = send("transform", operations=[operation])
    assert response.status_code == status, response.text
    assert response.json()["detail"]


@pytest.mark.parametrize("data,name,detail", [
    (b"", "empty.csv", "empty"), (b"header\n", "empty.csv", "no data"),
    (b"a,b\n1\n", "bad.csv", "Malformed"), (b"a,b\n1,\"unterminated", "bad.csv", "Malformed"),
    (b"invalid zip", "bad.xlsx", "could not be opened"), (b"a\nb\n", "input.txt", "CSV or XLSX"),
])
def test_invalid_uploads(data, name, detail):
    response = send(data=data, name=name)
    assert response.status_code == 400
    assert detail in response.json()["detail"]


def test_upload_size_limit_applies_to_multipart():
    limit = request("GET", "/api/health").json()["max_upload_bytes"]
    assert send(data=b"x" * (limit + 1)).status_code == 413
    assert send(data=b"x" * (limit + 600_000)).status_code == 413


@pytest.mark.parametrize("file_format", ["csv", "xlsx"])
def test_export_uses_full_current_data_and_protects_spreadsheet_cells(file_format):
    response = send("export", data=b"=Header,Value\n=1+1,2\n@unsafe,-4\nNormal,3\n", format=file_format, page=1, page_size=1, view="original", sort_by="c1", sort_desc=True,
                    operations=[{"operation": "rename", "columns": ["c1"], "name": "Amount"}])
    assert response.status_code == 200, response.text
    if file_format == "xlsx":
        workbook = load_workbook(BytesIO(response.content), read_only=True)
        rows = [[str(cell.value) for cell in row] for row in workbook.active.iter_rows()]
        assert workbook.active["A2"].data_type == "s"
        workbook.close()
    else:
        rows = list(csv.reader(StringIO(response.content.decode("utf-8-sig"))))
    assert rows == [["'=Header", "Amount"], ["'=1+1", "2"], ["'@unsafe", "-4"], ["Normal", "3"]]


def test_datetime_conversion_exports_to_excel():
    response = send("export", data=b"item,created\nA,2025-01-02\nB,2025-03-04T09:10:00+02:00\n", format="xlsx",
                    operations=[{"operation": "convert", "columns": ["c1"], "dtype": "datetime"}])
    assert response.status_code == 200, response.text
    workbook = load_workbook(BytesIO(response.content), read_only=True)
    assert workbook.active["B3"].value.isoformat() == "2025-03-04T07:10:00"
    workbook.close()
