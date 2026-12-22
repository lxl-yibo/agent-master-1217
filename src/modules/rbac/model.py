"""RBAC 授权模块数据模型。

集中定义用户-角色、角色-权限两张关联表，以及前端菜单与权限码的映射目录，
作为 RBAC 子包的分层模型基础。实体表 users / roles / permissions 仍归属
各自业务模块，本模块只拥有两组关联关系与菜单授权元数据。
"""

from typing import NamedTuple

from sqlalchemy import BigInteger, Column, ForeignKey, Table

from src.core.base_model import Base

# 角色权限关联表；复合主键（role_id, permission_id）天然防重复
role_permissions = Table(
    "role_permissions",
    Base.metadata,
    Column(
        "role_id",
        BigInteger,
        ForeignKey("roles.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "permission_id",
        BigInteger,
        ForeignKey("permissions.id", ondelete="CASCADE"),
        primary_key=True,
    ),
)

# 用户角色关联表；复合主键（user_id, role_id）天然防重复
user_roles = Table(
    "user_roles",
    Base.metadata,
    Column(
        "user_id",
        BigInteger,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "role_id",
        BigInteger,
        ForeignKey("roles.id", ondelete="CASCADE"),
        primary_key=True,
    ),
)


class MenuDef(NamedTuple):
    """菜单授权定义（菜单标识 / 标题 / 路由 / 分组 / 所需权限码）。"""

    key: str
    title: str
    path: str
    group: str
    required_permission: str | None = None


# 与前端 DashboardLayout 菜单保持一致；None 表示登录后即可访问
MENU_CATALOG: tuple[MenuDef, ...] = (
    MenuDef("dashboard", "工作台", "/", "platform"),
    MenuDef("assistant", "智能助手", "/assistant", "platform", "assistant:chat"),
    MenuDef("agents", "Agent管理", "/agents", "platform", "agent:list"),
    MenuDef("models", "模型管理", "/models", "platform", "model:list"),
    MenuDef("prompts", "Prompt管理", "/prompts", "platform", "prompt:list"),
    MenuDef("knowledge", "知识库", "/knowledge", "platform", "knowledge:list"),
    MenuDef("tools", "工具管理", "/tools", "platform", "tool:list"),
    MenuDef("conversations", "对话日志", "/conversations", "platform", "conversation:list"),
    MenuDef("analytics", "数据统计", "/analytics", "platform", "analytics:view"),
    MenuDef("users", "用户管理", "/system/users", "system", "user:list"),
    MenuDef("roles", "角色管理", "/system/roles", "system", "role:list"),
    MenuDef("permissions", "权限管理", "/system/permissions", "system", "permission:list"),
    MenuDef("api_keys", "API密钥", "/system/api-keys", "system", "api_key:list"),
    MenuDef("audit", "审计日志", "/system/audit", "system", "audit:list"),
    MenuDef("alerts", "告警规则", "/system/alerts", "system", "alert:list"),
    MenuDef("settings", "系统配置", "/system/settings", "system", "system_setting:read"),
)


def get_menu_catalog() -> tuple[MenuDef, ...]:
    """返回菜单授权目录（元组不可变，可直接复用）。"""
    return MENU_CATALOG
