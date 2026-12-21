from sqlalchemy.ext.asyncio import AsyncSession

from src.core.exceptions import BizException
from src.core.permission_catalog import BUILTIN_ROLE_CODES
from src.modules.permission.repository import PermissionRepository
from src.modules.role.model import Role
from src.modules.role.repository import RoleRepository
from src.modules.role.schema import RoleCreate, RoleUpdate


class RoleService:
    def __init__(self, db: AsyncSession):
        self.repo = RoleRepository(db)
        self.permission_repo = PermissionRepository(db)

    async def create_role(self, data: RoleCreate) -> Role:
        # 检查 code 是否已存在
        role = await self.repo.get_by_code(data.code)
        if role:
            raise BizException(code=400, message=f"角色编码 {data.code} 已存在")

        role = Role(**data.model_dump())
        role = await self.repo.create(role)
        return role

    async def get_role(self, role_id: int) -> Role:
        # 查不到抛异常
        role = await self.repo.get_by_id(role_id)
        if not role:
            raise BizException(code=404, message=f"角色 {role_id} 不存在")
        return role

    async def list_roles(self) -> list[Role]:
        roles = await self.repo.get_all()
        return list(roles)

    async def update_role(self, role_id: int, data: RoleUpdate) -> Role:
        # 查不到抛异常
        role = await self.get_role(role_id)
        role.name = data.name or role.name
        role.description = data.description or role.description
        role = await self.repo.update(role)
        return role

    async def delete_role(self, role_id: int) -> None:
        role = await self.get_role(role_id)
        # 内置角色 admin / operator 禁止删除，数据库无变更
        if role.code in BUILTIN_ROLE_CODES:
            raise BizException(code=400, message=f"内置角色 {role.code} 不可删除")
        # 显式清理关联表（不依赖 SQLite 外键级联）
        await self.repo.clear_user_roles(role_id)
        await self.repo.clear_role_permissions(role_id)
        await self.repo.delete_by_id(role_id)

    async def assign_permissions(self, role_id: int, permission_ids: list[int]) -> Role:
        # 1. 查找角色，不存在抛异常
        role = await self.get_role(role_id)
        # 2. 去重后批量查询 Permission 对象
        unique_ids = list(dict.fromkeys(permission_ids))
        permission_list = await self.permission_repo.get_by_ids(unique_ids)

        # 3. 校验：如果查到的数量 != 传入的数量，说明有无效 ID，整体失败不做部分成功
        if len(permission_list) != len(unique_ids):
            raise BizException(code=40003, message="有部分权限不存在")

        # 4. 直接替换角色的权限列表：role.permissions = permission_list
        role.permissions = permission_list

        # 5. flush + refresh
        await self.repo.update(role)
        # 6. 返回更新后的 role（会自动带上新的 permissions）
        return role

    async def search_page(self, offset: int,
                          limit: int,
                          keyword: str | None) -> tuple[list[Role], int]:
        return await self.repo.search_page(offset, limit, keyword)
