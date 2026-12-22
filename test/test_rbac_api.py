"""RBAC 子包 API 层单元测试（/api/v1/rbac/**）。"""

import pytest
from sqlalchemy import delete, select

from src.modules.permission.model import Permission
from src.modules.rbac.model import MENU_CATALOG, role_permissions
from test.rbac_helpers import (
    auth_headers,
    bind_role,
    create_permissions,
    create_user,
    make_token,
)


@pytest.mark.asyncio
async def test_rbac_endpoints_reject_anonymous_requests(rbac_env) -> None:
    for method, path in (
        ("GET", "/api/v1/rbac/me"),
        ("GET", "/api/v1/rbac/menus"),
        ("POST", "/api/v1/rbac/check"),
    ):
        kwargs = {"json": {"codes": ["agent:list"]}} if method == "POST" else {}
        resp = await rbac_env.client.request(method, path, **kwargs)
        assert resp.status_code == 401, f"{method} {path} -> {resp.status_code}"
        body = resp.json()
        assert body["code"] == 401
        assert body["data"] is None


@pytest.mark.asyncio
async def test_get_rbac_me_returns_regular_user_profile(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "rbac_api_me")
        await bind_role(
            session,
            user,
            "rbac_api_role",
            ["agent:list"],
            role_name="测试角色",
        )

    resp = await rbac_env.client.get("/api/v1/rbac/me", headers=auth_headers(user))
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 200
    data = body["data"]
    assert data["user_id"] == user.id
    assert data["username"] == "rbac_api_me"
    assert data["is_superuser"] is False
    assert [(role["code"], role["name"]) for role in data["roles"]] == [
        ("rbac_api_role", "测试角色")
    ]
    assert data["permissions"] == ["agent:list"]

    menus = {menu["key"]: menu for menu in data["menus"]}
    assert len(menus) == len(MENU_CATALOG)
    assert menus["dashboard"] == {
        "key": "dashboard",
        "title": "工作台",
        "path": "/",
        "group": "platform",
        "required_permission": None,
        "allowed": True,
    }
    assert menus["agents"]["allowed"] is True
    assert menus["agents"]["required_permission"] == "agent:list"
    assert menus["models"]["allowed"] is False
    assert menus["users"]["allowed"] is False


@pytest.mark.asyncio
async def test_get_rbac_me_for_user_without_roles(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "rbac_api_norole")

    resp = await rbac_env.client.get("/api/v1/rbac/me", headers=auth_headers(user))
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["roles"] == []
    assert data["permissions"] == []
    menus = {menu["key"]: menu for menu in data["menus"]}
    assert menus["dashboard"]["allowed"] is True
    assert all(
        menu["allowed"] is False
        for key, menu in menus.items()
        if key != "dashboard"
    )


