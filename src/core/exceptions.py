from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from loguru import logger

# 定义常用的错误码，错误消息
ERROR_CODE_400 = 400
ERROR_MSG_400 = "请求参数错误"

ERROR_CODE_401 = 401
ERROR_MSG_401 = "未登录或 token 已过期"

ERROR_CODE_403 = 403
ERROR_MSG_403 = "无权限执行该操作"

ERROR_CODE_404 = 404
ERROR_MSG_404 = "资源不存在"

ERROR_CODE_500 = 500
ERROR_MSG_500 = "服务器内部错误"

ERR_PERM_NOT_FOUND = 40003
ERR_PERM_NOT_FOUND_MSG = "权限不存在"


class BizException(Exception):
    """业务异常。

    http_status 默认为 200，保持既有业务异常「HTTP 200 + 业务码」行为；
    认证失败传 401、授权失败传 403，响应体仍为统一信封。
    """

    def __init__(
        self,
        code: int = 400,
        message: str = "业务异常",
        http_status: int = 200,
    ) -> None:
        self.code = code
        self.message = message
        self.http_status = http_status
        super().__init__(message)


def register_exception_handlers(app: FastAPI) -> None:

    @app.exception_handler(BizException)
    async def biz_exception_handler(request: Request, exc: BizException) -> JSONResponse:
        return JSONResponse(
            status_code=exc.http_status,
            content={"code": exc.code, "message": exc.message, "data": None},
        )

    @app.exception_handler(Exception)
    async def global_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception(f"Unhandled exception: {exc}")
        return JSONResponse(
            status_code=500,
            content={"code": 500, "message": "服务器内部错误", "data": None},
        )
