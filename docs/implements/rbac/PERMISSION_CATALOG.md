# 权限目录说明

> 对应代码：`src/core/permission_catalog.py`
> 相关测试：`test/test_permission_catalog.py`、`test/test_api_permission_map.py`、`test/test_init_sync.py`

## 一、单一数据源

`src/core/permission_catalog.py` 是后端权限目录的唯一代码数据源，集中定义：

| 符号 | 类型 | 内容 |
|------|------|------|
| `PermissionDef` | `NamedTuple` | `code: str`、`name: str`、`description: str` |
| `PERMISSION_CATALOG` | `tuple[PermissionDef, ...]` | 70 个内置权限点，按 PRD §4.3.2 顺序与分组排列（含智能助手 `assistant:chat`） |
| `BUILTIN_ROLE_CODES` | `set[str]` | `{"admin", "operator"}` |
| `OPERATOR_READONLY_PERMISSIONS` | `set[str]` | operator 默认只读权限集合，共 18 项 |
| `DEPRECATED_PERMISSION_CODES` | `set[str]` | 7 个已废弃的旧版粗粒度/通配权限码 |
| `get_builtin_permission_codes()` | 函数 | 返回全部内置权限码的新集合（每次调用重新构造，避免调用方修改目录） |

使用方：

- `src/core/permissions.py` 通过权限码精确匹配进行接口授权；
- `init_data.py:sync_permissions_and_roles` 依据目录幂等同步 `permissions` 表、内置角色权限与默认管理员；
- `src/modules/permission/service.py:delete_permission` 依据 `get_builtin_permission_codes()` 拦截内置权限删除；
- `src/modules/role/service.py:delete_role` 依据 `BUILTIN_ROLE_CODES` 拦截内置角色删除；
- 测试 `test/test_api_permission_map.py` 校验所有路由声明的权限码均存在于权限目录。

## 二、权限编码规范

- 格式：`{模块}:{动作}`，全小写，多词动作使用下划线连接（如 `knowledge:doc_upload`、`user:assign_role`）。
- **精确匹配，不支持通配符**（如 `agent:*` 已废弃，不参与鉴权）。
- 模块名使用业务域单数形式：`agent`、`provider`、`model`、`prompt`、`knowledge`、`tool`、`user`、`role`、`permission`、`assistant`、`conversation`、`analytics`、`api_key`、`audit`、`alert`、`system_setting`。
- `permissions.code` 在数据库有唯一约束；通过 `POST /api/v1/permissions` 创建自定义权限时，服务层先按 `code` 查重，重复返回业务码 `30001`「权限码已存在」。
- 自定义权限码可创建、编辑名称/描述、删除；**自定义权限码不会自动保护任何接口**，仅作为后续扩展或数据储备。

## 三、70 个内置权限点分组明细

> 目录顺序即 `PERMISSION_CATALOG` 元组顺序。

### 3.1 分组数量汇总

| 分组 | 数量 | 权限码范围 |
|------|------|------------|
| Agent | 9 | `agent:list/read/create/update/delete/start/stop/publish/rollback` |
| 模型供应商 Provider | 6 | `provider:list/read/create/update/delete/test` |
| 模型 Model | 5 | `model:list/read/create/update/delete` |
| Prompt | 7 | `prompt:list/read/create/update/delete/publish/rollback` |
| 知识库 Knowledge | 12 | `knowledge:list/read/create/update/config/delete/doc_upload/doc_delete/doc_retry/segment_update/segment_delete/retrieval_test` |
| 工具 Tool | 8 | `tool:list/read/create/update/delete/enable/disable/test` |
| 用户管理 User | 5 | `user:list/read/create/delete/assign_role` |
| 角色管理 Role | 6 | `role:list/read/create/update/delete/assign_permission` |
| 权限管理 Permission | 5 | `permission:list/read/create/update/delete` |
| 智能助手 Assistant | 1 | `assistant:chat` |
| 前端页面级权限 | 6 | `conversation:list`、`analytics:view`、`api_key:list`、`audit:list`、`alert:list`、`system_setting:read` |
| **合计** | **70** | — |

### 3.2 Agent（9）

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `agent:list` | 查看Agent列表 | Agent 分页列表 |
| `agent:read` | 查看Agent详情 | 详情、版本列表、测试/监控页查看 |
| `agent:create` | 创建Agent | 新建 Agent |
| `agent:update` | 编辑Agent | 更新 Agent 配置 |
| `agent:delete` | 删除Agent | 删除 Agent |
| `agent:start` | 启动Agent | 启动 Agent |
| `agent:stop` | 停止Agent | 停止 Agent |
| `agent:publish` | 发布Agent版本 | 发布版本快照 |
| `agent:rollback` | 回滚Agent版本 | 回滚到历史版本 |