@pytest.mark.asyncio
async def test_get_rbac_me_superuser_returns_all_permissions(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        await create_permissions(session, ["custom:extra", "agent:list"])
        await session.commit()
        admin = await create_user(session, "rbac_api_admin", is_superuser=True)

    resp = await rbac_env.client.get("/api/v1/rbac/me", headers=auth_headers(admin))
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["is_superuser"] is True
    assert data["permissions"] == ["agent:list", "custom:extra"]
    assert len(data["menus"]) == len(MENU_CATALOG)
    assert all(menu["allowed"] for menu in data["menus"])


@pytest.mark.asyncio
async def test_rbac_check_supports_single_and_batch_modes(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "rbac_api_check")
        await bind_role(session, user, "rbac_api_check_role", ["agent:list"])

    headers = auth_headers(user)

    single = await rbac_env.client.post(
        "/api/v1/rbac/check",
        headers=headers,
        json={"codes": ["agent:list"]},
    )
    assert single.status_code == 200
    assert single.json()["data"] == {
        "allowed": True,
        "is_superuser": False,
        "require_all": True,
        "results": [{"code": "agent:list", "allowed": True}],
    }

    all_mode = await rbac_env.client.post(
        "/api/v1/rbac/check",
        headers=headers,
        json={"codes": ["agent:list", "agent:create"], "require_all": True},
    )
    assert all_mode.json()["data"]["allowed"] is False
    assert all_mode.json()["data"]["results"] == [
        {"code": "agent:list", "allowed": True},
        {"code": "agent:create", "allowed": False},
    ]

    any_mode = await rbac_env.client.post(
        "/api/v1/rbac/check",
        headers=headers,
        json={"codes": ["agent:list", "agent:create"], "require_all": False},
    )
    assert any_mode.json()["data"]["allowed"] is True
    assert any_mode.json()["data"]["require_all"] is False

    deduped = await rbac_env.client.post(
        "/api/v1/rbac/check",
        headers=headers,
        json={"codes": ["agent:list", "agent:list"]},
    )
    assert deduped.json()["data"]["results"] == [
        {"code": "agent:list", "allowed": True}
    ]


@pytest.mark.asyncio
async def test_rbac_check_superuser_allows_any_code(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        admin = await create_user(session, "rbac_api_check_super", is_superuser=True)

    resp = await rbac_env.client.post(
        "/api/v1/rbac/check",
        headers=auth_headers(admin),
        json={"codes": ["agent:create", "custom:unknown"], "require_all": True},
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["allowed"] is True
    assert data["is_superuser"] is True
    assert all(item["allowed"] for item in data["results"])


@pytest.mark.asyncio
async def test_rbac_check_reflects_permission_change_immediately(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "rbac_api_immediate")
        role = await bind_role(session, user, "rbac_api_immediate_role", ["agent:list"])

    headers = {"Authorization": f"Bearer {make_token(user)}"}
    before = await rbac_env.client.post(
        "/api/v1/rbac/check",
        headers=headers,
        json={"codes": ["agent:list"]},
    )
    assert before.json()["data"]["allowed"] is True

    async with rbac_env.session_factory() as session:
        perm = await session.scalar(
            select(Permission).where(Permission.code == "agent:list")
        )
        await session.execute(
            delete(role_permissions).where(
                role_permissions.c.role_id == role.id,
                role_permissions.c.permission_id == perm.id,
            )
        )
        await session.commit()

    after = await rbac_env.client.post(
        "/api/v1/rbac/check",
        headers=headers,
        json={"codes": ["agent:list"]},
    )
    assert after.json()["data"]["allowed"] is False


@pytest.mark.asyncio
async def test_rbac_check_rejects_empty_or_blank_codes(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "rbac_api_validate")

    headers = auth_headers(user)
    empty = await rbac_env.client.post(
        "/api/v1/rbac/check", headers=headers, json={"codes": []}
    )
    assert empty.status_code == 422

    blank = await rbac_env.client.post(
        "/api/v1/rbac/check", headers=headers, json={"codes": ["   "]}
    )
    assert blank.status_code == 422


@pytest.mark.asyncio
async def test_get_rbac_menus_returns_all_menu_accesses(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "rbac_api_menus")
        await bind_role(session, user, "rbac_api_menus_role", ["model:list"])

    resp = await rbac_env.client.get(
        "/api/v1/rbac/menus", headers=auth_headers(user)
    )
    assert resp.status_code == 200
    menus = {menu["key"]: menu for menu in resp.json()["data"]}
    assert len(menus) == len(MENU_CATALOG)
    assert menus["dashboard"]["allowed"] is True
    assert menus["models"]["allowed"] is True
    assert menus["agents"]["allowed"] is False
    assert menus["users"]["allowed"] is False
    assert menus["users"]["group"] == "system"


@pytest.mark.asyncio
async def test_rbac_menus_superuser_all_allowed(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        admin = await create_user(session, "rbac_api_menus_super", is_superuser=True)

    resp = await rbac_env.client.get(
        "/api/v1/rbac/menus", headers=auth_headers(admin)
    )
    assert resp.status_code == 200
    assert all(menu["allowed"] for menu in resp.json()["data"])
