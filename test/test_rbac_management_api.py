import pytest

from test.rbac_helpers import auth_headers, create_permissions, create_user


@pytest.mark.asyncio
async def test_role_permission_user_management_success_paths(rbac_env):
    async with rbac_env.session_factory() as session:
        superuser = await create_user(session, "mgmt_super", is_superuser=True)
        perms = await create_permissions(session, ["agent:list", "agent:read"])
        await session.commit()
        perm_ids = [perms["agent:list"].id, perms["agent:read"].id]

    headers = auth_headers(superuser)

    # 创建角色
    create_role_resp = await rbac_env.client.post(
        "/api/v1/roles",
        json={"code": "mgmt_role", "name": "管理测试角色", "description": "desc"},
        headers=headers,
    )
    assert create_role_resp.status_code == 200
    body = create_role_resp.json()
    assert body["code"] == 200
    role_id = body["data"]["id"]
    assert body["data"]["code"] == "mgmt_role"

    # 更新角色
    update_role_resp = await rbac_env.client.put(
        f"/api/v1/roles/{role_id}",
        json={"name": "管理测试角色2"},
        headers=headers,
    )
    assert update_role_resp.status_code == 200
    assert update_role_resp.json()["data"]["name"] == "管理测试角色2"

    # 分配权限（响应包含刷新后的 permissions）
    assign_perm_resp = await rbac_env.client.put(
        f"/api/v1/roles/{role_id}/permissions",
        json={"permission_ids": perm_ids},
        headers=headers,
    )
    assert assign_perm_resp.status_code == 200
    assign_perm_body = assign_perm_resp.json()
    assert assign_perm_body["code"] == 200
    assert {p["code"] for p in assign_perm_body["data"]["permissions"]} == {
        "agent:list",
        "agent:read",
    }

    # 获取角色详情与列表
    role_detail = await rbac_env.client.get(f"/api/v1/roles/{role_id}", headers=headers)
    assert role_detail.status_code == 200
    assert len(role_detail.json()["data"]["permissions"]) == 2

    # 创建用户并分配角色（响应包含刷新后的 roles）
    create_user_resp = await rbac_env.client.post(
        "/api/v1/users",
        json={
            "username": "mgmt_user",
            "email": "mgmt_user@example.com",
            "password": "123456",
        },
        headers=headers,
    )
    assert create_user_resp.status_code == 200
    user_id = create_user_resp.json()["data"]["id"]

    assign_role_resp = await rbac_env.client.put(
        f"/api/v1/users/{user_id}/roles",
        json={"role_ids": [role_id]},
        headers=headers,
    )
    assert assign_role_resp.status_code == 200
    assign_role_body = assign_role_resp.json()
    assert assign_role_body["code"] == 200
    assert [r["code"] for r in assign_role_body["data"]["roles"]] == ["mgmt_role"]

    user_roles_resp = await rbac_env.client.get(
        f"/api/v1/users/{user_id}/roles", headers=headers
    )
    assert user_roles_resp.status_code == 200
    assert [r["code"] for r in user_roles_resp.json()["data"]] == ["mgmt_role"]

    # 权限管理：创建/更新/列表自定义权限
    perm_create_resp = await rbac_env.client.post(
        "/api/v1/permissions",
        json={"code": "custom:mgmt", "name": "自定义管理权限", "description": "d"},
        headers=headers,
    )
    assert perm_create_resp.status_code == 200
    custom_perm_id = perm_create_resp.json()["data"]["id"]

    perm_update_resp = await rbac_env.client.put(
        f"/api/v1/permissions/{custom_perm_id}",
        json={"name": "自定义管理权限2", "description": "d2"},
        headers=headers,
    )
    assert perm_update_resp.status_code == 200
    assert perm_update_resp.json()["data"]["name"] == "自定义管理权限2"

    perm_list_resp = await rbac_env.client.get(
        "/api/v1/permissions/", headers=headers
    )
    assert perm_list_resp.status_code == 200
    assert any(p["code"] == "custom:mgmt" for p in perm_list_resp.json()["data"])
