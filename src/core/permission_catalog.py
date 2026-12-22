"""RBAC 权限目录单一数据源。

集中定义 70 个内置权限点、内置角色编码、运营人员只读权限集合与
已废弃权限码，供鉴权依赖与初始化同步逻辑复用。
"""

from typing import NamedTuple


class PermissionDef(NamedTuple):
    """内置权限点定义（编码 / 名称 / 说明）。"""

    code: str
    name: str
    description: str


# 按 PRD §4.3.2 顺序与分组排列的 70 个内置权限点
PERMISSION_CATALOG: tuple[PermissionDef, ...] = (
    # Agent（9）
    PermissionDef("agent:list", "查看Agent列表", "Agent 分页列表"),
    PermissionDef("agent:read", "查看Agent详情", "详情、版本列表、测试/监控页查看"),
    PermissionDef("agent:create", "创建Agent", "新建 Agent"),
    PermissionDef("agent:update", "编辑Agent", "更新 Agent 配置"),
    PermissionDef("agent:delete", "删除Agent", "删除 Agent"),
    PermissionDef("agent:start", "启动Agent", "启动 Agent"),
    PermissionDef("agent:stop", "停止Agent", "停止 Agent"),
    PermissionDef("agent:publish", "发布Agent版本", "发布版本快照"),
    PermissionDef("agent:rollback", "回滚Agent版本", "回滚到历史版本"),
    # 模型供应商 Provider（6）
    PermissionDef("provider:list", "查看供应商列表", "供应商分页列表"),
    PermissionDef("provider:read", "查看供应商详情", "供应商详情"),
    PermissionDef("provider:create", "创建供应商", "新建供应商"),
    PermissionDef("provider:update", "编辑供应商", "更新供应商"),
    PermissionDef("provider:delete", "删除供应商", "删除供应商"),
    PermissionDef("provider:test", "测试供应商连接", "连接测试"),
    # 模型 Model（5）
    PermissionDef("model:list", "查看模型列表", "模型分页列表"),
    PermissionDef("model:read", "查看模型详情", "模型详情、测试页查看"),
    PermissionDef("model:create", "添加模型", "新增模型"),
    PermissionDef("model:update", "编辑模型", "更新模型"),
    PermissionDef("model:delete", "删除模型", "删除模型"),
    # Prompt（7）
    PermissionDef("prompt:list", "查看Prompt列表", "Prompt 分页列表"),
    PermissionDef("prompt:read", "查看Prompt详情", "详情、版本列表查看"),
    PermissionDef("prompt:create", "创建Prompt", "新建 Prompt"),
    PermissionDef("prompt:update", "编辑Prompt", "更新 Prompt"),
    PermissionDef("prompt:delete", "删除Prompt", "删除 Prompt"),
    PermissionDef("prompt:publish", "发布Prompt版本", "发布新版本"),
    PermissionDef("prompt:rollback", "回滚Prompt版本", "回滚到历史版本"),
    # 知识库 Knowledge（12）
    PermissionDef("knowledge:list", "查看知识库列表", "知识库分页列表"),
    PermissionDef("knowledge:read", "查看知识库详情", "详情、文档列表/分段列表查看"),
    PermissionDef("knowledge:create", "创建知识库", "新建知识库"),
    PermissionDef("knowledge:update", "编辑知识库", "更新基本信息"),
    PermissionDef("knowledge:config", "修改知识库配置", "更新分段策略/检索策略配置"),
    PermissionDef("knowledge:delete", "删除知识库", "删除知识库"),
    PermissionDef("knowledge:doc_upload", "上传文档", "上传知识库文档"),
    PermissionDef("knowledge:doc_delete", "删除文档", "删除知识库文档"),
    PermissionDef("knowledge:doc_retry", "重试文档处理", "重试失败文档"),
    PermissionDef("knowledge:segment_update", "编辑分段", "修改分段内容"),
    PermissionDef("knowledge:segment_delete", "删除分段", "删除分段"),
    PermissionDef("knowledge:retrieval_test", "检索测试", "知识库检索测试"),
    # 工具 Tool（8）
    PermissionDef("tool:list", "查看工具列表", "工具分页列表"),
    PermissionDef("tool:read", "查看工具详情", "工具详情"),
    PermissionDef("tool:create", "注册工具", "新建工具"),
    PermissionDef("tool:update", "编辑工具", "更新工具"),
    PermissionDef("tool:delete", "删除工具", "删除工具"),
    PermissionDef("tool:enable", "启用工具", "启用工具"),
    PermissionDef("tool:disable", "禁用工具", "禁用工具"),
    PermissionDef("tool:test", "测试工具", "调用工具测试"),
    # 用户管理 User（5）
    PermissionDef("user:list", "查看用户列表", "用户分页列表"),
    PermissionDef("user:read", "查看用户详情", "用户详情、用户角色列表"),
    PermissionDef("user:create", "创建用户", "新建用户"),
    PermissionDef("user:delete", "删除用户", "删除用户"),
    PermissionDef("user:assign_role", "分配用户角色", "给用户分配角色"),
    # 角色管理 Role（6）
    PermissionDef("role:list", "查看角色列表", "角色分页列表"),
    PermissionDef("role:read", "查看角色详情", "角色详情"),
    PermissionDef("role:create", "创建角色", "新建角色"),
    PermissionDef("role:update", "编辑角色", "更新角色名称/描述"),
    PermissionDef("role:delete", "删除角色", "删除角色"),
    PermissionDef("role:assign_permission", "分配角色权限", "设置角色拥有的权限点"),
    # 权限管理 Permission（5）
    PermissionDef("permission:list", "查看权限列表", "权限分页列表、全量列表"),
    PermissionDef("permission:read", "查看权限详情", "权限详情"),
    PermissionDef("permission:create", "创建权限", "新建权限点"),
    PermissionDef("permission:update", "编辑权限", "更新权限名称/描述"),
    PermissionDef("permission:delete", "删除权限", "删除权限点"),
    # 智能助手 Assistant（1）
    PermissionDef("assistant:chat", "使用智能助手", "进入智能助手并发送对话"),
    # 前端页面级权限（6，对应后端接口待实现模块）
    PermissionDef("conversation:list", "查看对话日志", "控制对话日志菜单与页面"),
    PermissionDef("analytics:view", "查看数据统计", "控制数据统计菜单与页面"),
    PermissionDef("api_key:list", "查看API密钥", "控制 API 密钥菜单与页面"),
    PermissionDef("audit:list", "查看审计日志", "控制审计日志菜单与页面"),
    PermissionDef("alert:list", "查看告警规则", "控制告警规则菜单与页面"),
    PermissionDef("system_setting:read", "查看系统配置", "控制系统配置菜单与页面"),
)

# 内置角色编码（禁止删除）
BUILTIN_ROLE_CODES: set[str] = {"admin", "operator"}

# 运营人员 operator 默认只读权限集合（18 项，PRD 附录 A）
OPERATOR_READONLY_PERMISSIONS: set[str] = {
    "agent:list",
    "agent:read",
    "model:list",
    "model:read",
    "provider:list",
    "provider:read",
    "prompt:list",
    "prompt:read",
    "knowledge:list",
    "knowledge:read",
    "tool:list",
    "tool:read",
    "user:list",
    "user:read",
    "role:list",
    "role:read",
    "permission:list",
    "permission:read",
}

# 已废弃的旧版粗粒度/通配权限码（7 项，同步时清理）
DEPRECATED_PERMISSION_CODES: set[str] = {
    "agent:*",
    "model:*",
    "prompt:*",
    "knowledge:*",
    "tool:*",
    "user:update",
    "role:assign",
}


def get_builtin_permission_codes() -> set[str]:
    """返回全部内置权限码集合（每次返回新集合，避免被调用方修改目录）。"""
    return {perm.code for perm in PERMISSION_CATALOG}
