"""RBAC 授权依赖。

授权只在 FastAPI 依赖层实现，业务 Service/Repository 不感知鉴权；
每次请求从数据库读取用户 → 角色 → 权限，不使用跨请求缓存，保证权限变更即时生效。
"""

from collections.abc import Awaitable, Callable

from fastapi import Depends

from src.core.deps import get_current_user
from src.core.exceptions import (
    BizException,
    ERROR_CODE_403,
    ERROR_MSG_403,
)
from src.modules.user.model import User


def collect_user_permission_codes(user: User) -> set[str]:
    """合并用户所有角色的权限码（并集去重）。

    依赖调用方（get_current_user）已预加载 user.roles 与 role.permissions。
    """
    codes: set[str] = set()
    for role in user.roles or []:
        for permission in role.permissions or []:
            if permission.code:
                codes.add(permission.code)
    return codes


def require_permission(code: str) -> Callable[..., Awaitable[User]]:
    """权限校验依赖工厂。

    - 超级管理员（is_superuser=True）直接放行；
    - 普通用户按所有角色权限码并集精确匹配；
    - 不满足时抛出 HTTP 403，响应体 code=403、message="无权限执行该操作"。
    """

    async def permission_checker(
        current_user: User = Depends(get_current_user),
    ) -> User:
        if current_user.is_superuser:
            return current_user
        if code in collect_user_permission_codes(current_user):
            return current_user
        raise BizException(
            code=ERROR_CODE_403,
            message=ERROR_MSG_403,
            http_status=ERROR_CODE_403,
        )

    # 供测试/审计读取该路由声明的权限码
    setattr(permission_checker, "required_permission", code)
    return permission_checker
