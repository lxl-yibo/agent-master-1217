import pytest

from test.rbac_helpers import create_user
from src.utils.jwt_utils import verify_jwt


async def _login(rbac_env, username: str, password: str, captcha_code: str = "ABCD", captcha_key: str = "login-key"):
    await rbac_env.redis.set(f"captcha:{captcha_key}", captcha_code, ex=300)
    return await rbac_env.client.post(
        "/api/v1/auth/login",
        json={
            "username": username,
            "password": password,
            "captcha_key": captcha_key,
            "captcha_code": captcha_code,
        },
    )


@pytest.mark.asyncio
async def test_login_success_issues_token_with_claims(rbac_env):
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "login_ok", password="123456")

    resp = await _login(rbac_env, "login_ok", "123456")
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 200
    assert body["data"]["token_type"] == "bearer"
    token = body["data"]["access_token"]
    payload = verify_jwt(token)
    assert payload["sub"] == str(user.id)
    assert payload["username"] == "login_ok"
    assert payload["email"] == "login_ok@example.com"
    for field in ("jti", "iat", "exp"):
        assert field in payload

    resp2 = await _login(rbac_env, "login_ok", "123456", captcha_key="login-key-2")
    token2 = resp2.json()["data"]["access_token"]
    assert verify_jwt(token2)["jti"] != payload["jti"]


@pytest.mark.asyncio
async def test_login_captcha_missing_returns_10001(rbac_env):
    resp = await rbac_env.client.post(
        "/api/v1/auth/login",
        json={
            "username": "nobody",
            "password": "x",
            "captcha_key": "missing-key",
            "captcha_code": "ABCD",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 10001
    assert body["data"] is None


@pytest.mark.asyncio
async def test_login_wrong_captcha_returns_10002(rbac_env):
    await rbac_env.redis.set("captcha:wrong-captcha", "ABCD", ex=300)
    resp = await rbac_env.client.post(
        "/api/v1/auth/login",
        json={
            "username": "nobody",
            "password": "x",
            "captcha_key": "wrong-captcha",
            "captcha_code": "ZZZZ",
        },
    )
    assert resp.status_code == 200
    assert resp.json()["code"] == 10002


@pytest.mark.asyncio
async def test_login_user_not_found_returns_10002(rbac_env):
    resp = await _login(rbac_env, "no_such_user", "123456")
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 10002
    assert body["message"] == "用户不存在"


@pytest.mark.asyncio
async def test_login_wrong_password_returns_10003(rbac_env):
    async with rbac_env.session_factory() as session:
        await create_user(session, "wrong_pwd_user", password="123456")
    resp = await _login(rbac_env, "wrong_pwd_user", "bad-password")
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 10003
    assert body["message"] == "密码错误"


@pytest.mark.asyncio
async def test_login_disabled_user_returns_10004(rbac_env):
    async with rbac_env.session_factory() as session:
        await create_user(session, "disabled_login_user", password="123456", is_active=False)
    resp = await _login(rbac_env, "disabled_login_user", "123456")
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 10004
    assert body["message"] == "用户已被禁用"
