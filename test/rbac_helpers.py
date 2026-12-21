"""RBAC 测试辅助函数（非测试用例模块）。"""

from collections.abc import Sequence

from sqlalchemy import insert as sa_insert
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.modules.permission.model import Permission
from src.modules.role.model import Role, role_permissions, user_roles
from src.modules.user.model import User
from src.utils.jwt_utils import encode_jwt
from src.utils.password_utils import hash_password


async def create_permissions(session: AsyncSession, codes: list[str] | set[str]) -> dict[str, Permission]:
    """按权限码查询或创建权限记录（不提交事务）。"""
    perms: dict[str, Permission] = {}
    for code in codes:
        perm = await session.scalar(select(Permission).where(Permission.code == code))
        if perm is None:
            perm = Permission(code=code, name=f"测试权限 {code}", description=f"test {code}")
            session.add(perm)
            await session.flush()
        perms[code] = perm
    return perms


async def create_user(
    session: AsyncSession,
    username: str,
    password: str = "123456",
    is_superuser: bool = False,
    is_active: bool = True,
) -> User:
    """创建测试用户并提交。"""
    user = User(
        username=username,
        email=f"{username}@example.com",
        hashed_password=hash_password(password),
        is_superuser=is_superuser,
        is_active=is_active,
    )
    session.add(user)
    await session.commit()
    return user


async def bind_role(
    session: AsyncSession,
    user: User,
    role_code: str,
    permission_codes: Sequence[str] | set[str] = (),
    role_name: str | None = None,
) -> Role:
    """为角色绑定权限码并将角色分配给用户，提交事务。"""
    perms = await create_permissions(session, list(permission_codes))
    role = await session.scalar(select(Role).where(Role.code == role_code))
    if role is None:
        role = Role(
            code=role_code,
            name=role_name or f"角色 {role_code}",
            description="test role",
        )
        session.add(role)
        await session.flush()
    for perm in perms.values():
        existing = await session.execute(
            select(role_permissions.c.role_id).where(
                role_permissions.c.role_id == role.id,
                role_permissions.c.permission_id == perm.id,
            )
        )
        if existing.first() is None:
            await session.execute(
                sa_insert(role_permissions).values(
                    role_id=role.id, permission_id=perm.id
                )
            )
    existing_link = await session.execute(
        select(user_roles.c.user_id).where(
            user_roles.c.user_id == user.id,
            user_roles.c.role_id == role.id,
        )
    )
    if existing_link.first() is None:
        await session.execute(
            sa_insert(user_roles).values(user_id=user.id, role_id=role.id)
        )
    await session.commit()
    return role


def make_token(user: User) -> str:
    """为测试用户签发 JWT（与登录签发载荷一致）。"""
    return encode_jwt(
        {"sub": str(user.id), "username": user.username, "email": user.email}
    )


def auth_headers(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(user)}"}
