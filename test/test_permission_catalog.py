from src.core.permission_catalog import (
    BUILTIN_ROLE_CODES,
    DEPRECATED_PERMISSION_CODES,
    OPERATOR_READONLY_PERMISSIONS,
    PERMISSION_CATALOG,
    get_builtin_permission_codes,
)


def test_catalog_has_70_unique_codes():
    codes = [item.code for item in PERMISSION_CATALOG]
    assert len(PERMISSION_CATALOG) == 70
    assert len(set(codes)) == 70
    assert all(item.name for item in PERMISSION_CATALOG)
    assert all(item.description for item in PERMISSION_CATALOG)


def test_catalog_group_counts_and_order():
    codes = [item.code for item in PERMISSION_CATALOG]
    assert codes[:9] == [
        "agent:list",
        "agent:read",
        "agent:create",
        "agent:update",
        "agent:delete",
        "agent:start",
        "agent:stop",
        "agent:publish",
        "agent:rollback",
    ]
    assert codes[9:15] == [
        "provider:list",
        "provider:read",
        "provider:create",
        "provider:update",
        "provider:delete",
        "provider:test",
    ]
    assert codes[-6:] == [
        "conversation:list",
        "analytics:view",
        "api_key:list",
        "audit:list",
        "alert:list",
        "system_setting:read",
    ]
    assert codes[-7] == "assistant:chat"
    assert "knowledge:retrieval_test" in codes
    assert "user:assign_role" in codes
    assert "role:assign_permission" in codes


def test_builtin_role_codes():
    assert BUILTIN_ROLE_CODES == {"admin", "operator"}


def test_operator_readonly_permissions_subset_and_count():
    builtin = get_builtin_permission_codes()
    assert len(OPERATOR_READONLY_PERMISSIONS) == 18
    assert OPERATOR_READONLY_PERMISSIONS <= builtin
    for code in ("agent:list", "agent:read", "permission:read", "role:read"):
        assert code in OPERATOR_READONLY_PERMISSIONS
    for write_code in ("agent:create", "agent:delete", "user:assign_role", "role:delete"):
        assert write_code not in OPERATOR_READONLY_PERMISSIONS


def test_deprecated_codes_disjoint_from_builtin():
    assert len(DEPRECATED_PERMISSION_CODES) == 7
    assert DEPRECATED_PERMISSION_CODES == {
        "agent:*",
        "model:*",
        "prompt:*",
        "knowledge:*",
        "tool:*",
        "user:update",
        "role:assign",
    }
    assert DEPRECATED_PERMISSION_CODES.isdisjoint(get_builtin_permission_codes())


def test_get_builtin_permission_codes_returns_fresh_set():
    first = get_builtin_permission_codes()
    first.add("custom:mutated")
    assert "custom:mutated" not in get_builtin_permission_codes()
