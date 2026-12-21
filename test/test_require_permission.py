import pytest
from sqlalchemy import delete, select

from test.rbac_helpers import auth_headers, bind_role, create_user, make_token
from src.core.permissions import collect_user_permission_codes
from src.core.deps import _load_user_with_permissions
from src.modules.permission.model import Permission
from src.modules.role.model import role_permissions


@pytest.mark.asyncio
async def test_permission_denied_returns_403(rbac_env):
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "perm_list_only")
        await bind_role(session, user, "perm_list_role", ["agent:list"])

    headers = auth_headers(user)
    ok_resp = await rbac_env.client.get("/api/v1/agents", headers=headers)
    assert ok_resp.status_code == 200
    assert ok_resp.json()["code"] == 200

    denied_resp = await rbac_env.client.post(
        "/api/v1/agents/1/start", headers=headers
    )
    assert denied_resp.status_code == 403
    assert denied_resp.json() == {
        "code": 403,
        "message": "无权限执行该操作",
        "data": None,
    }


@pytest.mark.asyncio
async def test_user_without_roles_gets_403_not_401_or_500(rbac_env):
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "perm_norole")
    resp = await rbac_env.client.get("/api/v1/agents", headers=auth_headers(user))
    assert resp.status_code == 403
    assert resp.json()["code"] == 403


@pytest.mark.asyncio
async def test_superuser_bypasses_all_permission_checks(rbac_env):
    async with rbac_env.session_factory() as session:
        admin = await create_user(session, "perm_super", is_superuser=True)
    headers = auth_headers(admin)
    resp = await rbac_env.client.get("/api/v1/roles/", headers=headers)
    assert resp.status_code == 200
    resp2 = await rbac_env.client.get("/api/v1/permissions/", headers=headers)
    assert resp2.status_code == 200


@pytest.mark.asyncio
async def test_multi_role_permission_union(rbac_env):
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "perm_multi")
        await bind_role(session, user, "perm_multi_a", ["agent:list"])
        await bind_role(session, user, "perm_multi_b", ["tool:list"])

    headers = auth_headers(user)
    assert (await rbac_env.client.get("/api/v1/agents", headers=headers)).status_code == 200
    assert (await rbac_env.client.get("/api/v1/tools", headers=headers)).status_code == 200
    assert (await rbac_env.client.get("/api/v1/models", headers=headers)).status_code == 403


@pytest.mark.asyncio
async def test_permission_change_takes_effect_immediately(rbac_env):
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "perm_immediate")
        role = await bind_role(session, user, "perm_immediate_role", ["agent:list"])

    token = make_token(user)
    headers = {"Authorization": f"Bearer {token}"}

    assert (await rbac_env.client.get("/api/v1/agents", headers=headers)).status_code == 200

    async with rbac_env.session_factory() as session:
        agent_list_perm = await session.scalar(
            select(Permission).where(Permission.code == "agent:list")
        )
        await session.execute(
            delete(role_permissions).where(
                role_permissions.c.role_id == role.id,
                role_permissions.c.permission_id == agent_list_perm.id,
            )
        )
        await session.commit()

    denied = await rbac_env.client.get("/api/v1/agents", headers=headers)
    assert denied.status_code == 403
    assert denied.json()["code"] == 403


@pytest.mark.asyncio
async def test_collect_user_permission_codes_union(rbac_env):
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "perm_collect")
        await bind_role(session, user, "perm_collect_a", ["agent:list", "agent:read"])
        await bind_role(session, user, "perm_collect_b", ["agent:read", "model:list"])

    async with rbac_env.session_factory() as session:
        loaded = await _load_user_with_permissions(session, user.id)
        assert collect_user_permission_codes(loaded) == {
            "agent:list",
            "agent:read",
            "model:list",
        }
