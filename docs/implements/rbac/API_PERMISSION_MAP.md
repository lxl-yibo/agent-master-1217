# 接口权限映射表

> 对应代码：各模块 `api.py`（`src/modules/*/api.py`）、`src/core/permissions.py` 与 `src/modules/rbac/`
> 全量映射校验：`test/test_api_permission_map.py:EXPECTED_PERMISSION_MAP`
> 路由统一定义在 `/api/v1` 前缀下（`src/main.py` 注册 `include_router(..., prefix="/api/v1")`），健康检查 `/health` 除外。

## 一、总览

对 `src/main.py:app` 中全部 `APIRoute` 枚举结果：

| 指标 | 数量 | 说明 |
|------|------|------|
| 路由总数 | 84 | 不含 FastAPI 自动生成的 `/docs`、`/redoc`、`/openapi.json`（非 `APIRoute`） |
| 声明权限码的路由 | 74 | 使用 `dependencies=[Depends(require_permission("..."))]`，无 token 返回 401，权限不足返回 403 |
| 公开路由（无需登录） | 4 | `GET /health`、`GET /api/v1/captcha`、`POST /api/v1/captcha`、`POST /api/v1/auth/login` |
| 仅需登录路由（自服务） | 6 | `POST /api/v1/auth/logout`、`GET /api/v1/auth/me`、`GET /api/v1/users/me`、`GET /api/v1/rbac/me`、`POST /api/v1/rbac/check`、`GET /api/v1/rbac/menus` |

> 说明：权限声明的读取方式为遍历 `route.dependant.dependencies`，读取依赖函数上的 `required_permission` 属性（由 `require_permission` 工厂通过 `setattr` 写入）。`test/test_api_permission_map.py::test_route_permission_map_matches_prd` 断言实际路由集合与下方期望映射完全一致，且未声明权限码的路由其权限列表为空。

## 二、Agent — 前缀 `/api/v1/agents`

| 方法 | 完整路径 | 所需权限码 | 处理函数 | 接口说明 |
|------|----------|------------|----------|----------|
| POST | `/api/v1/agents` | `agent:create` | `create_agent` | 创建Agent |
| GET | `/api/v1/agents` | `agent:list` | `list_agents` | Agent列表 |
| GET | `/api/v1/agents/{agent_id}` | `agent:read` | `get_agent` | Agent详情 |
| PUT | `/api/v1/agents/{agent_id}` | `agent:update` | `update_agent` | 更新Agent |
| DELETE | `/api/v1/agents/{agent_id}` | `agent:delete` | `delete_agent` | 删除Agent |
| POST | `/api/v1/agents/{agent_id}/start` | `agent:start` | `start_agent` | 启动Agent |
| POST | `/api/v1/agents/{agent_id}/stop` | `agent:stop` | `stop_agent` | 停止Agent |
| POST | `/api/v1/agents/{agent_id}/publish` | `agent:publish` | `publish_agent` | 发布版本 |
| GET | `/api/v1/agents/{agent_id}/versions` | `agent:read` | `get_versions` | 版本列表 |
| POST | `/api/v1/agents/{agent_id}/rollback` | `agent:rollback` | `rollback_agent` | 回滚版本 |

## 三、模型供应商 — 前缀 `/api/v1/providers`

| 方法 | 完整路径 | 所需权限码 | 处理函数 | 接口说明 |
|------|----------|------------|----------|----------|
| POST | `/api/v1/providers` | `provider:create` | `create_provider` | 创建供应商 |
| GET | `/api/v1/providers` | `provider:list` | `list_providers` | 供应商列表 |
| GET | `/api/v1/providers/{provider_id}` | `provider:read` | `get_provider` | 供应商详情 |
| PUT | `/api/v1/providers/{provider_id}` | `provider:update` | `update_provider` | 更新供应商 |
| DELETE | `/api/v1/providers/{provider_id}` | `provider:delete` | `delete_provider` | 删除供应商 |
| POST | `/api/v1/providers/{provider_id}/test` | `provider:test` | `test_connection` | 测试连接 |

