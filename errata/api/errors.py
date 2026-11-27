"""Единый HTTP формат ошибок."""
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from starlette.responses import JSONResponse
from sqlalchemy.exc import IntegrityError

class DomainError(Exception):
    def __init__(self,status:int,code:str,message:str): self.status=status; self.code=code; self.message=message

def not_found(): return DomainError(404,'not_found','Resource not found')
def forbidden(): return DomainError(403,'forbidden','Permission denied')
def install_errors(app: FastAPI):
    @app.exception_handler(DomainError)
    async def domain(request: Request,exc: DomainError): return JSONResponse({'code':exc.code,'detail':exc.message},status_code=exc.status)
    @app.exception_handler(RequestValidationError)
    async def validation(request: Request,exc: RequestValidationError): return JSONResponse({'code':'validation_error','detail':'Invalid request','errors':[{'loc':e['loc'],'msg':e['msg'],'type':e['type']} for e in exc.errors()]},status_code=422)
    @app.exception_handler(IntegrityError)
    async def conflict(request: Request,exc: IntegrityError): return JSONResponse({'code':'conflict','detail':'Resource conflict'},status_code=409)
