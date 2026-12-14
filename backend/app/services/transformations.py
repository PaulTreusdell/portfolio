from numbers import Integral, Real

import numpy as np
import pandas as pd
from pandas.api import types

from app.schemas.data import DataType, Transformation
from app.services.datasets import DataError, Dataset, check_dimensions, json_value


def column_type(values: pd.Series) -> str:
    dtype = values.dtype
    if types.is_bool_dtype(dtype):
        return "boolean"
    if types.is_integer_dtype(dtype):
        return "integer"
    if types.is_float_dtype(dtype):
        return "float"
    if types.is_datetime64_any_dtype(dtype):
        return "datetime"
    if isinstance(dtype, pd.StringDtype):
        return "string"
    if values.dropna().map(lambda value: isinstance(value, str)).all():
        return "string"
    return "mixed"


def convert(values: pd.Series, target: DataType) -> pd.Series:
    if target == "string":
        return values.astype("string")
    if target == "datetime":
        if column_type(values) in {"integer", "float", "boolean"}:
            raise ValueError("Expected formatted dates.")
        return pd.to_datetime(values, format="mixed", errors="raise", utc=True)
    if target == "boolean":
        normalized = values.astype("string").str.strip().str.lower()
        boolean_values = {
            "true": True,
            "false": False,
            "1": True,
            "0": False,
            "1.0": True,
            "0.0": False,
            "yes": True,
            "no": False,
        }
        if not normalized.dropna().isin(boolean_values).all():
            raise ValueError("Expected true/false, yes/no, or 1/0.")
        return normalized.map(boolean_values).astype("boolean")
    if column_type(values) == "datetime":
        raise ValueError("Convert dates to strings before converting them to numbers.")
    result = pd.to_numeric(values, errors="raise", dtype_backend="numpy_nullable")
    if not np.isfinite(result.dropna()).all() or (values.notna() & result.isna()).any():
        raise ValueError("Expected finite numeric values.")
    if target == "integer" and types.is_float_dtype(result.dtype):
        present = result.dropna()
        whole_numbers = present % 1 == 0
        within_signed_range = (present >= -(2**63)) & (present < 2**63)
        if not (whole_numbers & within_signed_range).all():
            raise ValueError("Expected whole numbers within the signed 64-bit range.")
    if (
        target == "integer"
        and types.is_unsigned_integer_dtype(result.dtype)
        and (result > 2**63 - 1).any()
    ):
        return result.astype("UInt64")
    return result.astype("Int64" if target == "integer" else "Float64")


def typed_value(values: pd.Series, value: str) -> object:
    dtype = column_type(values)
    if dtype in {"integer", "float", "boolean", "datetime"}:
        result = convert(pd.Series([value], dtype="string"), dtype).iloc[0]
        if pd.isna(result):
            raise ValueError("Expected a nonempty value.")
        if dtype == "datetime" and not isinstance(values.dtype, pd.DatetimeTZDtype):
            return result.tz_localize(None)
        return result
    return value


def impute(values: pd.Series, op: Transformation) -> pd.Series:
    strategy = op.strategy
    dtype = column_type(values)
    if strategy in {"mean", "median", "zero"} and dtype not in {"integer", "float"}:
        raise ValueError("This strategy requires a numeric column.")
    if strategy == "forward":
        return values.ffill()
    if strategy == "backward":
        return values.bfill()
    if strategy in {"mean", "median"}:
        if not values.notna().any():
            raise ValueError("The column has no numeric values to use.")
        fill = values.mean() if strategy == "mean" else values.median()
    elif strategy == "mode":
        modes = values.mode()
        if modes.empty:
            raise ValueError("The column has no values to use for its mode.")
        fill = modes.iloc[0]
    elif strategy == "zero":
        fill = 0
    else:
        fill = typed_value(values, op.value or "")
    if not values.isna().any():
        return values
    if dtype == "integer" and isinstance(fill, Real) and not isinstance(fill, Integral):
        if not np.isfinite(fill):
            raise ValueError("The imputation value exceeds the supported numeric range.")
        if float(fill).is_integer():
            fill = int(fill)
        else:
            values = values.astype("Float64")
    return values.fillna(fill)


def filter_rows(values: pd.Series, op: Transformation) -> pd.Series:
    operator = op.operator
    if operator == "is_null":
        return values.isna()
    if operator == "not_null":
        return values.notna()
    if operator == "contains":
        return values.astype("string").str.contains(op.value or "", regex=False, na=False)
    value = typed_value(values, op.value or "")
    comparisons = {
        "eq": values.eq,
        "ne": values.ne,
        "gt": values.gt,
        "gte": values.ge,
        "lt": values.lt,
        "lte": values.le,
    }
    return comparisons[operator](value).fillna(False) & values.notna()


def sort_rows(frame: pd.DataFrame, columns: list[str], descending: bool) -> pd.DataFrame:
    def sort_key(values: pd.Series) -> pd.Series:
        return values.astype("string") if column_type(values) == "mixed" else values

    return frame.sort_values(
        columns, ascending=not descending, na_position="last", kind="stable", key=sort_key
    )


