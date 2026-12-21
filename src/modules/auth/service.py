from datetime import datetime

from loguru import logger
from redis.asyncio.client import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.exceptions import BizException
from src.core.permissions import collect_user_permission_codes
from src.modules.auth.schema import LoginRequest, MeResponse, RoleBrief, TokenResponse
from src.modules.captcha.schema import CaptchaVerifyRequest
from src.modules.captcha.service import CaptchaService
from src.modules.permission.model import Permission
from src.modules.user.model import User
from src.modules.user.repository import UserRepository
from src.utils.jwt_utils import (
    encode_jwt,
    get_token_remaining_seconds,
    jti_blacklist_key,
)
from src.utils.password_utils import verify_password


# 未来推荐，每个svc 注入 db: AsyncSession 和 redis: Redis

class AuthService:
    def __init__(self, db: AsyncSession, redis: Redis):
        self.db = db
        self.redis = redis
        self.captcha_svc = CaptchaService(redis)
        self.user_repo = UserRepository(db)

    async def login(self, data: LoginRequest) -> TokenResponse:
        # 1. 校验验证码
        captcha_verify_req = CaptchaVerifyRequest(
            key=data.captcha_key,
            code=data.captcha_code,
        )
        await self.captcha_svc.verify_captcha(captcha_verify_req)

        # 2. 走到这里说明校验通过。 查询用户信息
        user = await self.user_repo.get_by_username(data.username)
        if not user:
            raise BizException(code=10002, message="用户不存在")

        if not user.is_active:
            raise BizException(code=10004, message="用户已被禁用")

        # 3. 校验密码.
        if not verify_password(data.password, user.hashed_password):
            raise BizException(code=10003, message="密码错误")
        # 4. 更新最后一次登录时间
        user.last_login = datetime.now()
        await self.user_repo.update(user)

        # 5. 生成token: 强制必须 sub 是str；jti/iat/exp 由 encode_jwt 自动写入
        payload = {"sub": str(user.id), "username": user.username, "email": user.email}

        token = encode_jwt(payload)
        logger.info(f"用户登录成功: user_id={user.id}")

        return TokenResponse(access_token=token)

    async def logout(self, payload: dict, redis: Redis | None = None) -> bool:
        """将令牌 jti 写入 Redis 黑名单（TTL=剩余有效期）。

        - 无 jti 的旧令牌或剩余有效期 <= 0：不写黑名单，直接返回成功；
        - jti 已在黑名单中：幂等返回成功，不延长原 TTL。
        """
        client = redis if redis is not None else self.redis
        jti = payload.get("jti")
        if not jti:
            return True

        remaining_seconds = get_token_remaining_seconds(payload)
        if remaining_seconds <= 0:
            return True

        key = jti_blacklist_key(str(jti))
        await client.set(key, "1", ex=remaining_seconds, nx=True)
        return True

    async def get_me(self, user: User) -> MeResponse:
        """组装当前用户信息与权限码列表。"""
        roles = [
            RoleBrief(id=role.id, code=role.code, name=role.name)
            for role in user.roles
        ]

        if user.is_superuser:
            # 超管返回数据库中的全部权限码（含内置与自定义），去重排序
            result = await self.db.execute(
                select(Permission.code).distinct().order_by(Permission.code)
            )
            permission_codes = list(result.scalars().all())
        else:
            permission_codes = sorted(collect_user_permission_codes(user))

        return MeResponse(
            id=user.id,
            username=user.username,
            email=user.email,
            is_active=user.is_active,
            is_superuser=user.is_superuser,
            roles=roles,
            permissions=permission_codes,
        )
