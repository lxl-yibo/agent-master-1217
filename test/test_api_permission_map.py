import re

import pytest
from fastapi.routing import APIRoute

from src.core.permission_catalog import get_builtin_permission_codes
from src.main import app

# PRD §4.3.3 全量接口权限映射（None 表示公开 / 仅需登录）
EXPECTED_PERMISSION_MAP: dict[tuple[str, str], str | None] = {
    # Agent
    ("POST", "/api/v1/agents"): "agent:create",
    ("GET", "/api/v1/agents"): "agent:list",
    ("GET", "/api/v1/agents/{agent_id}"): "agent:read",
    ("PUT", "/api/v1/agents/{agent_id}"): "agent:update",
    ("DELETE", "/api/v1/agents/{agent_id}"): "agent:delete",
    ("POST", "/api/v1/agents/{agent_id}/start"): "agent:start",
    ("POST", "/api/v1/agents/{agent_id}/stop"): "agent:stop",
    ("POST", "/api/v1/agents/{agent_id}/publish"): "agent:publish",
    ("GET", "/api/v1/agents/{agent_id}/versions"): "agent:read",
    ("POST", "/api/v1/agents/{agent_id}/rollback"): "agent:rollback",
    # Provider
    ("POST", "/api/v1/providers"): "provider:create",
    ("GET", "/api/v1/providers"): "provider:list",
    ("GET", "/api/v1/providers/{provider_id}"): "provider:read",
    ("PUT", "/api/v1/providers/{provider_id}"): "provider:update",
    ("DELETE", "/api/v1/providers/{provider_id}"): "provider:delete",
    ("POST", "/api/v1/providers/{provider_id}/test"): "provider:test",
    # Model
    ("POST", "/api/v1/models"): "model:create",
    ("GET", "/api/v1/models"): "model:list",
    ("GET", "/api/v1/models/{model_id}"): "model:read",
    ("PUT", "/api/v1/models/{model_id}"): "model:update",
    ("DELETE", "/api/v1/models/{model_id}"): "model:delete",
    # Prompt
    ("POST", "/api/v1/prompts"): "prompt:create",
    ("GET", "/api/v1/prompts"): "prompt:list",
    ("GET", "/api/v1/prompts/{prompt_id}"): "prompt:read",
    ("PUT", "/api/v1/prompts/{prompt_id}"): "prompt:update",
    ("DELETE", "/api/v1/prompts/{prompt_id}"): "prompt:delete",
    ("POST", "/api/v1/prompts/{prompt_id}/publish"): "prompt:publish",
    ("GET", "/api/v1/prompts/{prompt_id}/versions"): "prompt:read",
    ("POST", "/api/v1/prompts/{prompt_id}/rollback"): "prompt:rollback",
    # Knowledge
    ("POST", "/api/v1/knowledge-bases"): "knowledge:create",
    ("GET", "/api/v1/knowledge-bases"): "knowledge:list",
    ("GET", "/api/v1/knowledge-bases/{kb_id}"): "knowledge:read",
    ("PUT", "/api/v1/knowledge-bases/{kb_id}"): "knowledge:update",
    ("PUT", "/api/v1/knowledge-bases/{kb_id}/config"): "knowledge:config",
    ("DELETE", "/api/v1/knowledge-bases/{kb_id}"): "knowledge:delete",
    ("POST", "/api/v1/knowledge-bases/{kb_id}/documents"): "knowledge:doc_upload",
    ("GET", "/api/v1/knowledge-bases/{kb_id}/documents"): "knowledge:read",
    ("DELETE", "/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}"): "knowledge:doc_delete",
    ("POST", "/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/retry"): "knowledge:doc_retry",
    ("GET", "/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/segments"): "knowledge:read",
    ("GET", "/api/v1/knowledge-bases/{kb_id}/segments"): "knowledge:read",
    ("PUT", "/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}"): "knowledge:segment_update",
    ("DELETE", "/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}"): "knowledge:segment_delete",
    ("POST", "/api/v1/knowledge-bases/{kb_id}/retrieval-test"): "knowledge:retrieval_test",
    # Tool
    ("POST", "/api/v1/tools"): "tool:create",
    ("GET", "/api/v1/tools"): "tool:list",
    ("GET", "/api/v1/tools/{tool_id}"): "tool:read",
    ("PUT", "/api/v1/tools/{tool_id}"): "tool:update",
    ("DELETE", "/api/v1/tools/{tool_id}"): "tool:delete",
    ("POST", "/api/v1/tools/{tool_id}/enable"): "tool:enable",
    ("POST", "/api/v1/tools/{tool_id}/disable"): "tool:disable",
    ("POST", "/api/v1/tools/{tool_id}/test"): "tool:test",
    # User
    ("POST", "/api/v1/users"): "user:create",
    ("GET", "/api/v1/users/search"): "user:list",
    ("GET", "/api/v1/users/me"): None,
    ("GET", "/api/v1/users/{user_id}"): "user:read",
    ("GET", "/api/v1/users"): "user:list",
    ("PUT", "/api/v1/users/{user_id}/roles"): "user:assign_role",
    ("GET", "/api/v1/users/{user_id}/roles"): "user:read",
    ("DELETE", "/api/v1/users/{user_id}"): "user:delete",
    # Role
    ("GET", "/api/v1/roles/search"): "role:list",
    ("POST", "/api/v1/roles"): "role:create",
    ("GET", "/api/v1/roles/{role_id}"): "role:read",
    ("GET", "/api/v1/roles/"): "role:list",
    ("PUT", "/api/v1/roles/{role_id}"): "role:update",
    ("DELETE", "/api/v1/roles/{role_id}"): "role:delete",
    ("PUT", "/api/v1/roles/{role_id}/permissions"): "role:assign_permission",
    # Permission
    ("GET", "/api/v1/permissions/search"): "permission:list",
    ("GET", "/api/v1/permissions/{permission_id}"): "permission:read",
    ("GET", "/api/v1/permissions/"): "permission:list",
    ("POST", "/api/v1/permissions"): "permission:create",
    ("PUT", "/api/v1/permissions/{permission_id}"): "permission:update",
    ("DELETE", "/api/v1/permissions/{permission_id}"): "permission:delete",
    # Assistant
    ("GET", "/api/v1/assistant/models"): "assistant:chat",
    ("POST", "/api/v1/assistant/chat"): "assistant:chat",
    # Auth / Captcha / Health（公开或自服务）
    ("POST", "/api/v1/auth/login"): None,
    ("POST", "/api/v1/auth/logout"): None,
    ("GET", "/api/v1/auth/me"): None,
    ("GET", "/api/v1/captcha"): None,
    ("POST", "/api/v1/captcha"): None,
    # RBAC 自服务（仅需登录，自查授权信息）
    ("GET", "/api/v1/rbac/me"): None,
    ("POST", "/api/v1/rbac/check"): None,
    ("GET", "/api/v1/rbac/menus"): None,
    ("GET", "/health"): None,
}


