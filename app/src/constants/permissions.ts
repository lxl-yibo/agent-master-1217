export interface PermissionDef {
  code: string
  name: string
  description: string
}

export interface PermissionModule {
  key: string
  label: string
  permissions: PermissionDef[]
}

// 与后端 src/core/permission_catalog.py 保持一致的 70 个内置权限点
export const PERMISSION_MODULES: PermissionModule[] = [
  {
    key: 'agent',
    label: 'Agent',
    permissions: [
      { code: 'agent:list', name: '查看Agent列表', description: 'Agent 分页列表' },
      { code: 'agent:read', name: '查看Agent详情', description: '详情、版本列表、测试/监控页查看' },
      { code: 'agent:create', name: '创建Agent', description: '新建 Agent' },
      { code: 'agent:update', name: '编辑Agent', description: '更新 Agent 配置' },
      { code: 'agent:delete', name: '删除Agent', description: '删除 Agent' },
      { code: 'agent:start', name: '启动Agent', description: '启动 Agent' },
      { code: 'agent:stop', name: '停止Agent', description: '停止 Agent' },
      { code: 'agent:publish', name: '发布Agent版本', description: '发布版本快照' },
      { code: 'agent:rollback', name: '回滚Agent版本', description: '回滚到历史版本' },
    ],
  },
  {
    key: 'provider',
    label: '供应商',
    permissions: [
      { code: 'provider:list', name: '查看供应商列表', description: '供应商分页列表' },
      { code: 'provider:read', name: '查看供应商详情', description: '供应商详情' },
      { code: 'provider:create', name: '创建供应商', description: '新建供应商' },
      { code: 'provider:update', name: '编辑供应商', description: '更新供应商' },
      { code: 'provider:delete', name: '删除供应商', description: '删除供应商' },
      { code: 'provider:test', name: '测试供应商连接', description: '连接测试' },
    ],
  },
  {
    key: 'model',
    label: '模型',
    permissions: [
      { code: 'model:list', name: '查看模型列表', description: '模型分页列表' },
      { code: 'model:read', name: '查看模型详情', description: '模型详情、测试页查看' },
      { code: 'model:create', name: '添加模型', description: '新增模型' },
      { code: 'model:update', name: '编辑模型', description: '更新模型' },
      { code: 'model:delete', name: '删除模型', description: '删除模型' },
    ],
  },
  {
    key: 'prompt',
    label: 'Prompt',
    permissions: [
      { code: 'prompt:list', name: '查看Prompt列表', description: 'Prompt 分页列表' },
      { code: 'prompt:read', name: '查看Prompt详情', description: '详情、版本列表查看' },
      { code: 'prompt:create', name: '创建Prompt', description: '新建 Prompt' },
      { code: 'prompt:update', name: '编辑Prompt', description: '更新 Prompt' },
      { code: 'prompt:delete', name: '删除Prompt', description: '删除 Prompt' },
      { code: 'prompt:publish', name: '发布Prompt版本', description: '发布新版本' },
      { code: 'prompt:rollback', name: '回滚Prompt版本', description: '回滚到历史版本' },
    ],
  },
  {
    key: 'knowledge',
    label: '知识库',
    permissions: [
      { code: 'knowledge:list', name: '查看知识库列表', description: '知识库分页列表' },
      { code: 'knowledge:read', name: '查看知识库详情', description: '详情、文档列表/分段列表查看' },
      { code: 'knowledge:create', name: '创建知识库', description: '新建知识库' },
      { code: 'knowledge:update', name: '编辑知识库', description: '更新基本信息' },
      { code: 'knowledge:config', name: '修改知识库配置', description: '更新分段策略/检索策略配置' },
      { code: 'knowledge:delete', name: '删除知识库', description: '删除知识库' },
      { code: 'knowledge:doc_upload', name: '上传文档', description: '上传知识库文档' },
      { code: 'knowledge:doc_delete', name: '删除文档', description: '删除知识库文档' },
      { code: 'knowledge:doc_retry', name: '重试文档处理', description: '重试失败文档' },
      { code: 'knowledge:segment_update', name: '编辑分段', description: '修改分段内容' },
      { code: 'knowledge:segment_delete', name: '删除分段', description: '删除分段' },
      { code: 'knowledge:retrieval_test', name: '检索测试', description: '知识库检索测试' },
    ],
  },
  {
    key: 'tool',
    label: '工具',
    permissions: [
      { code: 'tool:list', name: '查看工具列表', description: '工具分页列表' },
      { code: 'tool:read', name: '查看工具详情', description: '工具详情' },
      { code: 'tool:create', name: '注册工具', description: '新建工具' },
      { code: 'tool:update', name: '编辑工具', description: '更新工具' },
      { code: 'tool:delete', name: '删除工具', description: '删除工具' },
      { code: 'tool:enable', name: '启用工具', description: '启用工具' },
      { code: 'tool:disable', name: '禁用工具', description: '禁用工具' },
      { code: 'tool:test', name: '测试工具', description: '调用工具测试' },
    ],
  },
  {
    key: 'user',
    label: '用户',
    permissions: [
      { code: 'user:list', name: '查看用户列表', description: '用户分页列表' },
      { code: 'user:read', name: '查看用户详情', description: '用户详情、用户角色列表' },
      { code: 'user:create', name: '创建用户', description: '新建用户' },
      { code: 'user:delete', name: '删除用户', description: '删除用户' },
      { code: 'user:assign_role', name: '分配用户角色', description: '给用户分配角色' },
    ],
  },
  {
    key: 'role',
    label: '角色',
    permissions: [
      { code: 'role:list', name: '查看角色列表', description: '角色分页列表' },
      { code: 'role:read', name: '查看角色详情', description: '角色详情' },
      { code: 'role:create', name: '创建角色', description: '新建角色' },
      { code: 'role:update', name: '编辑角色', description: '更新角色名称/描述' },
      { code: 'role:delete', name: '删除角色', description: '删除角色' },
      { code: 'role:assign_permission', name: '分配角色权限', description: '设置角色拥有的权限点' },
    ],
  },
  {
    key: 'permission',
    label: '权限',
    permissions: [
      { code: 'permission:list', name: '查看权限列表', description: '权限分页列表、全量列表' },
      { code: 'permission:read', name: '查看权限详情', description: '权限详情' },
      { code: 'permission:create', name: '创建权限', description: '新建权限点' },
      { code: 'permission:update', name: '编辑权限', description: '更新权限名称/描述' },
      { code: 'permission:delete', name: '删除权限', description: '删除权限点' },
    ],
  },
  {
    key: 'assistant',
    label: '智能助手',
    permissions: [
      { code: 'assistant:chat', name: '使用智能助手', description: '进入智能助手并发送对话' },
    ],
  },
  {
    key: 'page',
    label: '页面级',
    permissions: [
      { code: 'conversation:list', name: '查看对话日志', description: '控制对话日志菜单与页面' },
      { code: 'analytics:view', name: '查看数据统计', description: '控制数据统计菜单与页面' },
      { code: 'api_key:list', name: '查看API密钥', description: '控制 API 密钥菜单与页面' },
      { code: 'audit:list', name: '查看审计日志', description: '控制审计日志菜单与页面' },
      { code: 'alert:list', name: '查看告警规则', description: '控制告警规则菜单与页面' },
      { code: 'system_setting:read', name: '查看系统配置', description: '控制系统配置菜单与页面' },
    ],
  },
]

