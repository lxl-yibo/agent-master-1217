from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.core.base_model import BaseModel
from src.modules.rbac.model import role_permissions, user_roles  # noqa: F401

# 角色表；role.permissions 可以拿到角色对应的所有权限
class Role(BaseModel):
    __tablename__ = "roles"
    code: Mapped[str] = mapped_column(String(100), unique=True, comment="角色编码")
    name: Mapped[str] = mapped_column(String(100), comment="角色名称")
    description: Mapped[str] = mapped_column(
        String(200), nullable=True, comment="角色描述"
    )
    permissions: Mapped[list["Permission"]] = relationship(
        "Permission",
        secondary=role_permissions,
        lazy="selectin",  # 立即加载关联的权限
    )
