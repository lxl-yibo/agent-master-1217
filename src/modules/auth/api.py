from fastapi import APIRouter, Depends
from redis.asyncio.client import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.base_schema import ResponseSchema
from src.core.deps import (
    get_current_token_payload,
    get_current_user,
    get_logout_current_user,
)
from src.infra.database import get_db
from src.infra.redis_cache import get_redis_client
from src.modules.auth.schema import LoginRequest, MeResponse, TokenResponse
from src.modules.auth.service import AuthService
from src.modules.user.model import User


router = APIRouter(prefix="/auth", tags=["Auth"])


# 依赖注入 AuthService
def get_auth_service(db: AsyncSession = Depends(get_db),
        redis: Redis = Depends(get_redis_client)) -> AuthService:
    return AuthService(db, redis)


@router.post("/login", response_model=ResponseSchema[TokenResponse], summary="用户登录")
async def login(
    data: LoginRequest,
    svc: AuthService = Depends(get_auth_service),
):
    resp = await svc.login(data)
    return ResponseSchema(data=resp)


@router.post("/logout", response_model=ResponseSchema[bool], summary="退出登录")
async def logout(
    _current_user: User = Depends(get_logout_current_user),
    payload: dict = Depends(get_current_token_payload),
    redis: Redis = Depends(get_redis_client),
    svc: AuthService = Depends(get_auth_service),
):
    """登出：将当前令牌 jti 加入黑名单，重复登出幂等成功。"""
    result = await svc.logout(payload, redis)
    return ResponseSchema(data=result)


@router.get("/me", response_model=ResponseSchema[MeResponse], summary="获取当前用户信息与权限")
async def get_me(
    current_user: User = Depends(get_current_user),
    svc: AuthService = Depends(get_auth_service),
):
    data = await svc.get_me(current_user)
    return ResponseSchema(data=data)
