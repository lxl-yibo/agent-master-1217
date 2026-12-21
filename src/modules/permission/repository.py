from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.base_repository import BaseRepository
from src.modules.permission.model import Permission
from src.modules.role.model import role_permissions


class PermissionRepository(BaseRepository[Permission]):
    SEARCH_FIELDS = ["code", "name"]

    def __init__(self, db: AsyncSession) -> None:
        super().__init__(Permission, db)

    # 按照权限码查找权限功能
    async def get_by_code(self, code: str) -> Permission | None:
        return await self.db.scalar(select(Permission).where(Permission.code == code))

    async def get_by_ids(self, ids: list[int]) -> list[Permission]:
        result = await self.db.scalars(select(Permission).where(Permission.id.in_(ids)))
        return list(result.all())

    async def clear_role_permissions(self, permission_id: int) -> None:
        """显式清理该权限在 role_permissions 中的关联记录。"""
        await self.db.execute(
            delete(role_permissions).where(role_permissions.c.permission_id == permission_id)
        )

    async def search_page(self, offset: int,
                          limit: int,
                          keyword: str | None) -> tuple[list[Permission], int]:
        return await self.get_page(offset, limit, keyword, self.SEARCH_FIELDS)
