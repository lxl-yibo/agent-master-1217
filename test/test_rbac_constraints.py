import pytest
from sqlalchemy import func, insert as sa_insert, select

from test.rbac_helpers import auth_headers, bind_role, create_permissions, create_user
from src.modules.permission.model import Permission
from src.modules.role.model import Role, role_permissions, user_roles
from src.modules.user.model import User


async def _count(session, table, *conditions) -> int:
    stmt = select(func.count()).select_from(table)
    for cond in conditions:
        stmt = stmt.where(cond)
    return (await session.execute(stmt)).scalar_one()


@pytest.mark.asyncio
async def test_delete_builtin_roles_rejected_without_db_changes(rbac_env):
    async with rbac_env.session_factory() as session:
        superuser = await create_user(session, "constraint_super", is_superuser=True)
        admin_role = Role(code="admin", name="管理员", description="内置")
        operator_role = Role(code="operator", name="运营人员", description="内置")
        session.add_all([admin_role, operator_role])
        await session.commit()
        admin_id, operator_id = admin_role.id, operator_role.id
        roles_before = await _count(session, Role)

    headers = auth_headers(superuser)
    for role_id, code in ((admin_id, "admin"), (operator_id, "operator")):
        resp = await rbac_env.client.delete(f"/api/v1/roles/{role_id}", headers=headers)
        assert resp.status_code == 200
        body = resp.json()
        assert body["code"] != 200
        assert "不可删除" in body["message"]
        assert code in body["message"]

    async with rbac_env.session_factory() as session:
        assert await _count(session, Role) == roles_before
        assert await session.get(Role, admin_id) is not None
        assert await session.get(Role, operator_id) is not None


@pytest.mark.asyncio
async def test_delete_builtin_permission_rejected_custom_deleted_with_links(rbac_env):
    async with rbac_env.session_factory() as session:
        superuser = await create_user(session, "perm_constraint_super", is_superuser=True)
        perms = await create_permissions(session, ["agent:list", "custom:temp"])
        builtin_perm = perms["agent:list"]
        custom_perm = perms["custom:temp"]
        role = Role(code="perm_constraint_role", name="权限测试角色", description="")
        session.add(role)
        await session.flush()
        await session.execute(
            sa_insert(role_permissions),
            [
                {"role_id": role.id, "permission_id": builtin_perm.id},
                {"role_id": role.id, "permission_id": custom_perm.id},
            ],
        )
        await session.commit()
        builtin_id, custom_id = builtin_perm.id, custom_perm.id

    headers = auth_headers(superuser)

    rejected = await rbac_env.client.delete(
        f"/api/v1/permissions/{builtin_id}", headers=headers
    )
    assert rejected.status_code == 200
    assert rejected.json()["code"] != 200
    assert "不可删除" in rejected.json()["message"]

    async with rbac_env.session_factory() as session:
        assert await session.get(Permission, builtin_id) is not None
        assert (
            await _count(
                session,
                role_permissions,
                role_permissions.c.permission_id == builtin_id,
            )
            == 1
        )

    deleted = await rbac_env.client.delete(
        f"/api/v1/permissions/{custom_id}", headers=headers
    )
    assert deleted.status_code == 200
    assert deleted.json()["code"] == 200

    async with rbac_env.session_factory() as session:
        assert await session.get(Permission, custom_id) is None
        assert (
            await _count(
                session,
                role_permissions,
                role_permissions.c.permission_id == custom_id,
            )
            == 0
        )


@pytest.mark.asyncio
async def test_delete_self_rejected_and_delete_other_cleans_user_roles(rbac_env):
    async with rbac_env.session_factory() as session:
        superuser = await create_user(session, "self_delete_super", is_superuser=True)
        target = await create_user(session, "delete_target")
        await bind_role(session, target, "delete_target_role", ["agent:list"])
        target_id = target.id

    headers = auth_headers(superuser)

    self_resp = await rbac_env.client.delete(
        f"/api/v1/users/{superuser.id}", headers=headers
    )
    assert self_resp.status_code == 200
    assert self_resp.json()["code"] != 200
    assert "当前登录用户" in self_resp.json()["message"]

    async with rbac_env.session_factory() as session:
        assert await session.get(User, superuser.id) is not None

    other_resp = await rbac_env.client.delete(
        f"/api/v1/users/{target_id}", headers=headers
    )
    assert other_resp.status_code == 200
    assert other_resp.json()["code"] == 200

    async with rbac_env.session_factory() as session:
        assert await session.get(User, target_id) is None
        assert (
            await _count(session, user_roles, user_roles.c.user_id == target_id) == 0
        )


