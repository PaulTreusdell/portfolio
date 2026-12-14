from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Scalar = str | int | float | bool | None
ColumnId = Annotated[str, StringConstraints(pattern=r"^(c\d+|t\d+c\d+)$", max_length=30)]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=250)]
Strategy = Literal["mean", "median", "mode", "zero", "custom", "forward", "backward", "drop"]
DataType = Literal["integer", "float", "string", "boolean", "datetime"]
Operation = Literal[
    "impute", "rename", "drop_columns", "add_column", "duplicate_column", "reorder", "convert",
    "deduplicate", "drop_missing", "drop_empty", "filter", "sort", "trim", "lowercase", "uppercase",
    "replace", "empty_to_null", "one_hot", "ordinal", "normalize", "standardize",
]

OPERATION_LABELS: dict[Operation, str] = {
    "impute": "Handle missing values",
    "rename": "Rename column",
    "drop_columns": "Drop columns",
    "add_column": "Add constant column",
    "duplicate_column": "Duplicate column",
    "reorder": "Reorder columns",
    "convert": "Convert data type",
    "deduplicate": "Remove duplicate rows",
    "drop_missing": "Remove rows with missing values",
    "drop_empty": "Remove completely empty rows",
    "filter": "Filter rows",
    "sort": "Sort rows",
    "trim": "Trim whitespace",
    "lowercase": "Convert to lowercase",
    "uppercase": "Convert to uppercase",
    "replace": "Replace text values",
    "empty_to_null": "Replace empty strings with null",
    "one_hot": "One-hot encoding",
    "ordinal": "Ordinal encoding",
    "normalize": "Min-max normalization",
    "standardize": "Standardization",
}
IMPUTE_LABELS: dict[Strategy, str] = {
    "mean": "Mean imputation",
    "median": "Median imputation",
    "mode": "Mode imputation",
    "zero": "Fill with zero",
    "custom": "Fill with a custom value",
    "forward": "Forward fill",
    "backward": "Backward fill",
    "drop": "Drop rows with missing values",
}


class Transformation(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    operation: Operation
    columns: list[ColumnId] = Field(default_factory=list, max_length=16_384)
    name: Label | None = None
    value: Annotated[str, StringConstraints(max_length=32000)] | None = None
    replacement: Annotated[str, StringConstraints(max_length=32000)] | None = None
    strategy: Strategy | None = None
    dtype: DataType | None = None
    operator: Literal["eq", "ne", "gt", "gte", "lt", "lte", "contains", "is_null", "not_null"] | None = None
    descending: bool | None = None
    categories: list[Annotated[str, StringConstraints(max_length=2048)]] | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def check_parameters(self):
        operation = self.operation
        if len(set(self.columns)) != len(self.columns):
            raise ValueError("Select each column only once.")
        if operation in {"rename", "duplicate_column", "filter"}:
            if len(self.columns) != 1:
                raise ValueError("Select exactly one column for this operation.")
        elif operation not in {"add_column", "deduplicate", "drop_missing", "drop_empty"} and not self.columns:
            raise ValueError("Select at least one column for this operation.")
        if operation in {"add_column", "drop_empty"} and self.columns:
            raise ValueError("This operation does not take a column selection.")

        required = {
            "rename": {"name"},
            "duplicate_column": {"name"},
            "add_column": {"name", "value"},
            "impute": {"strategy"},
            "convert": {"dtype"},
            "filter": {"operator"},
            "replace": {"value", "replacement"},
            "ordinal": {"categories"},
        }.get(operation, set())
        if operation == "impute" and self.strategy == "custom":
            required.add("value")
        if operation == "filter" and self.operator not in {"is_null", "not_null"}:
            required.add("value")

        allowed = required.copy()
        if operation == "sort":
            allowed.add("descending")
        fields = set(self.model_dump(exclude_none=True)) - {"operation", "columns"}
        missing = required - fields
        if missing:
            raise ValueError(f"Required parameters are missing: {', '.join(sorted(missing))}.")
        unexpected = fields - allowed
        if unexpected:
            raise ValueError(f"Unexpected parameters: {', '.join(sorted(unexpected))}.")
        if self.categories is not None and (not self.categories or len(self.categories) != len(set(self.categories))):
            raise ValueError("Provide a nonempty category order with no repeated values.")
        return self

    @property
    def label(self) -> str:
        return IMPUTE_LABELS[self.strategy] if self.strategy else OPERATION_LABELS[self.operation]


class DatasetRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sheet: str | None = Field(default=None, max_length=31)
    operations: list[Transformation] = Field(default_factory=list, max_length=100)
    candidate: Transformation | None = None
    view: Literal["original", "current", "compare"] = "current"
    page: int = Field(default=0, ge=0)
    page_size: int = Field(default=25, ge=1, le=100)
    sort_by: ColumnId | None = None
    sort_desc: bool = False
    format: Literal["csv", "xlsx"] = "csv"


class ColumnStats(BaseModel):
    id: str
    name: str
    dtype: str
    missing: int
    missing_percent: float
    unique: int
    mean: Scalar = None
    median: Scalar = None
    minimum: Scalar = None
    maximum: Scalar = None
    std: Scalar = None
    change: Literal["added", "renamed", "removed"] | None = None
    previous_name: str | None = None


class DatasetStats(BaseModel):
    rows: int
    columns: int
    missing: int
    missing_percent: float
    duplicates: int


class CellChange(BaseModel):
    row_id: int
    column_id: str
    previous: Scalar
    current: Scalar
    kind: Literal["added", "modified", "removed"]


class PreviewRow(BaseModel):
    id: int
    values: dict[str, Scalar]
    removed: bool = False


class TransformationSummary(BaseModel):
    name: str
    description: str
    columns: list[str]
    affected_rows: int
    affected_columns: int
    affected_cells: int
    before_rows: int
    after_rows: int
    before_columns: int
    after_columns: int
    before_missing: int
    after_missing: int
    removed_rows: int
    removed_columns: list[str]
    parameters: Transformation


class DatasetResponse(BaseModel):
    filename: str
    sheets: list[str]
    sheet: str | None
    stats: DatasetStats
    columns: list[ColumnStats]
    rows: list[PreviewRow]
    page: int
    page_size: int
    total_rows: int
    history: list[TransformationSummary]
    preview: TransformationSummary | None = None
    changes: list[CellChange]
    sample: list[CellChange]
