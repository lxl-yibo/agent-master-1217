from datetime import datetime, timedelta, timezone
import time
import uuid

import jwt

SECRET_KEY = "12af38e3ab85909849bfe0b89f89075d7677438a0f14c0304a46249ae513558d"
ALGORITHM = "HS256"
TOKEN_EXPIRE_MINUTES = 30

# 配置OAuth2 Bearer 模式；auto_error=False 让缺失 Authorization 头时由依赖返回统一 401 信封
from fastapi.security import OAuth2PasswordBearer

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl="/api/v1/auth/login",
    auto_error=False,
)


# 编码JWT，创建一个令牌。登录成功后，把用户信息传递过来。 生成的令牌以后发给前端。
# 前端每次请求都需要携带自己的授权令牌。
def encode_jwt(payload: dict) -> str:
    payload_copy = payload.copy()
    now = datetime.now(timezone.utc)
    # 调用方未传 jti 时自动生成唯一令牌 ID；已传则保留
    if not payload_copy.get("jti"):
        payload_copy["jti"] = str(uuid.uuid4())
    # 更新过期时间为30分钟后。注意使用 utc 时间
    payload_copy["exp"] = now + timedelta(minutes=TOKEN_EXPIRE_MINUTES)
    payload_copy["iat"] = now

    return jwt.encode(payload_copy, key=SECRET_KEY, algorithm=ALGORITHM)


# 解码JWT，验证令牌的有效性。[从令牌中获取用户信息]
# 每次请求到达后端时，从请求头中提取令牌，然后调用此函数验证令牌的有效性。
# 返回 当时用户的信息（payload里面不要放敏感数据）
def verify_jwt(token: str) -> dict:
    try:
        payload = jwt.decode(token, key=SECRET_KEY, algorithms=[ALGORITHM])
        return payload
    except jwt.ExpiredSignatureError:
        raise Exception("token已经过期")
    except jwt.InvalidTokenError:
        raise Exception("非法token")
    except Exception as e:
        raise Exception(f"token校验失败: {str(e)}")


def get_token_remaining_seconds(payload: dict) -> int:
    """返回令牌剩余有效秒数；已过期或缺少 exp 返回 0。"""
    exp = payload.get("exp")
    if exp is None:
        return 0
    if isinstance(exp, datetime):
        exp_timestamp = exp.timestamp()
    else:
        try:
            exp_timestamp = float(exp)
        except (TypeError, ValueError):
            return 0
    remaining = int(exp_timestamp - time.time())
    return max(remaining, 0)


def jti_blacklist_key(jti: str) -> str:
    """令牌黑名单在 Redis 中的 key。"""
    return f"auth:blacklist:{jti}"