## 四、模型 — 前缀 `/api/v1/models`

| 方法 | 完整路径 | 所需权限码 | 处理函数 | 接口说明 |
|------|----------|------------|----------|----------|
| POST | `/api/v1/models` | `model:create` | `create_model` | 添加模型 |
| GET | `/api/v1/models` | `model:list` | `list_models` | 模型列表 |
| GET | `/api/v1/models/{model_id}` | `model:read` | `get_model` | 模型详情 |
| PUT | `/api/v1/models/{model_id}` | `model:update` | `update_model` | 更新模型 |
| DELETE | `/api/v1/models/{model_id}` | `model:delete` | `delete_model` | 删除模型 |

## 五、Prompt — 前缀 `/api/v1/prompts`

| 方法 | 完整路径 | 所需权限码 | 处理函数 | 接口说明 |
|------|----------|------------|----------|----------|
| POST | `/api/v1/prompts` | `prompt:create` | `create_prompt` | 创建Prompt |
| GET | `/api/v1/prompts` | `prompt:list` | `list_prompts` | Prompt列表 |
| GET | `/api/v1/prompts/{prompt_id}` | `prompt:read` | `get_prompt` | Prompt详情 |
| PUT | `/api/v1/prompts/{prompt_id}` | `prompt:update` | `update_prompt` | 更新Prompt |
| DELETE | `/api/v1/prompts/{prompt_id}` | `prompt:delete` | `delete_prompt` | 删除Prompt |
| POST | `/api/v1/prompts/{prompt_id}/publish` | `prompt:publish` | `publish_prompt` | 发布新版本 |
| GET | `/api/v1/prompts/{prompt_id}/versions` | `prompt:read` | `get_versions` | 版本列表 |
| POST | `/api/v1/prompts/{prompt_id}/rollback` | `prompt:rollback` | `rollback_prompt` | 回滚版本 |

## 六、知识库 — 前缀 `/api/v1/knowledge-bases`

| 方法 | 完整路径 | 所需权限码 | 处理函数 | 接口说明 |
|------|----------|------------|----------|----------|
| POST | `/api/v1/knowledge-bases` | `knowledge:create` | `create_kb` | 创建知识库 |
| GET | `/api/v1/knowledge-bases` | `knowledge:list` | `list_kbs` | 知识库列表 |
| GET | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:read` | `get_kb` | 知识库详情 |
| PUT | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:update` | `update_kb` | 更新知识库 |
| PUT | `/api/v1/knowledge-bases/{kb_id}/config` | `knowledge:config` | `update_kb_config` | 更新分段/检索配置 |
| DELETE | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:delete` | `delete_kb` | 删除知识库 |
| POST | `/api/v1/knowledge-bases/{kb_id}/documents` | `knowledge:doc_upload` | `upload_document` | 上传文档（另注入 `get_current_user` 记录上传者 ID） |
| GET | `/api/v1/knowledge-bases/{kb_id}/documents` | `knowledge:read` | `list_documents` | 文档列表 |
| DELETE | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}` | `knowledge:doc_delete` | `delete_document` | 删除文档 |
| POST | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/retry` | `knowledge:doc_retry` | `retry_document` | 重试失败文档 |
| GET | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/segments` | `knowledge:read` | `list_document_segments` | 文档分段列表 |
| GET | `/api/v1/knowledge-bases/{kb_id}/segments` | `knowledge:read` | `list_segments` | 分段列表 |
| PUT | `/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:segment_update` | `update_segment` | 编辑分段 |
| DELETE | `/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:segment_delete` | `delete_segment` | 删除分段 |
| POST | `/api/v1/knowledge-bases/{kb_id}/retrieval-test` | `knowledge:retrieval_test` | `retrieval_test` | 检索测试 |

## 七、工具 — 前缀 `/api/v1/tools`

