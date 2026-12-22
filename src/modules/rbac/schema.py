"""RBAC 授权模块 Pydantic Schema。"""

from pydantic import BaseModel, Field, field_validator


class RoleBrief(BaseModel):
    """当前用户角色简要信息。"""

    id: int
    code: str
    name: str
    model_config = {"from_attributes": True}


class MenuAccess(BaseModel):
    """菜单访问权限：allowed 表示当前用户能否访问该菜单。"""

    key: str
    title: str
    path: str
    group: str
    required_permission: str | None = None
    allowed: bool


class PermissionCheckRequest(BaseModel):
    """操作权限校验请求（批量权限码，支持全部满足或任一满足）。"""

    codes: list[str] = Field(min_length=1, max_length=100)
    require_all: bool = True

    @field_validator("codes")
    @classmethod
    def _normalize_codes(cls, value: list[str]) -> list[str]:
        normalized: list[str] = []
        for raw in value:
            code = raw.strip()
            if not code:
                raise ValueError("权限码不能为空")
            if code not in normalized:
                normalized.append(code)
        return normalized


class PermissionCheckItem(BaseModel):
    """单个权限码的校验结果。"""

    code: str
    allowed: bool


class PermissionCheckResponse(BaseModel):
    """操作权限校验结果。"""

    allowed: bool
    is_superuser: bool
    require_all: bool
    results: list[PermissionCheckItem] = Field(default_factory=list)


class RbacProfileResponse(BaseModel):
    """当前用户授权画像：角色、有效权限码与菜单访问权限。"""

    user_id: int
    username: str
    is_superuser: bool
    roles: list[RoleBrief] = Field(default_factory=list)
    permissions: list[str] = Field(default_factory=list)
    menus: list[MenuAccess] = Field(default_factory=list)
