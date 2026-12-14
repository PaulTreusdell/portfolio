from collections.abc import Iterable

import pandas as pd

from app.schemas.data import (
    CellChange,
    ColumnStats,
    DatasetRequest,
    DatasetResponse,
    DatasetStats,
    PreviewRow,
    Transformation,
    TransformationSummary,
)
from app.services.datasets import Dataset, ImportedDataset, json_value
from app.services.transformations import apply_operation, column_type, sort_rows


STRUCTURAL_OPERATIONS = {
    "rename",
    "drop_columns",
    "add_column",
    "duplicate_column",
    "reorder",
    "deduplicate",
    "drop_missing",
    "drop_empty",
    "filter",
    "sort",
    "one_hot",
}


def percent(count: int, total: int) -> float:
    return round(count * 100 / total, 2) if total else 0


def quantity(count: int, noun: str) -> str:
    return f"{count:,} {noun}{'s' if count != 1 else ''}"


def describe(dataset: Dataset) -> tuple[DatasetStats, dict[str, ColumnStats]]:
    frame = dataset.frame
    missing = frame.isna().sum()
    total_missing = int(missing.sum())
    dataset_stats = DatasetStats(
        rows=len(frame),
        columns=len(frame.columns),
        missing=total_missing,
        missing_percent=percent(total_missing, frame.size),
        duplicates=int(frame.duplicated().sum()),
    )
    columns = {}
    for column in frame:
        values = frame[column]
        dtype = column_type(values)
        missing_count = missing[column]
        stats = ColumnStats(
            id=column,
            name=dataset.names[column],
            dtype=dtype,
            missing=int(missing_count),
            missing_percent=percent(missing_count, len(frame)),
            unique=values.nunique(),
        )
        if stats.unique and dtype in {"integer", "float", "datetime"}:
            stats.minimum = json_value(values.min())
            stats.maximum = json_value(values.max())
            if dtype != "datetime":
                stats.mean = json_value(values.mean())
                stats.median = json_value(values.median())
                stats.std = json_value(values.std())
        columns[column] = stats
    return dataset_stats, columns


def changed_values(before: pd.Series, after: pd.Series) -> pd.Series:
    before_missing = before.isna()
    after_missing = after.isna()
    changed = before_missing.ne(after_missing)
    present = ~(before_missing | after_missing)
    if present.any():
        changed.loc[present] = ~before.loc[present].eq(after.loc[present]).fillna(False)
    return changed


def summarize(
    before: Dataset, after: Dataset, op: Transformation
) -> tuple[TransformationSummary, list[int]]:
    before_frame = before.frame
    after_frame = after.frame
    common_rows = before_frame.index.intersection(after_frame.index)
    removed_rows = before_frame.index.difference(after_frame.index, sort=False)
    removed_columns = [column for column in before_frame if column not in after_frame]
    added_columns = [column for column in after_frame if column not in before_frame]
    renamed_columns = [
        column for column in after_frame
        if column in before_frame and before.names[column] != after.names[column]
    ]
    changed_columns = set(removed_columns + added_columns + renamed_columns)
    columns_added_or_removed = bool(added_columns or removed_columns)
    affected_rows = set(removed_rows)
    if columns_added_or_removed:
        affected_rows.update(common_rows)
    if op.operation == "sort":
        affected_rows.update(after_frame.index[after_frame.index != before_frame.index])
    if op.operation == "reorder":
        changed_columns.update(
            current for previous, current in zip(before_frame, after_frame) if previous != current
        )
    # Count removed rows across the original width, then count column changes on surviving rows.
    cells = len(removed_rows) * len(before_frame.columns)
    cells += len(common_rows) * (len(added_columns) + len(removed_columns))
    sample_ids: list[int] = []
    if op.operation not in STRUCTURAL_OPERATIONS and op.strategy != "drop":
        for column in op.columns:
            before_values = before_frame.loc[common_rows, column]
            after_values = after_frame.loc[common_rows, column]
            changed = changed_values(before_values, after_values)
            if op.operation == "convert" and before_values.dtype != after_values.dtype:
                changed |= after_values.notna()
                changed_columns.add(column)
            changed_ids = changed.index[changed]
            if len(changed_ids):
                changed_columns.add(column)
                affected_rows.update(changed_ids)
                cells += len(changed_ids)
                sample_ids.extend(changed_ids[:8])
    if len(removed_rows):
        changed_columns.update(before_frame.columns)
        sample_ids.extend(removed_rows[:8])
    if columns_added_or_removed:
        sample_ids.extend(common_rows[:8])
    column_names = [before.names.get(column, after.names.get(column, column)) for column in op.columns]
    for column in [*before_frame, *added_columns]:
        if column in changed_columns:
            column_names.append(after.names.get(column, before.names.get(column, column)))
    row_count = quantity(len(affected_rows), "row")
    cell_count = quantity(cells, "cell")
    description = f"{op.label} affected {row_count} and {cell_count}."
    removed_names = [before.names[column] for column in removed_columns]
    removals = []
    if len(removed_rows):
        removals.append(quantity(len(removed_rows), "row"))
    if removed_names:
        removals.append(quantity(len(removed_names), "column"))
    if removals:
        description += f" Removed {' and '.join(removals)}."
    summary = TransformationSummary(
        name=op.label,
        description=description,
        columns=list(dict.fromkeys(column_names)),
        affected_rows=len(affected_rows),
        affected_columns=len(changed_columns),
        affected_cells=cells,
        before_rows=len(before_frame),
        after_rows=len(after_frame),
        before_columns=len(before_frame.columns),
        after_columns=len(after_frame.columns),
        before_missing=int(before_frame.isna().sum().sum()),
        after_missing=int(after_frame.isna().sum().sum()),
        removed_rows=len(removed_rows),
        removed_columns=removed_names,
        parameters=op,
    )
    return summary, list(dict.fromkeys(sample_ids))[:8]