| 方法 | 完整路径 | 所需权限码 | 处理函数 | 接口说明 |
|------|----------|------------|----------|----------|
| POST | `/api/v1/tools` | `tool:create` | `create_tool` | 注册工具 |
| GET | `/api/v1/tools` | `tool:list` | `list_tools` | 工具列表 |
| GET | `/api/v1/tools/{tool_id}` | `tool:read` | `get_tool` | 工具详情 |
| PUT | `/api/v1/tools/{tool_id}` | `tool:update` | `update_tool` | 更新工具 |
| DELETE | `/api/v1/tools/{tool_id}` | `tool:delete` | `delete_tool` | 删除工具 |
| POST | `/api/v1/tools/{tool_id}/enable` | `tool:enable` | `enable_tool` | 启用工具 |
| POST | `/api/v1/tools/{tool_id}/disable` | `tool:disable` | `disable_tool` | 禁用工具 |
| POST | `/api/v1/tools/{tool_id}/test` | `tool:test` | `test_tool` | 测试工具 |

## 八、用户管理 — 前缀 `/api/v1/users`

| 方法 | 完整路径 | 所需权限码 | 处理函数 | 接口说明 |
|------|----------|------------|----------|----------|
| POST | `/api/v1/users` | `user:create` | `create_user` | 创建用户 |
| GET | `/api/v1/users/search` | `user:list` | `list_search_results` | 分页搜索用户 |
| GET | `/api/v1/users/me` | 仅需登录（无权限码） | `get_me` | 获取当前登录用户信息 |
| GET | `/api/v1/users/{user_id}` | `user:read` | `get_user` | 用户详情（含角色） |
| GET | `/api/v1/users` | `user:list` | `list_users` | 用户列表 |
| PUT | `/api/v1/users/{user_id}/roles` | `user:assign_role` | `user_assign_roles` | 给用户分配角色 |
| GET | `/api/v1/users/{user_id}/roles` | `user:read` | `get_user_roles_list` | 查看用户的角色列表 |
| DELETE | `/api/v1/users/{user_id}` | `user:delete` | `delete_user` | 删除用户（另注入 `get_current_user` 用于禁止删除自身） |

实现说明：

- `/users/me` 不声明权限码，仅依赖 `get_current_user`，返回 `UserRead`（`id/username/email/is_active`）。
- `DELETE /users/{user_id}` 在路由级权限依赖之外，接口参数还注入 `current_user: User = Depends(get_current_user)`，将 `current_user.id` 传入 `UserService.delete_user(..., current_user_id=...)` 以执行禁删自身校验。
- 路由声明顺序：`/search`、`/me` 位于 `/{user_id}` 之前，保证静态路径优先匹配。

## 九、角色管理 — 前缀 `/api/v1/roles`

| 方法 | 完整路径 | 所需权限码 | 处理函数 | 接口说明 |
|------|----------|------------|----------|----------|
| GET | `/api/v1/roles/search` | `role:list` | `list_search_results` | 分页搜索角色 |
| POST | `/api/v1/roles` | `role:create` | `create_role` | 创建角色 |
| GET | `/api/v1/roles/{role_id}` | `role:read` | `get_role` | 角色详情（含权限列表） |
| GET | `/api/v1/roles/` | `role:list` | `get_roles` | 角色列表 |
| PUT | `/api/v1/roles/{role_id}` | `role:update` | `update_role` | 更新角色 |
| DELETE | `/api/v1/roles/{role_id}` | `role:delete` | `delete_role` | 删除角色 |
| PUT | `/api/v1/roles/{role_id}/permissions` | `role:assign_permission` | `update_role_permissions` | 给角色分配权限 |

实现说明：

- 角色全量列表注册路径带尾斜杠：`GET /api/v1/roles/`（与 `GET /api/v1/roles/search`、`GET /api/v1/roles/{role_id}` 共存）。
- `/roles/search` 声明在 `/{role_id}` 之前，避免 `search` 被当作路径参数。
- 创建/更新/分配权限接口返回 `RoleRead`，其中嵌套 `permissions` 列表。

## 十、权限管理 — 前缀 `/api/v1/permissions`

