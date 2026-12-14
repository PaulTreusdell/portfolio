from collections.abc import AsyncIterator
from pathlib import PurePath
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import ValidationError
from python_multipart.exceptions import MultipartParseError
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser

from app.config import get_settings
from app.schemas.data import DatasetRequest, DatasetResponse
from app.services.datasets import DataError, export_dataset, import_dataset
from app.services.preview import build_preview, replay

router = APIRouter()
OPTIONS_LIMIT = 512 * 1024
UPLOAD_SCHEMA = {
    "requestBody": {
        "required": True,
        "content": {
            "multipart/form-data": {
                "schema": {
                    "type": "object",
                    "required": ["file"],
                    "properties": {
                        "file": {"type": "string", "format": "binary"},
                        "options": {
                            "type": "string",
                            "description": "JSON-encoded DatasetRequest",
                            "default": "{}",
                        },
                    },
                },
            },
        },
    },
}


class UploadTooLarge(MultiPartException):
    pass


async def bounded_body(request: Request, limit: int) -> AsyncIterator[bytes]:
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > limit:
            raise UploadTooLarge("File size exceeds the upload limit.")
        yield chunk


async def read_upload(request: Request) -> tuple[bytes, str, DatasetRequest]:
    if not request.headers.get("content-type", "").lower().startswith("multipart/form-data"):
        raise HTTPException(415, "Send the file as multipart form data.")
    settings = get_settings()
    body_limit = settings.upload_limit + OPTIONS_LIMIT + 8192
    parser = MultiPartParser(
        request.headers,
        bounded_body(request, body_limit),
        max_files=1,
        max_fields=1,
        max_part_size=OPTIONS_LIMIT,
    )
    parser.spool_max_size = body_limit
    try:
        form = await parser.parse()
    except UploadTooLarge as error:
        raise HTTPException(413, f"File size exceeds the {settings.max_upload_mb} MB upload limit.") from error
    except (MultiPartException, MultipartParseError) as error:
        raise HTTPException(400, "Invalid multipart upload. Send one file and one optional settings field.") from error
    try:
        file = form.get("file")
        if not isinstance(file, UploadFile) or not file.filename:
            raise HTTPException(422, "Choose a CSV or XLSX file to upload.")
        data = await file.read(settings.upload_limit + 1)
        if len(data) > settings.upload_limit:
            raise HTTPException(413, f"File size exceeds the {settings.max_upload_mb} MB upload limit.")
        try:
            options = DatasetRequest.model_validate_json(form.get("options", "{}"))
        except ValidationError as error:
            errors = error.errors(include_input=False, include_context=False, include_url=False)
            first_error = errors[0]
            field_path = ".".join(map(str, first_error["loc"]))
            message = f"Invalid settings for {field_path}" if field_path else "Invalid settings"
            raise HTTPException(422, f"{message}. {first_error['msg']}") from error
        return data, file.filename, options
    finally:
        await form.close()


@router.post("/inspect", response_model=DatasetResponse, openapi_extra=UPLOAD_SCHEMA)
def inspect(
    response: Response, upload: tuple[bytes, str, DatasetRequest] = Depends(read_upload)
) -> DatasetResponse:
    raw, filename, options = upload
    if options.operations or options.candidate:
        raise DataError("Use the transform endpoint to apply dataset operations.")
    response.headers["Cache-Control"] = "no-store"
    return build_preview(import_dataset(raw, filename, options.sheet), options)


@router.post("/transform", response_model=DatasetResponse, openapi_extra=UPLOAD_SCHEMA)
def transform(
    response: Response, upload: tuple[bytes, str, DatasetRequest] = Depends(read_upload)
) -> DatasetResponse:
    raw, filename, options = upload
    response.headers["Cache-Control"] = "no-store"
    return build_preview(import_dataset(raw, filename, options.sheet), options)


@router.post("/export", openapi_extra=UPLOAD_SCHEMA)
def export(upload: tuple[bytes, str, DatasetRequest] = Depends(read_upload)) -> Response:
    raw, filename, options = upload
    imported = import_dataset(raw, filename, options.sheet)
    current, _, _ = replay(imported.data, options.operations, details=False)
    format_name = options.format
    if format_name == "csv":
        media_type = "text/csv"
    else:
        media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    filename = quote(f"{PurePath(imported.filename).stem}-cleaned.{format_name}", safe="")
    return Response(
        export_dataset(current, format_name),
        media_type=media_type,
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{filename}",
            "Cache-Control": "no-store",
        },
    )