def transform_column(values: pd.Series, op: Transformation) -> pd.Series:
    operation = op.operation
    if operation == "impute":
        return impute(values, op)
    if operation == "convert":
        return convert(values, op.dtype)
    if operation in {"normalize", "standardize"}:
        if column_type(values) not in {"integer", "float"}:
            raise ValueError("This operation requires a numeric column.")
        numbers = values.astype("Float64")
        if not numbers.notna().any():
            return numbers
        if operation == "normalize":
            center = numbers.min()
            spread = numbers.max() - center
        else:
            center = numbers.mean()
            spread = numbers.std(ddof=0)
        if not np.isfinite(center) or not np.isfinite(spread):
            raise ValueError("The column exceeds the supported numeric range for scaling.")
        if spread:
            return (numbers - center) / spread
        # A constant column scales to zero while missing values stay missing.
        return numbers.where(numbers.isna(), 0)
    if operation == "ordinal":
        text = values.astype("string")
        order = {category: index for index, category in enumerate(op.categories or [])}
        if not text.dropna().isin(order).all():
            raise ValueError("Include each distinct non-null value in the category order.")
        return text.map(order).astype("Int64")
    if column_type(values) != "string":
        raise ValueError("This operation requires a text column.")
    text = values.astype("string")
    if operation == "replace":
        return text.replace(op.value, op.replacement)
    if operation == "empty_to_null":
        return text.mask(text.eq("").fillna(False))
    text_operations = {
        "trim": text.str.strip,
        "lowercase": text.str.lower,
        "uppercase": text.str.upper,
    }
    return text_operations[operation]()


def unique_name(base: str, used: set[str]) -> str:
    name = base
    suffix = 2
    while name in used:
        name = f"{base} ({suffix})"
        suffix += 1
    return name


def encode_one_hot(dataset: Dataset, columns: list[str], step: int) -> Dataset:
    frame = dataset.frame
    names = dataset.names
    categories = {column: frame[column].dropna().unique() for column in columns}
    projected = len(frame.columns) - len(columns) + sum(len(values) for values in categories.values())
    if not projected:
        raise DataError("One-hot encoding would leave no columns. Select a column with categories.")
    check_dimensions(len(frame), projected)
    retained = [column for column in frame if column not in columns]
    new_names = {column: names[column] for column in retained}
    used_names = set(new_names.values())
    encoded = {}
    output_order = []
    for column in frame:
        if column not in categories:
            output_order.append(column)
            continue
        for value in categories[column]:
            column_id = f"t{step}c{len(encoded)}"
            name = unique_name(f"{names[column]}_{json_value(value)}", used_names)
            used_names.add(name)
            new_names[column_id] = name
            encoded[column_id] = frame[column].eq(value).fillna(False).astype("Int64")
            output_order.append(column_id)
    # Assemble the new columns in one batch and restore their position among retained columns.
    encoded_frame = pd.DataFrame(encoded, index=frame.index)
    combined_frame = pd.concat([frame[retained], encoded_frame], axis=1)
    return Dataset(combined_frame[output_order], new_names)


def apply_operation(dataset: Dataset, op: Transformation, step: int) -> Dataset:
    frame = dataset.frame.copy(deep=False)
    names = dataset.names.copy()
    columns = op.columns
    operation = op.operation
    if any(column not in names for column in columns):
        raise DataError("A selected column is unavailable at this step in the transformation history.")
    if operation in {"rename", "add_column", "duplicate_column"}:
        renamed_column = columns[0] if operation == "rename" else None
        if any(name == op.name and column != renamed_column for column, name in names.items()):
            raise DataError("A column with this name already exists.")
        if renamed_column:
            names[renamed_column] = op.name
        else:
            check_dimensions(len(frame), len(names) + 1)
            column_id = f"t{step}c0"
            names[column_id] = op.name
            if operation == "duplicate_column":
                frame[column_id] = frame[columns[0]]
            else:
                frame[column_id] = pd.Series(op.value, index=frame.index, dtype="string")
    elif operation == "drop_columns":
        if len(columns) == len(names):
            raise DataError("Keep at least one column in the dataset.")
        frame = frame.drop(columns=columns)
        names = {column: names[column] for column in frame}
    elif operation == "reorder":
        if set(columns) != set(names):
            raise DataError("Reordering requires every column exactly once.")
        frame = frame[columns]
    elif operation in {"drop_missing", "drop_empty"} or (
        operation == "impute" and op.strategy == "drop"
    ):
        missing_rule = "all" if operation == "drop_empty" else "any"
        frame = frame.dropna(subset=columns or None, how=missing_rule)
    elif operation == "deduplicate":
        frame = frame.drop_duplicates(subset=columns or None)
    elif operation == "sort":
        frame = sort_rows(frame, columns, bool(op.descending))
    elif operation == "one_hot":
        return encode_one_hot(dataset, columns, step)
    elif operation == "filter":
        filter_column = columns[0]
        try:
            matches = filter_rows(frame[filter_column], op)
            frame = frame.loc[matches]
        except (ValueError, TypeError, OverflowError) as error:
            column_name = names[filter_column]
            raise DataError(
                f'Use a compatible filter value and comparison for “{column_name}”.'
            ) from error
    else:
        for column in columns:
            try:
                frame[column] = transform_column(frame[column], op)
            except (ValueError, TypeError, OverflowError) as error:
                detail = "Check the column type and values."
                if operation in {"normalize", "standardize", "ordinal"}:
                    detail = str(error)
                raise DataError(
                    f'Could not apply {op.label.lower()} to “{names[column]}”. {detail}'
                ) from error
    return Dataset(frame, names)