### 3.3 模型供应商 Provider（6）

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `provider:list` | 查看供应商列表 | 供应商分页列表 |
| `provider:read` | 查看供应商详情 | 供应商详情 |
| `provider:create` | 创建供应商 | 新建供应商 |
| `provider:update` | 编辑供应商 | 更新供应商 |
| `provider:delete` | 删除供应商 | 删除供应商 |
| `provider:test` | 测试供应商连接 | 连接测试 |

### 3.4 模型 Model（5）

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `model:list` | 查看模型列表 | 模型分页列表 |
| `model:read` | 查看模型详情 | 模型详情、测试页查看 |
| `model:create` | 添加模型 | 新增模型 |
| `model:update` | 编辑模型 | 更新模型 |
| `model:delete` | 删除模型 | 删除模型 |

### 3.5 Prompt（7）

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `prompt:list` | 查看Prompt列表 | Prompt 分页列表 |
| `prompt:read` | 查看Prompt详情 | 详情、版本列表查看 |
| `prompt:create` | 创建Prompt | 新建 Prompt |
| `prompt:update` | 编辑Prompt | 更新 Prompt |
| `prompt:delete` | 删除Prompt | 删除 Prompt |
| `prompt:publish` | 发布Prompt版本 | 发布新版本 |
| `prompt:rollback` | 回滚Prompt版本 | 回滚到历史版本 |

### 3.6 知识库 Knowledge（12）

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `knowledge:list` | 查看知识库列表 | 知识库分页列表 |
| `knowledge:read` | 查看知识库详情 | 详情、文档列表/分段列表查看 |
| `knowledge:create` | 创建知识库 | 新建知识库 |
| `knowledge:update` | 编辑知识库 | 更新基本信息 |
| `knowledge:config` | 修改知识库配置 | 更新分段策略/检索策略配置 |
| `knowledge:delete` | 删除知识库 | 删除知识库 |
| `knowledge:doc_upload` | 上传文档 | 上传知识库文档 |
| `knowledge:doc_delete` | 删除文档 | 删除知识库文档 |
| `knowledge:doc_retry` | 重试文档处理 | 重试失败文档 |
| `knowledge:segment_update` | 编辑分段 | 修改分段内容 |
| `knowledge:segment_delete` | 删除分段 | 删除分段 |
| `knowledge:retrieval_test` | 检索测试 | 知识库检索测试 |

### 3.7 工具 Tool（8）

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `tool:list` | 查看工具列表 | 工具分页列表 |
| `tool:read` | 查看工具详情 | 工具详情 |
| `tool:create` | 注册工具 | 新建工具 |
| `tool:update` | 编辑工具 | 更新工具 |
| `tool:delete` | 删除工具 | 删除工具 |
| `tool:enable` | 启用工具 | 启用工具 |
| `tool:disable` | 禁用工具 | 禁用工具 |
| `tool:test` | 测试工具 | 调用工具测试 |

### 3.8 用户管理 User（5）

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `user:list` | 查看用户列表 | 用户分页列表 |
| `user:read` | 查看用户详情 | 用户详情、用户角色列表 |
| `user:create` | 创建用户 | 新建用户 |
| `user:delete` | 删除用户 | 删除用户 |
| `user:assign_role` | 分配用户角色 | 给用户分配角色 |

### 3.9 角色管理 Role（6）

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `role:list` | 查看角色列表 | 角色分页列表 |
| `role:read` | 查看角色详情 | 角色详情 |
| `role:create` | 创建角色 | 新建角色 |
| `role:update` | 编辑角色 | 更新角色名称/描述 |
| `role:delete` | 删除角色 | 删除角色 |
| `role:assign_permission` | 分配角色权限 | 设置角色拥有的权限点 |

### 3.10 权限管理 Permission（5）

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `permission:list` | 查看权限列表 | 权限分页列表、全量列表 |
| `permission:read` | 查看权限详情 | 权限详情 |
| `permission:create` | 创建权限 | 新建权限点 |
| `permission:update` | 编辑权限 | 更新权限名称/描述 |
| `permission:delete` | 删除权限 | 删除权限点 |

### 3.11 智能助手 Assistant（1）

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `assistant:chat` | 使用智能助手 | 进入智能助手并发送对话（`GET /assistant/models`、`POST /assistant/chat`） |

### 3.12 前端页面级权限（6）

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `conversation:list` | 查看对话日志 | 控制对话日志菜单与页面 |
| `analytics:view` | 查看数据统计 | 控制数据统计菜单与页面 |
| `api_key:list` | 查看API密钥 | 控制 API 密钥菜单与页面 |
| `audit:list` | 查看审计日志 | 控制审计日志菜单与页面 |
| `alert:list` | 查看告警规则 | 控制告警规则菜单与页面 |
| `system_setting:read` | 查看系统配置 | 控制系统配置菜单与页面 |