def _discover_routes() -> dict[tuple[str, str], list[str]]:
    discovered: dict[tuple[str, str], list[str]] = {}
    for route in app.routes:
        if not isinstance(route, APIRoute):
            continue
        codes: list[str] = []
        for dep in route.dependant.dependencies:
            code = getattr(dep.call, "required_permission", None)
            if code is not None:
                codes.append(code)
        for method in route.methods:
            discovered[(method, route.path)] = codes
    return discovered


def test_route_permission_map_matches_prd():
    discovered = _discover_routes()
    builtin = get_builtin_permission_codes()

    assert set(discovered.keys()) == set(EXPECTED_PERMISSION_MAP.keys()), (
        set(discovered.keys()) ^ set(EXPECTED_PERMISSION_MAP.keys())
    )

    for key, expected_code in EXPECTED_PERMISSION_MAP.items():
        actual_codes = discovered[key]
        if expected_code is None:
            assert actual_codes == [], f"{key} 不应声明权限码，实际 {actual_codes}"
        else:
            assert actual_codes == [expected_code], f"{key} 期望 {expected_code}，实际 {actual_codes}"
            assert expected_code in builtin, f"{expected_code} 不在权限目录中"


@pytest.mark.asyncio
async def test_all_protected_routes_return_401_without_token(rbac_env):
    discovered = _discover_routes()
    protected = [
        (method, path)
        for (method, path), codes in discovered.items()
        if codes
    ]
    assert protected, "未发现任何受保护路由"

    for method, path in protected:
        url = re.sub(r"\{[^}]+\}", "1", path)
        resp = await rbac_env.client.request(method, url)
        assert resp.status_code == 401, f"{method} {path} 返回 {resp.status_code}: {resp.text}"
        assert resp.json()["code"] == 401, f"{method} {path} 响应体 {resp.text}"


@pytest.mark.asyncio
async def test_public_routes_accessible_without_token(rbac_env):
    health = await rbac_env.client.get("/health")
    assert health.status_code == 200

    captcha_get = await rbac_env.client.get("/api/v1/captcha")
    assert captcha_get.status_code == 200
    assert captcha_get.json()["code"] == 200

    captcha_post = await rbac_env.client.post(
        "/api/v1/captcha", json={"key": "not-exist", "code": "ABCD"}
    )
    assert captcha_post.status_code == 200
    assert captcha_post.json()["code"] != 401

    login = await rbac_env.client.post(
        "/api/v1/auth/login",
        json={
            "username": "x",
            "password": "x",
            "captcha_key": "not-exist",
            "captcha_code": "ABCD",
        },
    )
    assert login.status_code == 200
    assert login.json()["code"] == 10001
