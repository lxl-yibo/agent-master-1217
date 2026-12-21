from typing import NoReturn

from fastapi import Depends
from fastapi.params import Query
from redis.asyncio.client import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from src.core.exceptions import (
    BizException,
    ERROR_CODE_401,
    ERROR_MSG_401,
)
from src.infra.database import get_db
from src.infra.redis_cache import get_redis_client
from src.modules.role.model import Role
from src.modules.user.model import User
from src.utils.jwt_utils import jti_blacklist_key, oauth2_scheme, verify_jwt


# oauth2_scheme  是  fastapi 自带的功能，从 Authorization 头中提取 bearer 开头的 token
# 以后前端发送请求；
# GET xxx
# Authorization: Bearer <你的令牌>


def _raise_unauthorized(message: str = ERROR_MSG_401) -> NoReturn:
    """抛出统一的 HTTP 401 认证异常。"""
    raise BizException(
        code=ERROR_CODE_401,
        message=message,
        http_status=ERROR_CODE_401,
    )


def _decode_token(token: str | None) -> dict:
    """解码并校验 JWT；缺失、非法或过期均返回统一 401。"""
    if not token:
        _raise_unauthorized()
    try:
        return verify_jwt(token)
    except Exception:
        _raise_unauthorized()


def _extract_user_id(payload: dict) -> int:
    """从 payload 中提取用户 ID，非法则返回统一 401。"""
    try:
        return int(payload.get("sub"))
    except (TypeError, ValueError):
        _raise_unauthorized()


async def _load_user_with_permissions(db: AsyncSession, user_id: int) -> User | None:
    """按用户 ID 查询用户，并显式预加载 roles → permissions（避免异步懒加载）。"""
    stmt = (
        select(User)
        .options(selectinload(User.roles).selectinload(Role.permissions))
        .where(User.id == user_id)
    )
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


def _validate_user(user: User | None) -> User:
    """校验用户存在且处于启用状态。"""
    if user is None:
        _raise_unauthorized("用户不存在")
    if not user.is_active:
        _raise_unauthorized("账号已被禁用")
    return user


async def get_current_user(
    token: str | None = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis_client),
) -> User:
    """从 JWT token 中解析当前登录用户，用于保护接口。

    校验顺序：缺 token/解码失败 → jti 黑名单 → 用户不存在 → 账号禁用，
    全部返回 HTTP 401 统一信封。
    """
    payload = _decode_token(token)

    jti = payload.get("jti")
    if jti and await redis.exists(jti_blacklist_key(str(jti))):
        _raise_unauthorized()

    user_id = _extract_user_id(payload)
    user = await _load_user_with_permissions(db, user_id)
    return _validate_user(user)


async def get_current_token_payload(
    token: str | None = Depends(oauth2_scheme),
) -> dict:
    """返回解码后的 JWT payload（校验签名与过期）。"""
    return _decode_token(token)


async def get_logout_current_user(
    token: str | None = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """登出专用依赖：校验令牌与用户启用状态，但不因 jti 已在黑名单而拒绝。

    用于满足「重复登出仍返回成功且不延长黑名单 TTL」的幂等要求。
    """
    payload = _decode_token(token)
    user_id = _extract_user_id(payload)
    user = await _load_user_with_permissions(db, user_id)
    return _validate_user(user)


# api/v1/users?page=1&page_size=10&keyword=张三
# select * from users where name like '%张三%' limit 20,10
class PageParams:
    """通用分页参数，通过 Depends 注入到接口中"""

    def __init__(
        self,
        page: int = Query(1, ge=1, description="页码，从1开始"),
        page_size: int = Query(10, ge=1, le=100, description="每页条数"),
        keyword: str | None = Query(None, description="搜索关键词"),
    ):
        self.page = page
        self.page_size = page_size
        self.keyword = keyword

    # 动态计算 offset 值，用于 SQL 查询中的 LIMIT 子句
    @property
    def offset(self) -> int:
        """计算 SQL OFFSET"""
        return (self.page - 1) * self.page_size
