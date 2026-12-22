import pytest
from sqlalchemy import func, insert as sa_insert, select

import init_data
from src.core.permission_catalog import (
    OPERATOR_READONLY_PERMISSIONS,
    PERMISSION_CATALOG,
    get_builtin_permission_codes,
)
from src.modules.permission.model import Permission
from src.modules.role.model import Role, role_permissions, user_roles
from src.modules.user.model import User

OLD_PERM_CODES = [
    "user:list",
    "user:create",
    "user:update",
    "user:delete",
    "role:list",
    "role:assign",
    "permission:list",
    "agent:*",
    "model:*",
    "prompt:*",
    "knowledge:*",
    "tool:*",
]


async def _count(session, model, *conditions) -> int:
    stmt = select(func.count()).select_from(model)
    for cond in conditions:
        stmt = stmt.where(cond)
    return (await session.execute(stmt)).scalar_one()


async def _role_permission_codes(session, role_id: int) -> set[str]:
    rows = await session.execute(
        select(Permission.code)
        .join(role_permissions, role_permissions.c.permission_id == Permission.id)
        .where(role_permissions.c.role_id == role_id)
    )
    return set(rows.scalars().all())


@pytest.mark.asyncio
async def test_sync_from_old_12_permissions_is_idempotent(rbac_env):
    async with rbac_env.session_factory() as session:
        old_perms = {}
        for code in OLD_PERM_CODES:
            perm = Permission(code=code, name=f"旧-{code}", description="old")
            session.add(perm)
            old_perms[code] = perm
        admin_role = Role(code="admin", name="管理员", description="旧描述")
        operator_role = Role(code="operator", name="运营人员", description="旧描述")
        legacy_custom = Role(code="legacy_custom", name="旧自定义角色", description="")
        session.add_all([admin_role, operator_role, legacy_custom])
        await session.flush()

        # 旧数据：admin 绑定全部 12 项；operator 绑定 user:list；自定义角色绑定废弃 agent:* 与保留的 user:list
        await session.execute(
            sa_insert(role_permissions),
            [
                {"role_id": admin_role.id, "permission_id": perm.id}
                for perm in old_perms.values()
            ]
            + [
                {
                    "role_id": operator_role.id,
                    "permission_id": old_perms["user:list"].id,
                },
                {
                    "role_id": legacy_custom.id,
                    "permission_id": old_perms["agent:*"].id,
                },
                {
                    "role_id": legacy_custom.id,
                    "permission_id": old_perms["user:list"].id,
                },
            ],
        )
        await session.commit()

        admin_role_id = admin_role.id
        operator_role_id = operator_role.id
        custom_role_id = legacy_custom.id

        # 第一次同步
        await init_data.sync_permissions_and_roles(session)
        await session.commit()

        # 第二次同步（幂等）
        await init_data.sync_permissions_and_roles(session)
        await session.commit()

        builtin = get_builtin_permission_codes()
        all_codes = set(
            (await session.execute(select(Permission.code))).scalars().all()
        )
        assert all_codes == builtin
        assert len(builtin) == 70
        assert await _count(session, Permission) == 70
        assert all(c not in all_codes for c in ("agent:*", "model:*", "prompt:*", "knowledge:*", "tool:*", "user:update", "role:assign"))

        # admin 绑定 70 项，operator 绑定 18 项只读
        admin_codes = await _role_permission_codes(session, admin_role_id)
        operator_codes = await _role_permission_codes(session, operator_role_id)
        assert admin_codes == builtin
        assert len(admin_codes) == 70
        assert operator_codes == OPERATOR_READONLY_PERMISSIONS
        assert len(operator_codes) == 18

        # 自定义角色不被覆盖：保留 user:list，废弃 agent:* 关联被清理
        custom_codes = await _role_permission_codes(session, custom_role_id)
        assert custom_codes == {"user:list"}
        assert await session.get(Role, custom_role_id) is not None

        # 不重复创建角色 / admin 用户
        assert await _count(session, Role) == 3
        assert await _count(session, User) == 1
        admin_user = (
            await session.execute(select(User).where(User.username == "admin"))
        ).scalar_one()
        assert admin_user.is_superuser is True
        admin_links = (
            await session.execute(
                select(user_roles.c.role_id).where(
                    user_roles.c.user_id == admin_user.id
                )
            )
        ).scalars().all()
        assert list(admin_links) == [admin_role_id]
        assert await _count(session, user_roles) == 1
        assert (
            await _count(
                session,
                role_permissions,
                role_permissions.c.role_id == admin_role_id,
            )
            == 70
        )
        assert (
            await _count(
                session,
                role_permissions,
                role_permissions.c.role_id == operator_role_id,
            )
            == 18
        )

        # upsert 会以目录为准更新 name/description
        agent_list = (
            await session.execute(
                select(Permission).where(Permission.code == "agent:list")
            )
        ).scalar_one()
        agent_list.name = "被手工修改"
        agent_list.description = "被手工修改"
        await session.commit()

        await init_data.sync_permissions_and_roles(session)
        await session.commit()
        expected_def = next(p for p in PERMISSION_CATALOG if p.code == "agent:list")
        refreshed = (
            await session.execute(
                select(Permission).where(Permission.code == "agent:list")
            )
        ).scalar_one()
        assert refreshed.name == expected_def.name
        assert refreshed.description == expected_def.description
        assert await _count(session, Permission) == 70
        assert await _count(session, Role) == 3
        assert await _count(session, User) == 1


@pytest.mark.asyncio
async def test_sync_preserves_custom_role_and_custom_permission_and_existing_admin(rbac_env):
    async with rbac_env.session_factory() as session:
        custom_perm = Permission(
            code="report:view", name="自定义权限", description="custom"
        )
        custom_role = Role(code="analyst", name="分析师", description="custom role")
        existing_admin = User(
            username="admin",
            email="existing-admin@example.com",
            hashed_password="not-used",
            is_superuser=True,
            is_active=True,
        )
        session.add_all([custom_perm, custom_role, existing_admin])
        await session.flush()
        await session.execute(
            sa_insert(role_permissions).values(
                role_id=custom_role.id, permission_id=custom_perm.id
            )
        )
        await session.execute(
            sa_insert(user_roles).values(
                user_id=existing_admin.id, role_id=custom_role.id
            )
        )
        await session.commit()
        custom_role_id = custom_role.id
        existing_admin_id = existing_admin.id

        await init_data.sync_permissions_and_roles(session)
        await session.commit()

        # 自定义权限保留，总权限数 = 70 + 1
        assert await _count(session, Permission) == 71
        assert await session.get(Permission, custom_perm.id) is not None
        assert await _role_permission_codes(session, custom_role_id) == {"report:view"}

        # 已存在的 admin 用户不被重复创建，也不改动其邮箱/密码；
        # 自定义角色关联保留，同时确保绑定 admin 角色
        assert await _count(session, User) == 1
        admin_user = await session.get(User, existing_admin_id)
        assert admin_user.email == "existing-admin@example.com"
        assert admin_user.hashed_password == "not-used"
        user_role_codes = set(
            (
                await session.execute(
                    select(Role.code)
                    .join(user_roles, user_roles.c.role_id == Role.id)
                    .where(user_roles.c.user_id == existing_admin_id)
                )
            )
            .scalars()
            .all()
        )
        assert user_role_codes == {"admin", "analyst"}