def replay(
    original: Dataset, operations: list[Transformation], *, details: bool = True
) -> tuple[Dataset, Dataset, list[TransformationSummary]]:
    current = original
    previous = original
    history: list[TransformationSummary] = []
    for step, operation in enumerate(operations):
        previous = current
        current = apply_operation(previous, operation, step)
        if details:
            summary, _ = summarize(previous, current, operation)
            history.append(summary)
    return current, previous, history


def frame_rows(frame: pd.DataFrame, ids: Iterable[int]) -> dict[int, dict]:
    wanted = frame.index.intersection(ids, sort=False)
    rows = {}
    for row in frame.loc[wanted].itertuples(index=True, name=None):
        row_id = row[0]
        rows[row_id] = dict(zip(frame.columns, row[1:]))
    return rows


def make_cells(
    before: Dataset,
    after: Dataset,
    ids: Iterable[int],
    compare_removed: bool,
    convert_types: bool = False,
) -> list[CellChange]:
    old_rows = frame_rows(before.frame, ids)
    new_rows = frame_rows(after.frame, ids)
    changes = []
    for row_id in ids:
        old_values = old_rows.get(row_id, {})
        new_values = new_rows.get(row_id, {})
        columns: Iterable[str] = new_values
        if compare_removed:
            columns = dict.fromkeys([*new_values, *old_values])
        for column in columns:
            previous = json_value(old_values.get(column))
            current = json_value(new_values.get(column))
            if column not in old_values:
                kind = "added"
            elif column not in new_values:
                kind = "removed"
            else:
                type_changed = (
                    convert_types and current is not None and type(previous) is not type(current)
                )
                if not (previous != current or type_changed):
                    continue
                kind = "modified"
            changes.append(
                CellChange(
                    row_id=row_id, column_id=column, previous=previous, current=current, kind=kind
                )
            )
    return changes


def page_ids(
    current: Dataset,
    baseline: Dataset,
    options: DatasetRequest,
    show_removed: bool,
    previewing: bool,
) -> pd.Index:
    frame = current.frame
    if show_removed:
        removed = baseline.frame.index.difference(frame.index, sort=False)
    else:
        removed = pd.Index([], dtype="int64")
    if len(removed) and previewing:
        order = baseline.frame.index
    else:
        order = frame.index.append(removed)
    column = options.sort_by
    if column in current.names:
        values = frame[column]
        if len(removed) and column in baseline.names:
            values = pd.concat([values, baseline.frame.loc[removed, column]])
        order = sort_rows(values.reindex(order).to_frame(), [column], options.sort_desc).index
    elif show_removed and column in baseline.names:
        values = baseline.frame[column].reindex(order)
        order = sort_rows(values.to_frame(), [column], options.sort_desc).index
    return order


def build_preview(imported: ImportedDataset, options: DatasetRequest) -> DatasetResponse:
    original = imported.data
    current, previous, history = replay(original, options.operations)
    preview = None
    sample = []
    last_operation = options.operations[-1] if options.operations else None
    convert_types = options.view == "compare" or (
        last_operation is not None and last_operation.operation == "convert"
    )
    if options.candidate:
        previous = current
        current = apply_operation(previous, options.candidate, len(history))
        preview, sample_ids = summarize(previous, current, options.candidate)
        convert_types = options.candidate.operation == "convert"
        sample = make_cells(previous, current, sample_ids, True, convert_types)[:8]
    elif options.view == "original":
        current = original
        previous = original
    elif options.view == "compare":
        previous = original
    show_removed = bool(preview) or options.view == "compare"
    stats, columns = describe(current)
    for column, metadata in columns.items():
        if column not in previous.names:
            metadata.change = "added"
        elif metadata.name != previous.names[column]:
            metadata.change = "renamed"
            metadata.previous_name = previous.names[column]
    if show_removed and any(column not in columns for column in previous.names):
        _, old_columns = describe(previous)
        for column in previous.frame:
            if column not in columns:
                columns[column] = old_columns[column]
                columns[column].change = "removed"
    order = page_ids(current, previous, options, show_removed, preview is not None)
    page = min(options.page, max(0, (len(order) - 1) // options.page_size))
    start = page * options.page_size
    ids = order[start : start + options.page_size]
    new_data = frame_rows(current.frame, ids)
    old_data = frame_rows(previous.frame, ids) if show_removed else {}
    rows = []
    for row_id in ids:
        # Keep the previous values for removed cells and use current values wherever they exist.
        values = {**old_data.get(row_id, {}), **new_data.get(row_id, {})}
        rows.append(
            PreviewRow(
                id=row_id,
                values={column: json_value(value) for column, value in values.items()},
                removed=row_id not in new_data,
            )
        )
    changes = []
    if previous is not current:
        changes = make_cells(previous, current, ids, show_removed, convert_types)
    return DatasetResponse(
        filename=imported.filename,
        sheets=imported.sheets,
        sheet=imported.sheet,
        stats=stats,
        columns=list(columns.values()),
        rows=rows,
        page=page,
        page_size=options.page_size,
        total_rows=len(order),
        history=history,
        preview=preview,
        changes=changes,
        sample=sample,
    )