> 说明：这 6 项对应后端接口尚未实现的模块，当前仅用于前端菜单与路由控制；后端接口实现后按同一规范补充接口级权限校验。当前 `test/test_api_permission_map.py` 的期望映射不包含这些权限码对应的路由。

## 四、内置角色

| 角色 code | 名称 | 说明（`init_data.py:ROLE_DEFS`） | 默认绑定权限 |
|-----------|------|----------------------------------|--------------|
| `admin` | 管理员 | 系统管理员,拥有全部权限 | 全部 70 个内置权限点 |
| `operator` | 运营人员 | 日常业务操作人员 | 18 个只读权限点（见下节） |

约束与行为：

- `BUILTIN_ROLE_CODES = {"admin", "operator"}`；`RoleService.delete_role` 对这两个 code 直接抛出业务异常「内置角色 {code} 不可删除」，数据库不做任何变更。
- 内置角色 `code` 不可修改（`RoleUpdate` 仅包含 `name`、`description`）；名称/描述允许通过接口编辑。
- `admin` / `operator` 的角色权限由 `init_data.py:sync_permissions_and_roles` 维护为确定性基线：每次同步会补齐缺失权限并移除基线之外的关联（详见 [管理约束与初始化同步](./CONSTRAINTS_AND_INIT_SYNC.md)）。
- 超级管理员由 `User.is_superuser = true` 判定，而非 `admin` 角色；普通用户即使被分配 `admin` 角色，也只按该角色实际绑定的权限码鉴权。

## 五、operator 只读 18 项

`OPERATOR_READONLY_PERMISSIONS` 精确内容：

| 序号 | 权限码 | 序号 | 权限码 |
|------|--------|------|--------|
| 1 | `agent:list` | 10 | `knowledge:read` |
| 2 | `agent:read` | 11 | `tool:list` |
| 3 | `model:list` | 12 | `tool:read` |
| 4 | `model:read` | 13 | `user:list` |
| 5 | `provider:list` | 14 | `user:read` |
| 6 | `provider:read` | 15 | `role:list` |
| 7 | `prompt:list` | 16 | `role:read` |
| 8 | `prompt:read` | 17 | `permission:list` |
| 9 | `knowledge:list` | 18 | `permission:read` |

- 共 18 项，均为内置权限目录子集，不包含任何 `create/update/delete/start/stop/publish/rollback/test/enable/disable/assign_*` 等写权限。
- `test/test_permission_catalog.py::test_operator_readonly_permissions_subset_and_count` 断言其数量为 18、为内置码子集、包含读权限且不含写权限。

## 六、废弃权限码

`DEPRECATED_PERMISSION_CODES` 共 7 项：

| 废弃权限码 | 说明 |
|------------|------|
| `agent:*` | 旧版通配权限码 |
| `model:*` | 旧版通配权限码 |
| `prompt:*` | 旧版通配权限码 |
| `knowledge:*` | 旧版通配权限码 |
| `tool:*` | 旧版通配权限码 |
| `user:update` | 旧版粗粒度权限码（新目录无 `user:update`） |
| `role:assign` | 旧版粗粒度权限码（新目录拆分为 `user:assign_role` 与 `role:assign_permission`） |

同步清理规则（`init_data.py:sync_permissions_and_roles` 第 2 步）：

1. 按 `Permission.code IN DEPRECATED_PERMISSION_CODES` 查询权限记录 ID；
2. 若存在，先从 `role_permissions` 删除 `permission_id` 命中的关联记录（包括自定义角色上的关联）；
3. 再删除 `permissions` 表中的对应权限记录；
4. 执行 `flush()`。

`test/test_permission_catalog.py` 断言废弃集合为上述 7 项且与内置权限码无交集。

## 七、权限目录变更流程

新增或调整权限码时，按以下顺序同步修改并验证：

1. 更新 `src/core/permission_catalog.py:PERMISSION_CATALOG`（保持编码唯一、名称和说明非空）；
2. 在目标路由上声明 `dependencies=[Depends(require_permission("<code>"))]`；
3. 更新 `test/test_api_permission_map.py` 中的 `EXPECTED_PERMISSION_MAP`；
4. 如涉及数量或集合变化，更新 `test/test_permission_catalog.py`、`test/test_init_sync.py` 相关断言；
5. 重新执行 `python init_data.py`，使 `permissions` 表与内置角色权限基线同步。

> 当前目录固定为 70 项；`test/test_permission_catalog.py::test_catalog_has_70_unique_codes` 与 `test_init_sync.py` 会直接断言 70 及其分组。
