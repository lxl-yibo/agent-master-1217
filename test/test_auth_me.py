import pytest
from sqlalchemy import select

from test.rbac_helpers import auth_headers, bind_role, create_permissions, create_user
from src.modules.permission.model import Permission


@pytest.mark.asyncio
async def test_me_superuser_returns_all_db_permissions_including_custom(rbac_env):
    async with rbac_env.session_factory() as session:
        await create_permissions(session, ["agent:list", "agent:read", "custom:report"])
        await session.commit()
        admin = await create_user(session, "me_admin", is_superuser=True)
        expected = sorted(
            (await session.execute(select(Permission.code))).scalars().all()
        )

    resp = await rbac_env.client.get("/api/v1/auth/me", headers=auth_headers(admin))
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 200
    data = body["data"]
    assert data["id"] == admin.id
    assert data["username"] == "me_admin"
    assert data["email"] == "me_admin@example.com"
    assert data["is_active"] is True
    assert data["is_superuser"] is True
    assert data["roles"] == []
    assert data["permissions"] == expected
    assert "custom:report" in data["permissions"]


@pytest.mark.asyncio
async def test_me_multi_role_permissions_union_sorted(rbac_env):
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "me_multi")
        await bind_role(session, user, "me_role_a", ["agent:list", "agent:read"])
        await bind_role(session, user, "me_role_b", ["agent:read", "model:list"])

    resp = await rbac_env.client.get("/api/v1/auth/me", headers=auth_headers(user))
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["is_superuser"] is False
    assert data["permissions"] == ["agent:list", "agent:read", "model:list"]
    assert len(data["roles"]) == 2
    assert {role["code"] for role in data["roles"]} == {"me_role_a", "me_role_b"}
    assert all(set(role.keys()) == {"id", "code", "name"} for role in data["roles"])


@pytest.mark.asyncio
async def test_me_user_without_roles_has_empty_permissions(rbac_env):
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "me_norole")
    resp = await rbac_env.client.get("/api/v1/auth/me", headers=auth_headers(user))
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["roles"] == []
    assert data["permissions"] == []


@pytest.mark.asyncio
async def test_me_no_token_returns_401(rbac_env):
    resp = await rbac_env.client.get("/api/v1/auth/me")
    assert resp.status_code == 401
    assert resp.json()["code"] == 401


@pytest.mark.asyncio
async def test_users_me_still_works_for_logged_in_user(rbac_env):
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "me_legacy")
    resp = await rbac_env.client.get("/api/v1/users/me", headers=auth_headers(user))
    assert resp.status_code == 200
    assert resp.json()["data"]["username"] == "me_legacy"
