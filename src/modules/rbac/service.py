"""RBAC 授权模块服务层。

业务层不感知 HTTP 细节，只负责：收集用户有效权限码、判定操作权限、
计算菜单访问权限与组装授权画像。权限变更即时生效，不使用跨请求缓存。
"""

from sqlalchemy.ext.asyncio import AsyncSession

from src.modules.rbac.model import MENU_CATALOG
from src.modules.rbac.repository import RbacRepository
from src.modules.rbac.schema import (
    MenuAccess,
    PermissionCheckItem,
    PermissionCheckResponse,
    RbacProfileResponse,
    RoleBrief,
)
from src.modules.user.model import User


def collect_user_permission_codes(user: User) -> set[str]:
    """合并用户所有角色的权限码（并集去重）。

    依赖调用方已预加载 user.roles 与 role.permissions。
    """
    codes: set[str] = set()
    for role in user.roles or []:
        for permission in role.permissions or []:
            if permission.code:
                codes.add(permission.code)
    return codes


def has_permission(user: User, code: str) -> bool:
    """判断用户是否具备指定权限码：超管直接放行，普通用户精确匹配。"""
    if user.is_superuser:
        return True
    return code in collect_user_permission_codes(user)


class RbacService:
    """RBAC 授权服务。"""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = RbacRepository(db)

    async def get_permission_codes(self, user: User) -> list[str]:
        """返回用户有效权限码列表：超管取数据库全量权限码，普通用户取角色并集。"""
        if user.is_superuser:
            return await self.repo.get_all_permission_codes()
        return sorted(collect_user_permission_codes(user))

    def get_menu_accesses(self, user: User) -> list[MenuAccess]:
        """按菜单目录计算当前用户的菜单访问权限。"""
        permission_codes = collect_user_permission_codes(user)
        return [
            MenuAccess(
                key=menu.key,
                title=menu.title,
                path=menu.path,
                group=menu.group,
                required_permission=menu.required_permission,
                allowed=(
                    user.is_superuser
                    or menu.required_permission is None
                    or menu.required_permission in permission_codes
                ),
            )
            for menu in MENU_CATALOG
        ]

    def check_permissions(
        self,
        user: User,
        codes: list[str],
        require_all: bool = True,
    ) -> PermissionCheckResponse:
        """校验用户对一组操作权限码的访问能力（超管全部放行）。"""
        unique_codes = list(dict.fromkeys(codes))
        effective_codes = collect_user_permission_codes(user)
        results = [
            PermissionCheckItem(
                code=code,
                allowed=user.is_superuser or code in effective_codes,
            )
            for code in unique_codes
        ]
        allowed_flags = [item.allowed for item in results]
        allowed = (
            all(allowed_flags) if require_all else any(allowed_flags)
        )
        return PermissionCheckResponse(
            allowed=allowed,
            is_superuser=user.is_superuser,
            require_all=require_all,
            results=results,
        )

    async def get_profile(self, user: User) -> RbacProfileResponse:
        """组装当前用户授权画像（角色、权限码、菜单访问权限）。"""
        permissions = await self.get_permission_codes(user)
        roles = [
            RoleBrief(id=role.id, code=role.code, name=role.name)
            for role in user.roles or []
        ]
        return RbacProfileResponse(
            user_id=user.id,
            username=user.username,
            is_superuser=user.is_superuser,
            roles=roles,
            permissions=permissions,
            menus=self.get_menu_accesses(user),
        )