| 方法 | 完整路径 | 所需权限码 | 处理函数 | 接口说明 |
|------|----------|------------|----------|----------|
| GET | `/api/v1/permissions/search` | `permission:list` | `list_search_results` | 分页搜索权限 |
| GET | `/api/v1/permissions/{permission_id}` | `permission:read` | `get_permission` | 获取权限详情 |
| GET | `/api/v1/permissions/` | `permission:list` | `list_permissions` | 获取所有权限列表 |
| POST | `/api/v1/permissions` | `permission:create` | `create_permission` | 创建权限 |
| PUT | `/api/v1/permissions/{permission_id}` | `permission:update` | `update_permission` | 更新权限 |
| DELETE | `/api/v1/permissions/{permission_id}` | `permission:delete` | `delete_permission` | 删除权限 |

实现说明：

- 权限全量列表注册路径带尾斜杠：`GET /api/v1/permissions/`。
- `/permissions/search` 声明在 `/{permission_id}` 之前。

## 十一、智能助手 — 前缀 `/api/v1/assistant`

| 方法 | 完整路径 | 所需权限码 | 处理函数 | 接口说明 |
|------|----------|------------|----------|----------|
| GET | `/api/v1/assistant/models` | `assistant:chat` | `list_assistant_models` | 助手可用模型列表（仅 `status=available`，默认模型置前） |
| POST | `/api/v1/assistant/chat` | `assistant:chat` | `chat` | 单次非流式大模型对话（MVP，无记忆/RAG/Tool/MCP） |

实现说明：

- 凭证优先级：平台模型所属供应商真实密钥（`api_key` 非空且非 `sk-demo-*`、`endpoint` 非空）> 环境变量 `OPENAI_API_KEY`（此时固定使用 `OPENAI_MODEL`，响应 `source="env"`）> 业务码 `52001`。
- 业务错误：`52001` 未配置 Key、`52002` 模型不存在或不可用、`52003` 调用失败、`52004` 超时、`52005` 空回复；均返回 HTTP 200 + 业务码。
- 系统提示词由服务端固定注入，`ChatMessage` 仅允许 `user` / `assistant` 角色；`messages` 长度 1~20 条、单条 1~4000 字，超出返回 422。

## 十二、RBAC 自服务 — 前缀 `/api/v1/rbac`

| 方法 | 完整路径 | 所需权限码 | 处理函数 | 接口说明 |
|------|----------|------------|----------|----------|
| GET | `/api/v1/rbac/me` | 仅需登录（无权限码） | `get_rbac_profile` | 当前用户授权画像（角色、权限码、菜单访问权限） |
| POST | `/api/v1/rbac/check` | 仅需登录（无权限码） | `check_rbac_permissions` | 校验当前用户是否具备指定操作权限码 |
| GET | `/api/v1/rbac/menus` | 仅需登录（无权限码） | `get_rbac_menus` | 当前用户 16 项菜单的访问权限 |

实现说明：

- 三个接口仅依赖 `get_current_user`，只返回/判断当前登录用户自身授权信息，因此不声明权限码。
- `POST /rbac/check` 请求体 `{codes: string[], require_all: bool = true}`，返回 `{allowed, is_superuser, require_all, results}`；权限不足返回 HTTP 200 + `allowed=false`，未登录返回 401，空/空白权限码返回 422。
- 接口契约与扩展说明见 [RBAC 模块后端开发手册](./RBAC_MODULE_DEVELOPMENT_MANUAL.md)。

## 十三、公开路由与仅登录路由

### 13.1 公开路由（无需登录、无权限码）

| 方法 | 完整路径 | 处理函数 | 模块 | 说明 |
|------|----------|----------|------|------|
| GET | `/health` | `root` | `src/main.py` | 健康检查，返回 `{"status": "ok"}` |
| GET | `/api/v1/captcha` | `get_captcha` | captcha | 获取验证码（`key` + base64 图片） |
| POST | `/api/v1/captcha` | `verify_captcha` | captcha | 验证验证码 |
| POST | `/api/v1/auth/login` | `login` | auth | 用户登录 |

### 13.2 仅需登录路由（无权限码，需携带有效 Bearer token）

