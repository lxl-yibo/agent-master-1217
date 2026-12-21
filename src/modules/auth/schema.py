# # {
#   "username": "testuser",
#   "password": "123456",
#   "captcha_key": "550e8400-e29b-41d4-a716-446655440000",
#   "captcha_code": "A3BX"
# }
from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    username: str
    password: str
    captcha_key: str
    captcha_code: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class RoleBrief(BaseModel):
    """当前用户角色简要信息（/auth/me 使用）。"""

    id: int
    code: str
    name: str
    model_config = {"from_attributes": True}


class MeResponse(BaseModel):
    """GET /auth/me 响应数据。"""

    id: int
    username: str
    email: str
    is_active: bool
    is_superuser: bool
    roles: list[RoleBrief] = Field(default_factory=list)
    permissions: list[str] = Field(default_factory=list)
