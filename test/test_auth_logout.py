from datetime import datetime, timedelta, timezone

import jwt
import pytest

from test.rbac_helpers import auth_headers, create_user, make_token
from src.utils.jwt_utils import ALGORITHM, SECRET_KEY, jti_blacklist_key, verify_jwt


@pytest.mark.asyncio
async def test_logout_blacklists_jti_and_old_token_fails(rbac_env):
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "logout_user")

    token = make_token(user)
    jti = verify_jwt(token)["jti"]
    key = jti_blacklist_key(jti)

    resp = await rbac_env.client.post(
        "/api/v1/auth/logout", headers={"Authorization": f"Bearer {token}"}
    )
    assert resp.status_code == 200
    assert resp.json() == {"code": 200, "message": "success", "data": True}

    assert await rbac_env.redis.exists(key) == 1
    ttl = await rbac_env.redis.ttl(key)
    assert 0 < ttl <= 1800

    me_resp = await rbac_env.client.get(
        "/api/v1/users/me", headers={"Authorization": f"Bearer {token}"}
    )
    assert me_resp.status_code == 401
    assert me_resp.json()["code"] == 401


@pytest.mark.asyncio
async def test_logout_is_idempotent_and_does_not_extend_ttl(rbac_env):
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "logout_twice")
    token = make_token(user)
    jti = verify_jwt(token)["jti"]
    key = jti_blacklist_key(jti)
    headers = {"Authorization": f"Bearer {token}"}

    first = await rbac_env.client.post("/api/v1/auth/logout", headers=headers)
    assert first.status_code == 200 and first.json()["data"] is True

    # 缩短 TTL，若第二次登出错误地重写 key，将把 TTL 恢复为约 1800
    await rbac_env.redis.expire(key, 100)
    ttl_before = await rbac_env.redis.ttl(key)

    second = await rbac_env.client.post("/api/v1/auth/logout", headers=headers)
    assert second.status_code == 200
    assert second.json() == {"code": 200, "message": "success", "data": True}

    ttl_after = await rbac_env.redis.ttl(key)
    assert 0 < ttl_after <= ttl_before <= 100


@pytest.mark.asyncio
async def test_logout_legacy_token_without_jti_succeeds_without_blacklist(rbac_env):
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "legacy_logout")
    now = datetime.now(timezone.utc)
    legacy_token = jwt.encode(
        {
            "sub": str(user.id),
            "username": "legacy_logout",
            "email": "legacy_logout@example.com",
            "iat": now,
            "exp": now + timedelta(minutes=30),
        },
        SECRET_KEY,
        algorithm=ALGORITHM,
    )
    resp = await rbac_env.client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {legacy_token}"},
    )
    assert resp.status_code == 200
    assert resp.json() == {"code": 200, "message": "success", "data": True}
    assert await rbac_env.redis.keys("auth:blacklist:*") == []

    me_resp = await rbac_env.client.get(
        "/api/v1/users/me",
        headers={"Authorization": f"Bearer {legacy_token}"},
    )
    assert me_resp.status_code == 200


@pytest.mark.asyncio
async def test_logout_requires_login(rbac_env):
    resp = await rbac_env.client.post("/api/v1/auth/logout")
    assert resp.status_code == 401
    assert resp.json()["code"] == 401


@pytest.mark.asyncio
async def test_logout_rejects_disabled_user(rbac_env):
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "logout_disabled", is_active=False)
    resp = await rbac_env.client.post("/api/v1/auth/logout", headers=auth_headers(user))
    assert resp.status_code == 401
    assert resp.json()["message"] == "账号已被禁用"