| 方法 | 完整路径 | 认证依赖 | 处理函数 | 说明 |
|------|----------|----------|----------|------|
| POST | `/api/v1/auth/logout` | `get_logout_current_user` + `get_current_token_payload` | `logout` | 退出登录：jti 写入黑名单，重复登出幂等成功 |
| GET | `/api/v1/auth/me` | `get_current_user` | `get_me` | 获取当前用户信息、角色与权限码 |
| GET | `/api/v1/users/me` | `get_current_user` | `get_me` | 获取当前登录用户基本信息（保留既有接口） |
| GET | `/api/v1/rbac/me` | `get_current_user` | `get_rbac_profile` | 当前用户角色、权限码与菜单访问画像 |
| POST | `/api/v1/rbac/check` | `get_current_user` | `check_rbac_permissions` | 当前用户操作权限校验（支持全部/任一模式） |
| GET | `/api/v1/rbac/menus` | `get_current_user` | `get_rbac_menus` | 当前用户菜单访问权限 |

### 13.3 访问级别汇总

| 访问级别 | 接口 |
|----------|------|
| 公开（无需登录） | `GET /health`、`GET /api/v1/captcha`、`POST /api/v1/captcha`、`POST /api/v1/auth/login` |
| 仅需登录（自服务） | `POST /api/v1/auth/logout`、`GET /api/v1/auth/me`、`GET /api/v1/users/me`、`GET /api/v1/rbac/me`、`POST /api/v1/rbac/check`、`GET /api/v1/rbac/menus` |
| 需要登录 + 权限码 | 上表 74 条业务及管理路由（Agent / Provider / Model / Prompt / Knowledge / Tool / User / Role / Permission / Assistant） |

## 十四、前端联动权限依赖（使用说明）

以下组合来自 PRD §4.3.3，属于页面同时调用多个接口时的使用时依赖；**每个接口仍按上表独立校验**，后端不做组合权限判断：

- 用户管理页「分配角色」弹窗：`user:assign_role` + `role:list` + `user:read`。
- 角色管理页「分配权限」弹窗：`role:assign_permission` + `permission:list`。
- Agent 编辑页：`agent:read` + `agent:update`；详情/版本页：`agent:read`。
- 模型创建页：`model:create` + `provider:list`；模型编辑页：`model:read` + `provider:list` + `model:update`。
- Prompt 编辑页：`prompt:read` + `prompt:update`；「保存并发布」另需 `prompt:publish`。
- 知识库测试页：`knowledge:read` + `knowledge:retrieval_test`。
- 工具详情页：`tool:read`；「测试工具」需 `tool:test`。
- 系统管理各页读取接口分别校验：用户 `user:list`、角色 `role:list`、权限 `permission:list`。
- 智能助手页：菜单与路由需 `assistant:chat`，模型下拉与对话请求同样由 `assistant:chat` 保护。

前端路由与菜单守卫只做体验层拦截，真正的权限边界始终以后端接口鉴权为准。

## 十五、自动化校验

`test/test_api_permission_map.py` 包含以下断言：

1. **`test_route_permission_map_matches_prd`**：从 `app.routes` 发现所有 `APIRoute`，按 `(method, route.path)` 与 `EXPECTED_PERMISSION_MAP` 比对：
   - 路由集合必须完全一致（多一条或少一条都失败）；
   - 未声明权限码路由收集到的 `required_permission` 权限码列表必须为空（认证依赖本身仍存在）；
   - 有权限码路由必须恰好声明该权限码，且权限码存在于 `get_builtin_permission_codes()`。
2. **`test_all_protected_routes_return_401_without_token`**：遍历全部声明了权限码的路由，将路径参数替换为 `1`，无 token 请求必须返回 HTTP 401 且响应体 `code == 401`。
3. **`test_public_routes_accessible_without_token`**：验证 `/health`、`/captcha` GET/POST、`/auth/login` 无 token 不被 401 拦截（登录以无效验证码请求返回业务码 `10001`、HTTP 200）。