@pytest.mark.asyncio
async def test_delete_custom_role_cleans_user_roles_and_role_permissions(rbac_env):
    async with rbac_env.session_factory() as session:
        superuser = await create_user(session, "role_delete_super", is_superuser=True)
        member = await create_user(session, "role_delete_member")
        role = await bind_role(session, member, "custom_deletable", ["agent:list", "model:list"])
        role_id = role.id

    resp = await rbac_env.client.delete(
        f"/api/v1/roles/{role_id}", headers=auth_headers(superuser)
    )
    assert resp.status_code == 200
    assert resp.json()["code"] == 200

    async with rbac_env.session_factory() as session:
        assert await session.get(Role, role_id) is None
        assert (
            await _count(session, user_roles, user_roles.c.role_id == role_id) == 0
        )
        assert (
            await _count(
                session, role_permissions, role_permissions.c.role_id == role_id
            )
            == 0
        )


@pytest.mark.asyncio
async def test_duplicate_role_and_permission_code_rejected(rbac_env):
    async with rbac_env.session_factory() as session:
        superuser = await create_user(session, "dup_super", is_superuser=True)
        session.add(Role(code="dup_role", name="重复角色", description=""))
        session.add(Permission(code="dup:perm", name="重复权限", description=""))
        await session.commit()

    headers = auth_headers(superuser)
    role_resp = await rbac_env.client.post(
        "/api/v1/roles",
        json={"code": "dup_role", "name": "重复角色2"},
        headers=headers,
    )
    assert role_resp.status_code == 200
    assert role_resp.json()["code"] != 200
    assert "已存在" in role_resp.json()["message"]

    perm_resp = await rbac_env.client.post(
        "/api/v1/permissions",
        json={"code": "dup:perm", "name": "重复权限2"},
        headers=headers,
    )
    assert perm_resp.status_code == 200
    assert perm_resp.json()["code"] != 200
    assert "已存在" in perm_resp.json()["message"]


@pytest.mark.asyncio
async def test_assign_roles_with_invalid_id_no_partial_success(rbac_env):
    async with rbac_env.session_factory() as session:
        superuser = await create_user(session, "assign_role_super", is_superuser=True)
        target = await create_user(session, "assign_role_target")
        role = await bind_role(session, target, "assign_existing", ["agent:list"])
        target_id, role_id = target.id, role.id

    resp = await rbac_env.client.put(
        f"/api/v1/users/{target_id}/roles",
        json={"role_ids": [role_id, 999999]},
        headers=auth_headers(superuser),
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] != 200
    assert "不存在" in body["message"]

    async with rbac_env.session_factory() as session:
        rows = (
            await session.execute(
                select(user_roles.c.role_id).where(user_roles.c.user_id == target_id)
            )
        ).scalars().all()
        assert list(rows) == [role_id]


@pytest.mark.asyncio
async def test_assign_permissions_with_invalid_id_no_partial_success(rbac_env):
    async with rbac_env.session_factory() as session:
        superuser = await create_user(session, "assign_perm_super", is_superuser=True)
        perms = await create_permissions(session, ["agent:list", "agent:read"])
        role = Role(code="assign_perm_role", name="分配权限测试", description="")
        session.add(role)
        await session.flush()
        await session.execute(
            sa_insert(role_permissions).values(
                role_id=role.id, permission_id=perms["agent:list"].id
            )
        )
        await session.commit()
        role_id = role.id
        existing_perm_id = perms["agent:list"].id

    resp = await rbac_env.client.put(
        f"/api/v1/roles/{role_id}/permissions",
        json={"permission_ids": [perms["agent:read"].id, 999999]},
        headers=auth_headers(superuser),
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] != 200
    assert "不存在" in body["message"]

    async with rbac_env.session_factory() as session:
        rows = (
            await session.execute(
                select(role_permissions.c.permission_id).where(
                    role_permissions.c.role_id == role_id
                )
            )
        ).scalars().all()
        assert list(rows) == [existing_perm_id]
