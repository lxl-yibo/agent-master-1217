"""RBAC 子包仓储层单元测试。"""

import pytest

from src.modules.rbac.repository import RbacRepository
from test.rbac_helpers import bind_role, create_permissions, create_user


@pytest.mark.asyncio
async def test_get_user_with_access_preloads_roles_and_permissions(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "rbac_repo_load")
        await bind_role(session, user, "rbac_repo_role", ["agent:list"])
        repo = RbacRepository(session)

        loaded = await repo.get_user_with_access(user.id)
        assert loaded is not None
        assert [role.code for role in loaded.roles] == ["rbac_repo_role"]
        assert [perm.code for perm in loaded.roles[0].permissions] == ["agent:list"]
        assert await repo.get_user_with_access(999999) is None


@pytest.mark.asyncio
async def test_get_permission_codes_for_user_distinct_and_sorted(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "rbac_repo_codes")
        await bind_role(session, user, "rbac_repo_a", ["agent:read", "agent:list"])
        await bind_role(session, user, "rbac_repo_b", ["agent:list", "model:list"])
        repo = RbacRepository(session)

        assert await repo.get_permission_codes_for_user(user.id) == [
            "agent:list",
            "agent:read",
            "model:list",
        ]
        assert await repo.get_permission_codes_for_user(999999) == []


@pytest.mark.asyncio
async def test_get_all_permission_codes_sorted_and_distinct(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        await create_permissions(session, ["z:perm", "a:perm", "m:perm"])
        await session.commit()
        repo = RbacRepository(session)

        assert await repo.get_all_permission_codes() == ["a:perm", "m:perm", "z:perm"]


@pytest.mark.asyncio
async def test_get_role_codes_for_user_sorted(rbac_env) -> None:
    async with rbac_env.session_factory() as session:
        user = await create_user(session, "rbac_repo_roles")
        await bind_role(session, user, "z_role")
        await bind_role(session, user, "a_role")
        repo = RbacRepository(session)

        assert await repo.get_role_codes_for_user(user.id) == ["a_role", "z_role"]
        assert await repo.get_role_codes_for_user(999999) == []
