"""RBAC 授权模块仓储层：封装授权判定所需的数据查询。"""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from src.modules.permission.model import Permission
from src.modules.rbac.model import role_permissions, user_roles
from src.modules.role.model import Role
from src.modules.user.model import User


class RbacRepository:
    """授权数据访问：用户-角色-权限关系查询。"""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get_user_with_access(self, user_id: int) -> User | None:
        """按用户 ID 查询用户并预加载 roles → permissions（授权判定数据源）。"""
        stmt = (
            select(User)
            .options(selectinload(User.roles).selectinload(Role.permissions))
            .where(User.id == user_id)
        )
        return (await self.db.scalars(stmt)).first()

    async def get_permission_codes_for_user(self, user_id: int) -> list[str]:
        """查询用户通过角色获得的全部权限码（去重、按权限码排序）。"""
        stmt = (
            select(Permission.code)
            .distinct()
            .join(
                role_permissions,
                role_permissions.c.permission_id == Permission.id,
            )
            .join(
                user_roles,
                user_roles.c.role_id == role_permissions.c.role_id,
            )
            .where(user_roles.c.user_id == user_id)
            .order_by(Permission.code)
        )
        return list((await self.db.scalars(stmt)).all())

    async def get_all_permission_codes(self) -> list[str]:
        """查询数据库中全部权限码（去重、排序），供超级管理员使用。"""
        stmt = select(Permission.code).distinct().order_by(Permission.code)
        return list((await self.db.scalars(stmt)).all())

    async def get_role_codes_for_user(self, user_id: int) -> list[str]:
        """查询用户绑定的角色编码（排序）。"""
        stmt = (
            select(Role.code)
            .join(user_roles, user_roles.c.role_id == Role.id)
            .where(user_roles.c.user_id == user_id)
            .order_by(Role.code)
        )
        return list((await self.db.scalars(stmt)).all())
