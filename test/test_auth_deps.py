from datetime import datetime, timedelta, timezone

import jwt
import pytest

from test.rbac_helpers import auth_headers, create_user, make_token
from src.utils.jwt_utils import ALGORITHM, SECRET_KEY, jti_blacklist_key, verify_jwt


@pytest.mark.asyncio
async def test_missing_token_returns_401_envelope(rbac_env):
    resp = await rbac_env.client.get("/api/v1/users/me")
    assert resp.status_code == 401
    assert resp.json() == {
        "code": 401,
        "message": "未登录或 token 已过期",
        "data": None,
    }


@pytest.mark.asyncio
async def test_auth_me_missing_token_returns_unified_envelope(rbac_env):
    resp = await rbac_env.client.get("/api/v1/auth/me")
    assert resp.status_code == 401
    body = resp.json()
    assert body["code"] == 401
    assert body["data"] is None
    assert "detail" not in body


@pytest.mark.asyncio
async def test_invalid_token_returns_401(rbac_env):
    resp = await rbac_env.client.get(
        "/api/v1/users/me", headers={"Authorization": "Bearer not-a-jwt"}
    )
    assert resp.status_code == 401
    assert resp.json()["code"] == 401


@pytest.mark.asyncio
async def test_expired_token_returns_401(rbac_env):
    payload = {
        "sub": "1",
        "username": "x",
        "email": "x@example.com",
        "iat": datetime.now(timezone.utc) - timedelta(hours=2),
        "exp": datetime.now(timezone.utc) - timedelta(hours=1),
    }
    token = jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)
    resp = await rbac_env.client.get(
        "/api/v1/users/me", headers={"Authorization": f"Bearer {token}"}
    )
    assert resp.status_code == 401
    assert resp.json()["code"] == 401


@pytest.mark.asyncio
async def test_blacklisted_jti_returns_401(rbac_env):
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "blacklist_user")
    token = make_token(user)
    jti = verify_jwt(token)["jti"]
    await rbac_env.redis.set(jti_blacklist_key(jti), "1", ex=600)

    resp = await rbac_env.client.get(
        "/api/v1/users/me", headers={"Authorization": f"Bearer {token}"}
    )
    assert resp.status_code == 401
    assert resp.json()["code"] == 401


@pytest.mark.asyncio
async def test_disabled_user_returns_401_message(rbac_env):
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "disabled_user", is_active=False)

    resp = await rbac_env.client.get("/api/v1/users/me", headers=auth_headers(user))
    assert resp.status_code == 401
    assert resp.json() == {
        "code": 401,
        "message": "账号已被禁用",
        "data": None,
    }


@pytest.mark.asyncio
async def test_missing_user_returns_401(rbac_env):
    token = jwt.encode(
        {
            "sub": "99999",
            "username": "ghost",
            "email": "ghost@example.com",
            "jti": "ghost-jti",
            "iat": datetime.now(timezone.utc),
            "exp": datetime.now(timezone.utc) + timedelta(minutes=30),
        },
        SECRET_KEY,
        algorithm=ALGORITHM,
    )
    resp = await rbac_env.client.get(
        "/api/v1/users/me", headers={"Authorization": f"Bearer {token}"}
    )
    assert resp.status_code == 401
    assert resp.json()["message"] == "用户不存在"


@pytest.mark.asyncio
async def test_valid_token_returns_current_user(rbac_env):
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "normal_user")

    resp = await rbac_env.client.get("/api/v1/users/me", headers=auth_headers(user))
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 200
    assert body["data"]["username"] == "normal_user"
    assert body["data"]["id"] == user.id


@pytest.mark.asyncio
async def test_get_current_user_loads_roles_and_permissions(rbac_env):
    """鉴权依赖必须预加载 roles → permissions，访问关联属性不触发异步懒加载。"""
    from src.core.deps import _load_user_with_permissions

    async with rbac_env.session_factory() as session:
        user = await create_user(session, "preload_user")
        from test.rbac_helpers import bind_role

        await bind_role(session, user, "preload_role", ["agent:list"])

    async with rbac_env.session_factory() as session:
        loaded = await _load_user_with_permissions(session, user.id)
        assert loaded is not None
        assert len(loaded.roles) == 1
        assert [p.code for p in loaded.roles[0].permissions] == ["agent:list"]