export const PERMISSION_CATALOG: PermissionDef[] = PERMISSION_MODULES.flatMap((m) => m.permissions)

export const BUILTIN_PERMISSION_CODES: readonly string[] = PERMISSION_CATALOG.map((p) => p.code)

export const BUILTIN_PERMISSION_CODE_SET: ReadonlySet<string> = new Set(BUILTIN_PERMISSION_CODES)

export const BUILTIN_ROLE_CODES: readonly string[] = ['admin', 'operator']

// 运营人员 operator 默认只读权限集合（18 项，与后端目录一致）
export const OPERATOR_READONLY_PERMISSIONS: readonly string[] = [
  'agent:list',
  'agent:read',
  'model:list',
  'model:read',
  'provider:list',
  'provider:read',
  'prompt:list',
  'prompt:read',
  'knowledge:list',
  'knowledge:read',
  'tool:list',
  'tool:read',
  'user:list',
  'user:read',
  'role:list',
  'role:read',
  'permission:list',
  'permission:read',
]

export function isBuiltinPermission(code: string): boolean {
  return BUILTIN_PERMISSION_CODE_SET.has(code)
}

export function isBuiltinRole(code: string): boolean {
  return BUILTIN_ROLE_CODES.includes(code)
}

export function getPermissionModule(code: string): PermissionModule | undefined {
  return PERMISSION_MODULES.find((m) => m.permissions.some((p) => p.code === code))
}
