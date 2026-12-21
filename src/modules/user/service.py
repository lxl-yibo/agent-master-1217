from sqlalchemy.ext.asyncio import AsyncSession

from src.core.exceptions import BizException
from src.modules.role.repository import RoleRepository
from src.modules.user.model import User
from src.modules.user.repository import UserRepository
from src.modules.user.schema import UserCreate
from src.utils.password_utils import hash_password


class UserService:
    def __init__(self, db: AsyncSession):
        self.repo = UserRepository(db)
        self.role_repo = RoleRepository(db)

    async def create_user(self, data: UserCreate) -> User:
        if await self.repo.get_by_username(data.username):
            raise BizException(code=400, message="用户名已存在")
        if await self.repo.get_by_email(data.email):
            raise BizException(code=400, message="邮箱已存在")

        user = User(
            username=data.username,
            email=data.email,
            hashed_password=hash_password(data.password),  # 项目开发时用 bcrypt 等加密
        )
        return await self.repo.create(user)

    async def get_user(self, user_id: int) -> User:
        user = await self.repo.get_by_id(user_id)
        if not user:
            raise BizException(code=404, message="用户不存在")
        return user

    async def list_users(self, offset: int = 0, limit: int = 100) -> list[User]:
        return list(await self.repo.get_all(offset=offset, limit=limit))

    async def assign_roles(self, user_id: int, role_ids: list[int]) -> User:
        # 1. 查找用户，不存在抛异常
        user = await self.repo.get_by_id(user_id)
        if not user:
            raise BizException(code=30001, message="用户不存在")

        # 2. 去重后通过 RoleRepository.get_by_ids(role_ids) 批量查询角色
        unique_ids = list(dict.fromkeys(role_ids))
        role_list = await self.role_repo.get_by_ids(unique_ids)

        # 3. 校验数量是否匹配，存在无效 ID 时整体失败，不做部分成功
        if len(role_list) != len(unique_ids):
            raise BizException(code=30002, message="有部分角色不存在")

        # 4. user.roles = role_list（整体替换）
        user.roles = role_list
        # 5. flush + refresh
        await self.repo.update(user)
        # 6. 返回 user
        return user

    async def get_user_with_roles(self, user_id: int) -> User:
        # 和 get_user 一样，但返回的 User 对象会自动带上 roles
        return await self.get_user(user_id)

    async def search_page(self, offset: int,
                          limit: int,
                          keyword: str | None) -> tuple[list[User], int]:
        return await self.repo.search_page(offset, limit, keyword)

    async def delete_user(self, user_id: int, current_user_id: int | None = None) -> None:
        user = await self.repo.get_by_id(user_id)
        if not user:
            raise BizException(code=404, message="用户不存在")
        # 禁止删除当前登录用户自身
        if current_user_id is not None and current_user_id == user_id:
            raise BizException(code=400, message="不能删除当前登录用户")
        # 显式清理 user_roles 关联后删除用户
        await self.repo.clear_user_roles(user_id)
        await self.repo.delete_by_id(user_id)
