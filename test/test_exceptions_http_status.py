import httpx
import pytest
from fastapi import FastAPI

from src.core.exceptions import (
    BizException,
    ERROR_CODE_401,
    ERROR_CODE_403,
    ERROR_MSG_401,
    ERROR_MSG_403,
    register_exception_handlers,
)


def _build_app() -> FastAPI:
    test_app = FastAPI()
    register_exception_handlers(test_app)

    @test_app.get("/biz-default")
    async def biz_default():
        raise BizException(code=10001, message="验证码不存在或已过期")

    @test_app.get("/biz-401")
    async def biz_401():
        raise BizException(
            code=ERROR_CODE_401, message=ERROR_MSG_401, http_status=401
        )

    @test_app.get("/biz-403")
    async def biz_403():
        raise BizException(
            code=ERROR_CODE_403, message=ERROR_MSG_403, http_status=403
        )

    return test_app


def test_biz_exception_default_http_status():
    exc = BizException(code=400, message="业务异常")
    assert exc.http_status == 200
    assert ERROR_CODE_401 == 401 and ERROR_CODE_403 == 403
    assert ERROR_MSG_401 == "未登录或 token 已过期"
    assert ERROR_MSG_403 == "无权限执行该操作"


@pytest.mark.asyncio
async def test_biz_exception_default_stays_http_200():
    transport = httpx.ASGITransport(app=_build_app())
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.get("/biz-default")
    assert resp.status_code == 200
    assert resp.json() == {
        "code": 10001,
        "message": "验证码不存在或已过期",
        "data": None,
    }


@pytest.mark.asyncio
async def test_biz_exception_http_401_envelope():
    transport = httpx.ASGITransport(app=_build_app())
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.get("/biz-401")
    assert resp.status_code == 401
    assert resp.json() == {
        "code": 401,
        "message": "未登录或 token 已过期",
        "data": None,
    }


@pytest.mark.asyncio
async def test_biz_exception_http_403_envelope():
    transport = httpx.ASGITransport(app=_build_app())
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.get("/biz-403")
    assert resp.status_code == 403
    assert resp.json() == {
        "code": 403,
        "message": "无权限执行该操作",
        "data": None,
    }
