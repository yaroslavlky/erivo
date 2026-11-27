"""Единый формат доменных и HTTP-ошибок."""

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from sqlalchemy.exc import IntegrityError
from starlette.responses import JSONResponse


class DomainError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def not_found() -> DomainError:
    return DomainError(404, "not_found", "Resource not found")


def forbidden() -> DomainError:
    return DomainError(403, "forbidden", "Permission denied")


def install_errors(app: FastAPI) -> None:
    @app.exception_handler(DomainError)
    async def handle_domain_error(request: Request, exc: DomainError) -> JSONResponse:
        return JSONResponse(
            {"code": exc.code, "detail": exc.message},
            status_code=exc.status,
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request,
        exc: RequestValidationError,
    ) -> JSONResponse:
        return JSONResponse(
            {
                "code": "validation_error",
                "detail": "Invalid request",
                "errors": [
                    {"loc": error["loc"], "msg": error["msg"], "type": error["type"]}
                    for error in exc.errors()
                ],
            },
            status_code=422,
        )

    @app.exception_handler(IntegrityError)
    async def handle_integrity_error(request: Request, exc: IntegrityError) -> JSONResponse:
        return JSONResponse(
            {"code": "conflict", "detail": "Resource conflict"},
            status_code=409,
        )
