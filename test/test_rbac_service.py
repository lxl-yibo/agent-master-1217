"""RBAC 子包服务层与菜单目录单元测试。"""

import pytest

from src.core.permission_catalog import get_builtin_permission_codes
from src.modules.permission.model import Permission
from src.modules.rbac.model import MENU_CATALOG
from src.modules.rbac.repository import RbacRepository
from src.modules.rbac.service import (
    RbacService,
    collect_user_permission_codes,
    has_permission,
)
from src.modules.role.model import Role
from src.modules.user.model import User
from test.rbac_helpers import bind_role, create_permissions, create_user


async def _load_user(session, user_id: int) -> User | None:
    return await RbacRepository(session).get_user_with_access(user_id)


def _build_user(
    *roles: tuple[str, list[str]],
    is_superuser: bool = False,
) -> User:
    user = User(
        id=1,
        username="rbac_unit",
        email="rbac_unit@example.com",
        hashed_password="x",
        is_active=True,
        is_superuser=is_superuser,
    )
    user.roles = [
        Role(
            id=index,
            code=role_code,
            name=role_code,
            description=None,
            permissions=[
                Permission(
                    id=index * 100 + p_index,
                    code=code,
                    name=code,
                    description=None,
                )
                for p_index, code in enumerate(permission_codes, start=1)
            ],
        )
        for index, (role_code, permission_codes) in enumerate(roles, start=1)
    ]
    return user


def test_menu_catalog_has_unique_keys_paths_and_known_permissions() -> None:
    builtin = get_builtin_permission_codes()

    keys = [menu.key for menu in MENU_CATALOG]
    paths = [menu.path for menu in MENU_CATALOG]

    assert len(keys) == len(set(keys)) == 16
    assert len(paths) == len(set(paths)) == 16
    assert {
        "dashboard",
        "assistant",
        "agents",
        "users",
        "roles",
        "permissions",
        "settings",
    } <= set(keys)
    for menu in MENU_CATALOG:
        if menu.required_permission is not None:
            assert menu.required_permission in builtin

    assistant_menu = next(menu for menu in MENU_CATALOG if menu.key == "assistant")
    assert assistant_menu.path == "/assistant"
    assert assistant_menu.required_permission == "assistant:chat"


def test_collect_user_permission_codes_unions_roles_and_deduplicates() -> None:
    user = _build_user(
        ("role_a", ["agent:list", "agent:read"]),
        ("role_b", ["agent:read", "model:list"]),
    )

    assert collect_user_permission_codes(user) == {
        "agent:list",
        "agent:read",
        "model:list",
    }
    assert collect_user_permission_codes(_build_user()) == set()


def test_has_permission_superuser_bypasses_and_exact_match_only() -> None:
    regular = _build_user(("role_regular", ["agent:list"]))
    assert has_permission(regular, "agent:list") is True
    assert has_permission(regular, "agent:create") is False
    assert has_permission(regular, "agent:*") is False

    superuser = _build_user(is_superuser=True)
    assert has_permission(superuser, "any:unknown") is True


@pytest.mark.asyncio
async def test_check_permissions_supports_all_and_any_modes(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "rbac_check_modes")
        await bind_role(session, user, "rbac_check_role", ["agent:list"])
        loaded = await _load_user(session, user.id)
        svc = RbacService(session)

        all_result = svc.check_permissions(
            loaded, ["agent:list", "agent:create"], require_all=True
        )
        assert all_result.allowed is False
        assert all_result.is_superuser is False
        assert all_result.require_all is True
        assert [(item.code, item.allowed) for item in all_result.results] == [
            ("agent:list", True),
            ("agent:create", False),
        ]

        any_result = svc.check_permissions(
            loaded, ["agent:list", "agent:create"], require_all=False
        )
        assert any_result.allowed is True
        assert any_result.require_all is False

        single_result = svc.check_permissions(loaded, ["agent:list"])
        assert single_result.allowed is True
        assert len(single_result.results) == 1

        dup_result = svc.check_permissions(loaded, ["agent:list", "agent:list"])
        assert [item.code for item in dup_result.results] == ["agent:list"]


@pytest.mark.asyncio
async def test_check_permissions_superuser_allows_unknown_code(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        superuser = await create_user(session, "rbac_check_super", is_superuser=True)
        loaded = await _load_user(session, superuser.id)
        svc = RbacService(session)

        result = svc.check_permissions(loaded, ["agent:create", "custom:unknown"])
        assert result.allowed is True
        assert result.is_superuser is True
        assert all(item.allowed for item in result.results)


@pytest.mark.asyncio
async def test_get_menu_accesses_filters_by_user_permissions(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "rbac_menu_user")
        await bind_role(session, user, "rbac_menu_role", ["agent:list"])
        loaded = await _load_user(session, user.id)
        svc = RbacService(session)

        menus = {menu.key: menu for menu in svc.get_menu_accesses(loaded)}
        assert len(menus) == len(MENU_CATALOG)
        assert menus["dashboard"].allowed is True
        assert menus["dashboard"].required_permission is None
        assert menus["agents"].allowed is True
        assert menus["agents"].required_permission == "agent:list"
        assert menus["models"].allowed is False
        assert menus["users"].allowed is False


@pytest.mark.asyncio
async def test_get_menu_accesses_superuser_all_allowed(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        superuser = await create_user(session, "rbac_menu_super", is_superuser=True)
        loaded = await _load_user(session, superuser.id)
        svc = RbacService(session)

        menus = svc.get_menu_accesses(loaded)
        assert len(menus) == len(MENU_CATALOG)
        assert all(menu.allowed for menu in menus)


@pytest.mark.asyncio
async def test_get_permission_codes_superuser_returns_all_db_permissions(
    rbac_env,
) -> None:
    async with rbac_env.session_factory() as session:
        await create_permissions(session, ["z:perm", "a:perm", "m:perm"])
        await session.commit()
        superuser = await create_user(session, "rbac_codes_super", is_superuser=True)
        svc = RbacService(session)

        assert await svc.get_permission_codes(superuser) == [
            "a:perm",
            "m:perm",
            "z:perm",
        ]


@pytest.mark.asyncio
async def test_get_permission_codes_regular_user_union_sorted(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "rbac_codes_user")
        await bind_role(session, user, "rbac_codes_a", ["tool:list", "agent:read"])
        await bind_role(session, user, "rbac_codes_b", ["agent:read", "agent:list"])
        loaded = await _load_user(session, user.id)
        svc = RbacService(session)

        assert await svc.get_permission_codes(loaded) == [
            "agent:list",
            "agent:read",
            "tool:list",
        ]


@pytest.mark.asyncio
async def test_get_profile_contains_roles_permissions_and_menus(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "rbac_profile_user")
        await bind_role(
            session,
            user,
            "analyst",
            ["agent:list"],
            role_name="分析师",
        )
        loaded = await _load_user(session, user.id)
        svc = RbacService(session)

        profile = await svc.get_profile(loaded)
        assert profile.user_id == loaded.id
        assert profile.username == "rbac_profile_user"
        assert profile.is_superuser is False
        assert [(role.code, role.name) for role in profile.roles] == [
            ("analyst", "分析师")
        ]
        assert profile.permissions == ["agent:list"]
        assert len(profile.menus) == len(MENU_CATALOG)
        menus = {menu.key: menu for menu in profile.menus}
        assert menus["agents"].allowed is True
        assert menus["tools"].allowed is False
