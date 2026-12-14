from os import getenv
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.responses import FileResponse, JSONResponse, Response
from starlette.exceptions import HTTPException
from starlette.middleware.cors import CORSMiddleware
from starlette.staticfiles import StaticFiles

from app.config import get_settings
from app.routes.data import router
from app.services.datasets import DataError

app = FastAPI(title="Developer Playground API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
app.include_router(router, prefix="/api/data", tags=["Data Cleaning Studio"])


@app.exception_handler(DataError)
async def invalid_dataset(_: Request, error: DataError) -> JSONResponse:
    return JSONResponse({"detail": str(error)}, status_code=400)


@app.get("/api/health")
def health() -> dict[str, str | int]:
    return {"status": "ok", "max_upload_bytes": get_settings().upload_limit}


frontend_dist = getenv("FRONTEND_DIST")
if frontend_dist:
    frontend_root = Path(frontend_dist)
    app.mount("/assets", StaticFiles(directory=frontend_root / "assets"), name="frontend-assets")

    @app.exception_handler(HTTPException)
    async def frontend_page(request: Request, error: HTTPException) -> Response:
        path_prefix = request.url.path.split("/", maxsplit=2)[1]
        if (
            error.status_code == 404
            and request.method in {"GET", "HEAD"}
            and path_prefix not in {"api", "assets", "docs", "redoc", "openapi.json"}
        ):
            # React Router handles direct visits to client-side routes.
            return FileResponse(frontend_root / "index.html")
        return await http_exception_handler(request, error)
