# 辰光Agent平台 需求规格说明书 V2（PROJECT_SPEC_V2）

| 项目 | 内容 |
|------|------|
| 文档版本 | V2.0（初稿） |
| 编写日期 | 2026-12-17 |
| 文档状态 | 已通过用户审查（2026-12-17） |
| 基线文档 | `docs/PROJECT_SPEC.md`（V1） |
| 本期范围 | RBAC 模块（认证 + 授权）完整闭环；智能助手仅做后续规划占位 |
| 目标读者 | 后端开发、前端开发、测试、项目负责人 |

---

## 一、背景与目标

### 1.1 项目现状（基于代码核对）

辰光Agent平台后端基于 FastAPI + SQLAlchemy 异步架构，前端基于 React 19 + TypeScript + Vite，已实现以下业务模块：认证（auth）、验证码（captcha）、用户（user）、角色（role）、权限（permission）、模型供应商（provider）、模型（model）、Prompt（prompt）、知识库（knowledge）、工具（tool）、Agent（agent）。

经核对，RBAC 相关现状如下：

| 能力 | 现状 | 缺口 |
|------|------|------|
| 数据模型 | `User / Role / Permission` 及 `user_roles`、`role_permissions` 已建表 | 模型可复用，无需新增表 |
| 登录认证 | `POST /api/v1/auth/login` 已有验证码校验、bcrypt 密码校验、JWT 签发（30 分钟） | 无 `jti`、无登出接口、登出仅前端清除 token，令牌在有效期内仍可用 |
| 登录态校验 | `src/core/deps.py:get_current_user` 已实现 | 全项目仅 `/users/me` 与知识库上传接口使用，其余 70+ 业务接口未鉴权 |
| 授权 | 无 | 无权限码规范、无接口鉴权依赖、无权限数据初始化、无「当前用户权限」接口 |
| 前端权限 | `AuthGuard` 仅判断本地是否存在 token；菜单写死在 `DashboardLayout` | 无菜单过滤、无路由级权限、无按钮级权限、无 403 处理 |
| 权限种子数据 | `init_data.py` 仅有粗粒度权限（如 `agent:*`、`user:list`） | 需替换为细粒度 `模块:动作` 权限目录并支持幂等同步 |

### 1.2 本期目标

1. 打通 **认证（登录 → 携带令牌访问 → 登出令牌失效）** 完整链路。
2. 打通 **授权（角色绑定权限 → 接口按权限码校验 → 前端按权限控制菜单/路由/按钮）** 完整闭环。
3. 将平台全部受保护业务接口纳入统一鉴权，未登录返回 401、无权限返回 403。
4. 权限变更（用户角色、角色权限）在用户下一次请求时立即生效，无需重新登录。
5. 保持现有业务接口的请求/响应数据结构不变，仅新增鉴权层与少量认证接口。

### 1.3 术语

| 术语 | 说明 |
|------|------|
| 认证（Authentication） | 确认请求者身份，即「登录 / 登录态校验」 |
| 授权（Authorization） | 判断已登录用户是否拥有操作某资源的权限 |
| 权限点（Permission） | 最小授权单元，格式为 `模块:动作`，如 `agent:create` |
| 超级管理员 | `User.is_superuser = true` 的用户，绕过所有权限码校验 |
| 公开接口 | 无需登录即可访问的接口（健康检查、验证码、登录） |
| 自服务接口 | 仅需登录、无需权限码的接口（当前用户信息、登出） |

---

## 二、范围

### 2.1 本期包含（In Scope）

1. **认证增强**
   - JWT 增加 `jti` 声明；新增 `POST /api/v1/auth/logout`，将当前令牌加入 Redis 黑名单直至过期。
   - 新增 `GET /api/v1/auth/me`，返回当前用户、角色、权限码集合。
   - `get_current_user` 增加令牌黑名单校验与统一 401 行为。
2. **授权闭环**
   - 定义 `模块:动作` 细粒度权限编码规范与完整权限点目录（69 个）。
   - 新增统一权限校验依赖 `require_permission(code)`，应用到全部受保护接口。
   - 超级管理员绕过权限校验；多角色权限取并集。
3. **权限数据初始化与同步**
   - 权限目录单一数据源、幂等同步；清理已废弃的通配权限。
   - 内置角色 `admin`（全部权限）、`operator`（只读权限）的初始化与升级。
4. **前端权限控制**
   - 登录后/应用启动时拉取 `/auth/me`，建立权限上下文。
   - 侧边栏菜单按权限过滤、路由按权限守卫（含 403 页面）、操作按钮按权限显隐。
   - 401 自动清理登录态并跳转 `/login`；403 不登出、提示无权限。
   - Mock 模式兼容权限控制逻辑。
5. **测试与验收**
   - 后端认证、授权、接口覆盖测试；前端构建与手工验收用例。

### 2.2 本期不包含（Out of Scope）

1. **智能助手**：仅在本 PRD 第五章做规划占位，不设计接口、页面、数据表，不排期实现。
2. **完整认证加固**：refresh token、会话列表与踢下线、登录审计日志、密码策略、登录失败锁定、验证码策略调整等（归属方案 B）。
3. **数据权限 / 多租户**：不做「仅本人 / 本部门」数据范围过滤，不做租户隔离（归属方案 C）。
4. **菜单管理、按钮权限配置化**：前端路由与菜单权限映射写在代码中，不做动态菜单/按钮管理后台。
5. **未实现业务模块的后端接口**：对话日志、数据统计、API 密钥、审计日志、告警规则、系统配置目前仅前端页面，本期只预留页面级权限码，不补后端接口。
6. **修改现有业务接口的请求/响应数据结构与业务逻辑**（鉴权失败响应除外）。

### 2.3 反目标（Anti-Goals）

1. 不在令牌中固化权限清单（会导致权限变更需重新登录，违背即时生效目标）。
2. 不做通配符权限匹配（如 `agent:*`），避免权限语义模糊和越权风险。
3. 不让业务接口保留「无鉴权可访问」的例外，除明确列出的公开/自服务接口外。
4. 不改变现有统一响应信封 `{code, message, data}`。

---

## 三、方案选型与已确认决策

### 3.1 备选方案

| 方案 | 内容 | 取舍 | 结论 |
|------|------|------|------|
| **A（已选）** | 保留现有用户/角色/权限模型与登录流程，补齐授权闭环、全接口鉴权、前端权限控制，认证做必要加固（登出令牌失效、权限即时生效） | 工作量适中，直接解决当前「有 RBAC 骨架但无授权」的核心问题 | ✅ 采用 |
| B | 在 A 基础上扩展完整认证体系（refresh token、会话管理、登录审计、密码策略、锁定等） | 范围大、周期长，超出当前最迫切需求 | 后续按需迭代 |
| C | 重新设计 RBAC（菜单权限、数据权限范围、多租户） | 改动模型与全量业务查询，成本高，当前无明确场景 | 不采用 |

### 3.2 已确认的关键决策

| 决策项 | 决策结果 | 理由 |
|--------|----------|------|
| 权限粒度 | **细粒度 `模块:动作`**，每个接口/关键操作对应权限点 | 可精确控制「能看不能改」「能改不能删」，前端按钮级控制可直接映射 |
| 通配权限 | 废弃 `agent:*` 等通配写法，改为精确匹配 | 语义明确、校验逻辑可控、便于审计 |
| 权限校验位置 | 后端每个受保护接口通过 FastAPI 依赖声明所需权限码 | 声明式、与现有 `Depends` 架构一致、易审查 |
| 权限数据来源 | 每次请求从数据库读取用户→角色→权限（不使用跨请求缓存） | 权限变更即时生效 |
| 超级管理员 | `is_superuser=true` 跳过权限校验；`/auth/me` 返回全部权限码 | 保证系统管理员始终可管理平台 |
| 数据模型 | 不新增/修改表字段 | 现有 `User / Role / Permission` 模型已满足需求 |
| 智能助手 | 本轮仅占位规划，不实现 | 需求未明确，且用户确认后续再实现 |

---

## 四、RBAC 功能需求

### 4.1 权限模型

保持现有模型不变：

```
User ──M:N（user_roles）──> Role ──M:N（role_permissions）──> Permission
```

- `User`：`username`（唯一）、`email`（唯一）、`hashed_password`、`is_active`、`is_superuser`、`last_login`、`roles`
- `Role`：`code`（唯一）、`name`、`description`、`permissions`
- `Permission`：`code`（唯一，即权限码）、`name`、`description`

授权规则：

1. 用户的有效权限集合 = 其所有已分配角色所关联的全部权限码的**并集**。
2. 用户没有任何角色时，有效权限集合为空（仅可访问登录/公开接口、自服务接口）。
3. `is_superuser = true` 的用户拥有全部权限，不受角色与权限点限制。
4. `is_active = false` 的用户无法登录；已登录用户被禁用后，后续请求立即返回 401。
5. 角色与权限点均支持通过现有管理接口增删改；自定义角色的权限分配即时生效。

### 4.2 认证需求

#### 4.2.1 登录流程（保持现有契约）

`POST /api/v1/auth/login`，请求体 `{username, password, captcha_key, captcha_code}`：

1. 校验验证码（Redis，5 分钟有效）。
2. 校验用户存在、账号启用、密码正确（bcrypt）。
3. 更新 `last_login`。
4. 签发 JWT：`HS256`，有效期 30 分钟，载荷包含 `sub`（用户 ID 字符串）、`username`、`email`、`jti`（唯一令牌 ID，UUID）、`iat`、`exp`。
5. 返回 `{access_token, token_type: "bearer"}`（结构不变）。

登录失败的既有业务错误码保持不变（HTTP 200 + 业务码）：

| code | 校验阶段 | 场景 |
|------|----------|------|
| 10001 | 验证码校验 | 验证码不存在或已过期 |
| 10002 | 验证码校验 / 账号校验 | 验证码错误（验证码阶段）；用户不存在（账号阶段） |
| 10003 | 密码校验 | 密码错误 |
| 10004 | 账号校验 | 用户已被禁用 |

> 说明：现有实现中 `10002` 同时用于「验证码错误」（`CaptchaService.verify_captcha`）与「用户不存在」（`AuthService.login`），属于既有约定。本期**不调整**登录/验证码接口的既有业务码，前端按 `message` 展示错误文案；后续如需统一编码可在认证加固阶段处理。

#### 4.2.2 登录态校验

- 请求头：`Authorization: Bearer <access_token>`。
- `get_current_user` 处理流程：
  1. 提取并解码 JWT；解码失败/过期 → 401。
  2. 令牌 `jti` 存在于 Redis 黑名单 → 401。
  3. 查询用户；用户不存在或 `is_active = false` → 401。
  4. 返回用户对象（含角色及权限）。
- **错误响应约定**：登录态校验失败返回 **HTTP 401**，响应体 `{code: 401, message: "未登录或 token 已过期" / "账号已被禁用" 等, data: null}`。
- **缺少 Authorization 头也必须走统一响应**：现有 `OAuth2PasswordBearer` 默认会直接抛出 FastAPI 原生 401（响应体为 `{"detail": "Not authenticated"}`），需关闭其自动报错（`auto_error=False`）或在依赖内/异常处理器中转换为统一信封，确保所有 401 响应均为 `{code, message, data}` 格式。
- 兼容旧令牌：升级前签发的令牌不含 `jti`，仍可在 30 分钟有效期内通过校验；登出时无法加入黑名单（自然过期），客户端本地清除即可。升级后新签发令牌必须包含 `jti`。

#### 4.2.3 登出与令牌失效

- 新增 `POST /api/v1/auth/logout`：
  - 需要登录（依赖 `get_current_user`，无需权限码）。
  - 将该令牌的 `jti` 写入 Redis：key 为 `auth:blacklist:{jti}`，TTL = 令牌剩余有效期（秒）；若已过期或剩余时间 ≤ 0 则无需写入。
  - 幂等：重复登出或令牌已在黑名单中仍返回成功。
  - 返回统一成功响应 `{code: 200, message: "success", data: true}`。
- 黑名单校验在 `get_current_user` 中执行，命中即返回 401。
- 本地开发使用 fakeredis，进程重启后黑名单清空（仅影响本地开发，生产环境使用真实 Redis）。

#### 4.2.4 当前用户信息与权限查询

- 新增 `GET /api/v1/auth/me`（需要登录，无需权限码），返回：

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "id": 1,
    "username": "admin",
    "email": "admin@example.com",
    "is_active": true,
    "is_superuser": true,
    "roles": [
      { "id": 1, "code": "admin", "name": "管理员" }
    ],
    "permissions": ["agent:list", "agent:read", "..."]
  }
}
```

- `permissions` 为该用户所有角色权限码去重排序后的数组；`is_superuser = true` 时返回**当前数据库中的全部权限码（包含内置与自定义权限点）**。
- 保留现有 `GET /api/v1/users/me` 不变（仅需登录）。

#### 4.2.5 接口访问级别

| 级别 | 接口 |
|------|------|
| 公开（无需登录） | `GET /health`、`GET /api/v1/captcha`、`POST /api/v1/captcha`、`POST /api/v1/auth/login` |
| 仅需登录（自服务） | `POST /api/v1/auth/logout`、`GET /api/v1/auth/me`、`GET /api/v1/users/me` |
| 需要登录 + 权限码 | 除上述外的全部 `/api/v1/**` 接口（详见 4.3.3） |

> 说明：FastAPI 自动生成的 `/docs`、`/redoc`、`/openapi.json` 保持框架默认行为，不在本次业务接口鉴权范围内。

### 4.3 授权需求

#### 4.3.1 权限编码规范

- 格式：`{模块}:{动作}`，全小写，使用下划线分隔多词动作，如 `agent:publish`、`knowledge:doc_upload`。
- 精确匹配，不支持通配符。
- 模块名使用业务域单数形式：`agent`、`model`、`provider`、`prompt`、`knowledge`、`tool`、`user`、`role`、`permission`、`conversation`、`analytics`、`api_key`、`audit`、`alert`、`system_setting`。
- 动作命名：查询用 `list`（列表）/`read`（详情），新增 `create`，更新 `update`，删除 `delete`，其余按业务动作命名（`start/stop/publish/rollback/test/enable/disable/assign_role/assign_permission/...`）。
- 权限 `code` 全局唯一（数据库已有唯一约束）。

#### 4.3.2 权限点目录（共 69 个）

**Agent（9）**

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

**模型供应商 Provider（6）**

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `provider:list` | 查看供应商列表 | 供应商分页列表 |
| `provider:read` | 查看供应商详情 | 供应商详情 |
| `provider:create` | 创建供应商 | 新建供应商 |
| `provider:update` | 编辑供应商 | 更新供应商 |
| `provider:delete` | 删除供应商 | 删除供应商 |
| `provider:test` | 测试供应商连接 | 连接测试 |

**模型 Model（5）**

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `model:list` | 查看模型列表 | 模型分页列表 |
| `model:read` | 查看模型详情 | 模型详情、测试页查看 |
| `model:create` | 添加模型 | 新增模型 |
| `model:update` | 编辑模型 | 更新模型 |
| `model:delete` | 删除模型 | 删除模型 |

**Prompt（7）**

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `prompt:list` | 查看Prompt列表 | Prompt 分页列表 |
| `prompt:read` | 查看Prompt详情 | 详情、版本列表查看 |
| `prompt:create` | 创建Prompt | 新建 Prompt |
| `prompt:update` | 编辑Prompt | 更新 Prompt |
| `prompt:delete` | 删除Prompt | 删除 Prompt |
| `prompt:publish` | 发布Prompt版本 | 发布新版本 |
| `prompt:rollback` | 回滚Prompt版本 | 回滚到历史版本 |

**知识库 Knowledge（12）**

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

**工具 Tool（8）**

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

**用户管理 User（5）**

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `user:list` | 查看用户列表 | 用户分页列表 |
| `user:read` | 查看用户详情 | 用户详情、用户角色列表 |
| `user:create` | 创建用户 | 新建用户 |
| `user:delete` | 删除用户 | 删除用户 |
| `user:assign_role` | 分配用户角色 | 给用户分配角色 |

**角色管理 Role（6）**

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `role:list` | 查看角色列表 | 角色分页列表 |
| `role:read` | 查看角色详情 | 角色详情 |
| `role:create` | 创建角色 | 新建角色 |
| `role:update` | 编辑角色 | 更新角色名称/描述 |
| `role:delete` | 删除角色 | 删除角色 |
| `role:assign_permission` | 分配角色权限 | 设置角色拥有的权限点 |

**权限管理 Permission（5）**

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `permission:list` | 查看权限列表 | 权限分页列表、全量列表 |
| `permission:read` | 查看权限详情 | 权限详情 |
| `permission:create` | 创建权限 | 新建权限点 |
| `permission:update` | 编辑权限 | 更新权限名称/描述 |
| `permission:delete` | 删除权限 | 删除权限点 |

**前端页面级权限（6，对应后端接口待实现模块）**

| 权限编码 | 名称 | 说明 |
|----------|------|------|
| `conversation:list` | 查看对话日志 | 控制对话日志菜单与页面 |
| `analytics:view` | 查看数据统计 | 控制数据统计菜单与页面 |
| `api_key:list` | 查看API密钥 | 控制 API 密钥菜单与页面 |
| `audit:list` | 查看审计日志 | 控制审计日志菜单与页面 |
| `alert:list` | 查看告警规则 | 控制告警规则菜单与页面 |
| `system_setting:read` | 查看系统配置 | 控制系统配置菜单与页面 |

> 说明：前端页面级权限当前仅用于菜单与路由控制；这些模块后端接口实现后，再按同一规范补充接口级权限校验。通过界面创建的「自定义权限码」不会自动保护任何接口，仅作为后续扩展或数据储备。

#### 4.3.3 接口 - 权限映射（全部受保护接口）

**Agent — `/api/v1/agents`**

| 方法 | 路径 | 权限码 |
|------|------|--------|
| POST | `/agents` | `agent:create` |
| GET | `/agents` | `agent:list` |
| GET | `/agents/{agent_id}` | `agent:read` |
| PUT | `/agents/{agent_id}` | `agent:update` |
| DELETE | `/agents/{agent_id}` | `agent:delete` |
| POST | `/agents/{agent_id}/start` | `agent:start` |
| POST | `/agents/{agent_id}/stop` | `agent:stop` |
| POST | `/agents/{agent_id}/publish` | `agent:publish` |
| GET | `/agents/{agent_id}/versions` | `agent:read` |
| POST | `/agents/{agent_id}/rollback` | `agent:rollback` |

**供应商 — `/api/v1/providers`**

| 方法 | 路径 | 权限码 |
|------|------|--------|
| POST | `/providers` | `provider:create` |
| GET | `/providers` | `provider:list` |
| GET | `/providers/{provider_id}` | `provider:read` |
| PUT | `/providers/{provider_id}` | `provider:update` |
| DELETE | `/providers/{provider_id}` | `provider:delete` |
| POST | `/providers/{provider_id}/test` | `provider:test` |

**模型 — `/api/v1/models`**

| 方法 | 路径 | 权限码 |
|------|------|--------|
| POST | `/models` | `model:create` |
| GET | `/models` | `model:list` |
| GET | `/models/{model_id}` | `model:read` |
| PUT | `/models/{model_id}` | `model:update` |
| DELETE | `/models/{model_id}` | `model:delete` |

**Prompt — `/api/v1/prompts`**

| 方法 | 路径 | 权限码 |
|------|------|--------|
| POST | `/prompts` | `prompt:create` |
| GET | `/prompts` | `prompt:list` |
| GET | `/prompts/{prompt_id}` | `prompt:read` |
| PUT | `/prompts/{prompt_id}` | `prompt:update` |
| DELETE | `/prompts/{prompt_id}` | `prompt:delete` |
| POST | `/prompts/{prompt_id}/publish` | `prompt:publish` |
| GET | `/prompts/{prompt_id}/versions` | `prompt:read` |
| POST | `/prompts/{prompt_id}/rollback` | `prompt:rollback` |

**知识库 — `/api/v1/knowledge-bases`**

| 方法 | 路径 | 权限码 |
|------|------|--------|
| POST | `/knowledge-bases` | `knowledge:create` |
| GET | `/knowledge-bases` | `knowledge:list` |
| GET | `/knowledge-bases/{kb_id}` | `knowledge:read` |
| PUT | `/knowledge-bases/{kb_id}` | `knowledge:update` |
| PUT | `/knowledge-bases/{kb_id}/config` | `knowledge:config` |
| DELETE | `/knowledge-bases/{kb_id}` | `knowledge:delete` |
| POST | `/knowledge-bases/{kb_id}/documents` | `knowledge:doc_upload` |
| GET | `/knowledge-bases/{kb_id}/documents` | `knowledge:read` |
| DELETE | `/knowledge-bases/{kb_id}/documents/{doc_id}` | `knowledge:doc_delete` |
| POST | `/knowledge-bases/{kb_id}/documents/{doc_id}/retry` | `knowledge:doc_retry` |
| GET | `/knowledge-bases/{kb_id}/documents/{doc_id}/segments` | `knowledge:read` |
| GET | `/knowledge-bases/{kb_id}/segments` | `knowledge:read` |
| PUT | `/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:segment_update` |
| DELETE | `/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:segment_delete` |
| POST | `/knowledge-bases/{kb_id}/retrieval-test` | `knowledge:retrieval_test` |

**工具 — `/api/v1/tools`**

| 方法 | 路径 | 权限码 |
|------|------|--------|
| POST | `/tools` | `tool:create` |
| GET | `/tools` | `tool:list` |
| GET | `/tools/{tool_id}` | `tool:read` |
| PUT | `/tools/{tool_id}` | `tool:update` |
| DELETE | `/tools/{tool_id}` | `tool:delete` |
| POST | `/tools/{tool_id}/enable` | `tool:enable` |
| POST | `/tools/{tool_id}/disable` | `tool:disable` |
| POST | `/tools/{tool_id}/test` | `tool:test` |

**用户 — `/api/v1/users`**

| 方法 | 路径 | 权限码 |
|------|------|--------|
| POST | `/users` | `user:create` |
| GET | `/users/search` | `user:list` |
| GET | `/users/me` | 仅需登录 |
| GET | `/users/{user_id}` | `user:read` |
| GET | `/users` | `user:list` |
| PUT | `/users/{user_id}/roles` | `user:assign_role` |
| GET | `/users/{user_id}/roles` | `user:read` |
| DELETE | `/users/{user_id}` | `user:delete` |

**角色 — `/api/v1/roles`**

| 方法 | 路径 | 权限码 |
|------|------|--------|
| GET | `/roles/search` | `role:list` |
| POST | `/roles` | `role:create` |
| GET | `/roles/{role_id}` | `role:read` |
| GET | `/roles/` | `role:list` |
| PUT | `/roles/{role_id}` | `role:update` |
| DELETE | `/roles/{role_id}` | `role:delete` |
| PUT | `/roles/{role_id}/permissions` | `role:assign_permission` |

**权限 — `/api/v1/permissions`**

| 方法 | 路径 | 权限码 |
|------|------|--------|
| GET | `/permissions/search` | `permission:list` |
| GET | `/permissions/{permission_id}` | `permission:read` |
| GET | `/permissions/` | `permission:list` |
| POST | `/permissions` | `permission:create` |
| PUT | `/permissions/{permission_id}` | `permission:update` |
| DELETE | `/permissions/{permission_id}` | `permission:delete` |

**前端联动权限依赖说明**

- 用户管理页「分配角色」弹窗会调用角色全量列表（`role:list`）与用户详情（`user:read`），操作按钮需要 `user:assign_role`；**实际使用该功能要求同时具备 `user:assign_role`、`role:list`、`user:read`**。接口层仍各自按上表独立校验。
- 角色管理页「分配权限」弹窗会调用权限全量列表（`permission:list`），操作按钮需要 `role:assign_permission`；**实际使用该功能要求同时具备 `role:assign_permission`、`permission:list`**。
- 页面进入时可能同时调用多个查询接口，角色需同时具备对应权限，否则页面局部请求 403：
  - Agent 编辑页需 `agent:read`（回填详情）+ `agent:update`；Agent 详情/版本页需 `agent:read`。
  - 模型创建页加载供应商下拉需 `provider:list`，因此需 `model:create` + `provider:list`；模型编辑页需 `model:read` + `provider:list` + `model:update`。
  - Prompt 编辑页需 `prompt:read`（回填详情）+ `prompt:update`；执行「保存并发布」另需 `prompt:publish`。
  - 知识库测试页加载知识库信息需 `knowledge:read`，执行检索测试需 `knowledge:retrieval_test`，因此需同时具备二者。
  - 工具详情页需 `tool:read`，执行「测试工具」需 `tool:test`。
  - 系统管理各页的读取接口分别按上表校验（用户列表/搜索 `user:list`，角色列表/搜索 `role:list`，权限列表/搜索 `permission:list`）。
- 前端路由守卫只做体验层拦截，**真正的权限边界始终以后端接口鉴权为准**。

#### 4.3.4 鉴权执行流程

1. 接口通过依赖声明所需权限码，如 `Depends(require_permission("agent:create"))`。
2. `require_permission(code)` 内部依赖 `get_current_user`：
   - 未登录/令牌无效/已登出/账号禁用 → 抛出认证异常，HTTP 401，`code=401`。
3. 若 `user.is_superuser = true` → 直接放行。
4. 读取用户角色及角色权限码集合；若包含 `code` → 放行。
5. 否则 → 抛出权限异常，**HTTP 403**，响应体 `{code: 403, message: "无权限执行该操作", data: null}`。

**异常处理约定**

- 扩展 `BizException` 支持可选 HTTP 状态码（默认 200，保持现有业务异常行为不变）；认证/授权异常分别以 HTTP 401/403 返回，响应体结构仍为 `{code, message, data}`。
- 前端拦截器同时兼容「HTTP 状态码」与「响应体 code」两种判定（401 → 清登录态跳 `/login`；403 → 提示无权限）。

#### 4.3.5 超级管理员

- `User.is_superuser = true`（现有种子管理员 `admin`）：
  - 所有受保护接口直接放行，不受角色/权限点限制。
  - `GET /auth/me` 返回 `is_superuser: true` 且 `permissions` 包含当前数据库中的全部权限码（含内置与自定义）。
  - 前端以 `is_superuser` 判定拥有全部权限（所有菜单/路由/按钮可见可用）。
- 普通用户即使被分配 `admin` 角色，也仅按该角色实际绑定的权限码判定；`is_superuser` 是唯一绕过标志。

#### 4.3.6 权限变更即时生效

- 授权校验不使用跨请求缓存；每次请求从数据库读取用户角色与权限。
- 修改用户角色、角色权限、删除角色/权限、禁用用户后，目标用户在**下一次请求**即按新权限判定；已签发令牌无需重新登录（除非用户被禁用或登出）。

#### 4.3.7 角色与权限管理约束

1. **内置角色保护**：内置角色为 `admin`（管理员）与 `operator`（运营人员）。`code` 不可修改（现有 `RoleUpdate` 已不允许修改 code），且**禁止删除**，避免运维误操作；名称/描述允许编辑。`admin` 角色的权限由权限同步逻辑维护为全量，`operator` 维护为只读基线。
2. **内置权限点保护**：4.3.2 目录中的 69 个内置权限点**禁止删除**，`code` 不可修改；`name`/`description` 允许编辑（再次执行同步时以目录定义为准）。删除内置权限点须在 Service 层拒绝并返回明确业务错误；前端权限管理页对内置权限隐藏或禁用删除操作并给出提示。通过界面创建的自定义权限点可删除。
3. **关联表显式清理**：当前本地 SQLite 未开启 `PRAGMA foreign_keys=ON`，且 `BaseRepository.delete_by_id` 使用批量 DELETE，不能依赖数据库 `ondelete=CASCADE` 清理关联表。删除时必须由 Service 显式清理：
   - 删除角色 → 清理 `user_roles` 与 `role_permissions` 中该角色记录；
   - 删除权限 → 清理 `role_permissions` 中该权限记录；
   - 删除用户 → 清理 `user_roles` 中该用户记录。
   （可选在 `src/infra/database.py` 为 SQLite 连接开启 `PRAGMA foreign_keys=ON` 作为兜底，但业务代码仍需显式清理。）
4. **禁止删除自身**：不允许删除当前登录用户自身账号（`DELETE /users/{user_id}` 请求者 ID 等于目标 ID 时拒绝，返回明确业务错误）。
5. **分配校验**：分配角色/权限时，传入不存在的角色 ID/权限 ID 按现有逻辑返回「不存在」错误，不做部分成功。
6. **唯一性约束**：新建角色/权限的 `code` 唯一性保持现有约束；重复返回明确业务错误。

### 4.4 权限数据初始化与升级

1. **单一数据源**：在代码中集中定义权限点目录（69 个内置权限点）与内置角色定义，供初始化脚本与同步逻辑复用，避免多处维护。
2. **幂等同步**：更新 `init_data.py` 的权限/角色初始化逻辑：
   - 无论数据库是否已有用户，均执行权限目录同步（upsert）：不存在则新增，存在则更新 `name`、`description`。
   - 清理已废弃权限码：`agent:*`、`model:*`、`prompt:*`、`knowledge:*`、`tool:*`、`user:update`、`role:assign`（先解除角色关联，再删除权限记录）。
   - 内置角色：
     - `admin`（管理员）：绑定全部内置权限点（原有之外补齐新增权限）。
     - `operator`（运营人员）：绑定只读权限集合（附录 B）。
   - 保留用户/自定义角色的已有权限关联，不覆盖自定义角色。
   - 不重复创建管理员用户（保持幂等）。
3. **执行方式**：
   - 新环境：`python init_data.py` 自动完成。
   - 已有环境升级：再次执行 `python init_data.py`（或抽取出的同步命令），确保新权限目录与 `admin` 角色权限到位；`admin` 用户本身因 `is_superuser=true` 始终全权限。
4. **权限目录变更流程**：后续新增接口时，须同步在权限目录中登记权限码、在接口上声明、并重新执行同步脚本。

### 4.5 前端权限控制

#### 4.5.1 登录态与权限数据加载

1. 新增认证上下文（如 `AuthProvider` + `useAuth()`），应用启动（受保护区域挂载）时若本地存在 token，则调用 `GET /api/v1/auth/me`：
   - 成功：保存用户信息（`id/username/email/is_superuser`）、角色列表、权限码集合（`Set<string>`）。
   - 失败（401）：清除 token，跳转 `/login`。
   - 加载期间显示加载态，不渲染受保护页面。
2. 登录成功后：保存 token → 调用 `/auth/me` 获取权限 → 跳转原目标页或工作台。
3. 提供统一方法：
   - `hasPermission(code: string): boolean`：`is_superuser` 为真或权限集合包含 `code` 时返回 true。
   - `hasAllPermissions(codes: string[]): boolean`：全部满足时返回 true（用于需要多个权限的路由，如模型创建页需 `model:create` + `provider:list`）。
   - `hasAnyPermission(codes: string[]): boolean`：满足任一即 true（用于父级菜单分组显隐）。
4. 刷新页面后通过 `/auth/me` 重新拉取权限，不持久化权限到 localStorage（避免权限变更后本地残留）；用户信息可仅存于内存。
5. 退出登录：调用 `POST /api/v1/auth/logout`（忽略失败）→ 清除本地 token 与用户信息 → 跳转 `/login`。

#### 4.5.2 菜单控制

`DashboardLayout` 菜单项配置增加所需权限，渲染时过滤：

| 菜单项 | 路径 | 可见条件 |
|--------|------|----------|
| 工作台 | `/` | 登录即可 |
| Agent管理 | `/agents` | `agent:list` |
| 模型管理 | `/models` | `model:list` |
| Prompt管理 | `/prompts` | `prompt:list` |
| 知识库 | `/knowledge` | `knowledge:list` |
| 工具管理 | `/tools` | `tool:list` |
| 对话日志 | `/conversations` | `conversation:list` |
| 数据统计 | `/analytics` | `analytics:view` |
| 系统管理（父级分组） | — | 任一子项可见即显示；全部子项不可见则隐藏整个分组 |
| └ 用户管理 | `/system/users` | `user:list` |
| └ 角色管理 | `/system/roles` | `role:list` |
| └ 权限管理 | `/system/permissions` | `permission:list` |
| └ API密钥 | `/system/api-keys` | `api_key:list` |
| └ 审计日志 | `/system/audit` | `audit:list` |
| └ 告警规则 | `/system/alerts` | `alert:list` |
| └ 系统配置 | `/system/settings` | `system_setting:read` |

- 个人中心 `/profile`、个人设置 `/settings` 登录即可访问，不出现在权限控制范围。
- 面包屑不受权限影响，但无权限路由已被守卫拦截。

#### 4.5.3 路由控制

- 在 `AuthGuard` 基础上新增权限路由守卫（如 `PermissionGuard`），为每条受保护路由声明所需权限码；表中以 `+` 连接的多个权限码表示**需同时具备**（使用 `hasAllPermissions` 判定）：

| 路由 | 所需权限 |
|------|----------|
| `/`、`/profile`、`/settings` | 仅需登录 |
| `/agents` | `agent:list` |
| `/agents/create` | `agent:create` |
| `/agents/:id`、`/agents/:id/test`、`/agents/:id/versions`、`/agents/:id/monitor` | `agent:read` |
| `/agents/:id/edit` | `agent:read` + `agent:update` |
| `/models` | `model:list` |
| `/models/create` | `model:create` + `provider:list` |
| `/models/:id/edit` | `model:read` + `model:update` + `provider:list` |
| `/models/:id/test` | `model:read` |
| `/models/providers` | `provider:list` |
| `/prompts` | `prompt:list` |
| `/prompts/create` | `prompt:create` |
| `/prompts/:id/edit` | `prompt:read` + `prompt:update`（页面内发布另需 `prompt:publish`） |
| `/prompts/:id/versions` | `prompt:read` |
| `/knowledge` | `knowledge:list` |
| `/knowledge/create` | `knowledge:create` |
| `/knowledge/:id`、`/knowledge/:id/documents`、`/knowledge/:id/segments` | `knowledge:read` |
| `/knowledge/:id/test` | `knowledge:read` + `knowledge:retrieval_test` |
| `/tools` | `tool:list` |
| `/tools/create` | `tool:create` |
| `/tools/:id` | `tool:read` |
| `/conversations`、`/conversations/:id` | `conversation:list` |
| `/analytics`、`/analytics/costs`、`/analytics/evaluation` | `analytics:view` |
| `/system/users` | `user:list` |
| `/system/roles` | `role:list` |
| `/system/permissions` | `permission:list` |
| `/system/api-keys` | `api_key:list` |
| `/system/audit` | `audit:list` |
| `/system/alerts` | `alert:list` |
| `/system/settings` | `system_setting:read` |

- 无权限访问路由时：展示 403 无权限页面/组件（如「无权访问该页面」+ 返回工作台按钮），不跳转登录页；建议新增独立 `/403` 页面或统一 `Forbidden` 组件，登录失效仍走 401 → `/login`。
- 未知路由（`*`）保持现有「页面开发中」提示。

#### 4.5.4 按钮 / 操作控制

- 操作按钮按对应接口权限码控制显隐（`hasPermission` 为假时不渲染；推荐隐藏而非仅禁用，避免暴露不可用操作）。只读用户可进入列表/详情页，但看不到写操作按钮。
- 主要页面控制点：

| 页面 | 操作 | 所需权限 |
|------|------|----------|
| Agent 列表 | 新建 | `agent:create` |
| Agent 列表/详情 | 启动 / 停止 | `agent:start` / `agent:stop` |
| Agent 列表 | 删除 | `agent:delete` |
| Agent 创建/编辑页 | 保存（新建/编辑） | `agent:create` / `agent:update` |
| Agent 版本页 | 回滚 | `agent:rollback` |
| 模型列表 | 新建 / 删除 | `model:create` / `model:delete` |
| 模型创建/编辑页 | 保存 | `model:create` / `model:update` |
| 供应商页 | 新增 / 编辑 / 删除 / 测试连接 | `provider:create` / `provider:update` / `provider:delete` / `provider:test` |
| Prompt 列表 | 新建 / 发布 / 删除 | `prompt:create` / `prompt:publish` / `prompt:delete` |
| Prompt 创建/编辑页 | 保存 / 保存并发布 | `prompt:create` 或 `prompt:update`；发布另需 `prompt:publish` |
| Prompt 版本页 | 回滚 | `prompt:rollback` |
| 知识库列表 | 新建 / 删除 | `knowledge:create` / `knowledge:delete` |
| 知识库详情/文档页 | 上传文档 / 删除文档 / 重试文档 | `knowledge:doc_upload` / `knowledge:doc_delete` / `knowledge:doc_retry` |
| 知识库详情配置 Tab | 保存配置 | `knowledge:config` |
| 知识库分段页 | 编辑分段 / 删除分段 | `knowledge:segment_update` / `knowledge:segment_delete` |
| 知识库测试页 | 执行检索测试 | `knowledge:retrieval_test`（路由已限制） |
| 工具列表 | 注册 / 启用 / 禁用 / 删除 | `tool:create` / `tool:enable` / `tool:disable` / `tool:delete` |
| 工具详情页 | 测试工具 | `tool:test` |
| 用户管理页 | 创建用户 / 删除用户 / 分配角色 | `user:create` / `user:delete` / `user:assign_role`（弹窗另需 `role:list`、`user:read`） |
| 角色管理页 | 创建 / 编辑 / 删除 / 分配权限 | `role:create` / `role:update` / `role:delete` / `role:assign_permission`（弹窗另需 `permission:list`） |
| 权限管理页 | 创建 / 编辑 / 删除 | `permission:create` / `permission:update` / `permission:delete` |
| 工作台 | 快捷新建入口 | 与对应模块创建权限一致（如新建 Agent 需 `agent:create`） |

- 对话日志、数据统计、API 密钥、审计日志、告警规则、系统配置页面当前仅受菜单/路由级页面权限控制，后端接口待实现后再细化操作级按钮权限。

#### 4.5.5 401 / 403 处理

| 场景 | 后端响应 | 前端行为 |
|------|----------|----------|
| 未登录 / token 无效 / 过期 / 已登出 | HTTP 401，`code=401` | 清除本地 token 与用户信息，跳转 `/login`（可携带原路径用于登录后返回） |
| 账号被禁用 | HTTP 401，`code=401` | 同上，登录页提示账号不可用 |
| 已登录但无权限码 | HTTP 403，`code=403` | **不登出**，提示「无权限执行该操作」（toast 或错误提示），停留在当前页 |
| 无权限直接访问受限路由 | 无请求 | 展示 403 页面/组件 |
| 登录接口业务失败（验证码/密码等） | HTTP 200，业务码 10001~10004 | 登录页展示对应错误信息 |

- `ApiClient` 需同时处理 HTTP 状态码与响应体 `code`：
  - `res.status === 401` 或 `json.code === 401` → 触发登出清理与跳转。
  - `res.status === 403` 或 `json.code === 403` → 抛出可识别的无权限错误，不清理 token。
- `apiAuthService` 的 `/auth/login`、`/auth/logout`、`/auth/me` 调用统一处理 HTTP 401/403 与业务码（登录业务错误仍展示 message）。

#### 4.5.6 Mock 模式兼容

- 当前 `app/.env.local` 配置为 `VITE_USE_MOCK=false`（连接本地真实后端），因此直接 `npm run dev` 不进入 Mock 模式；验证 Mock 需显式覆盖环境变量（如 `VITE_USE_MOCK=true npm run dev`；Windows CMD 下先执行 `set VITE_USE_MOCK=true`）。
- `VITE_USE_MOCK=true` 时，Mock 认证服务需提供与真实接口一致的契约：
  - `getMe()` 返回 Mock 管理员用户（`is_superuser: true` 或包含全部权限码）。
  - `logout()` 仅清理本地状态（不请求后端）。
  - `hasPermission` 逻辑在 Mock 模式下同样生效；可额外提供切换 Mock 角色的能力用于演示，但默认仍为全权限管理员。
- Mock 模式下页面按钮控制逻辑与真实模式共用同一权限上下文，禁止绕过权限判断写两套渲染逻辑。

### 4.6 接口与响应变更汇总

| 变更 | 说明 |
|------|------|
| 新增 `POST /api/v1/auth/logout` | 需登录，令牌加入黑名单 |
| 新增 `GET /api/v1/auth/me` | 需登录，返回用户+角色+权限码 |
| 修改 `POST /api/v1/auth/login` | 响应结构不变；JWT 增加 `jti` |
| 修改 `get_current_user` | 增加黑名单校验；失败返回 HTTP 401 |
| 新增权限校验依赖 | 所有受保护接口按 4.3.3 声明权限码；无权限返回 HTTP 403 |
| 权限种子数据 | `init_data.py` 权限目录由 12 个粗粒度项替换为 69 个细粒度权限点，幂等同步并清理旧通配权限 |
| 前端 API 客户端 | 401 清理跳转、403 提示不登出；登录/登出/当前用户接口适配 |
| 前端路由与布局 | 新增权限上下文、菜单过滤、路由守卫、403 页面、按钮显隐 |

**兼容性说明**：本次变更后，未携带 token 的受保护接口请求将返回 401（此前可直接访问），属于预期的安全行为变更；前端所有真实 API 调用已通过 `apiClient` 自动附带 `Authorization` 头，需确保登录/验证码/登出接口之外的直接 `fetch` 调用一并适配。经核对，`app/src/pages/model/Test.tsx` 存在绕过 `apiClient` 的直接 `fetch`：请求 `http://localhost:8080/api/v1/chat/stream` 且读取 `localStorage.getItem('token')`（实际存储 key 为 `access_token`，导致 Authorization 为空）。本期需将其改为使用 `tokenStorage.get()` 与 `API_BASE` 拼接，并遵循 401/403 处理；后端当前不存在 `/chat/stream` 接口，本期不新增该接口，仅完成鉴权头与地址适配（页面流式对话能力仍以后续后端实现为准）。

---

## 五、智能助手（后续规划，本期不实现）

### 5.1 定位（初步，待后续需求阶段确认）

- 智能助手定位为平台内面向最终用户的**对话式助手入口**，依托平台已有的 Agent、Prompt、知识库（RAG）、模型与工具能力提供自然语言交互服务。
- 与现有「Agent 管理」的区别（初步设想）：Agent 管理用于配置和编排智能体（配置对象），智能助手是消费这些能力的对话产品形态（交互入口）。具体产品边界在后续需求阶段确认。

### 5.2 本期处理方式

- 本 PRD 仅登记其规划占位，**不包含**：
  - 任何前端页面、路由与菜单项；
  - 任何后端接口、数据表、权限点；
  - 任何实现排期与工作量估算。
- 后续启动智能助手需求时，须单独进行需求对齐并补充到新版本 PRD 中。

### 5.3 与 RBAC 的衔接要求

- 智能助手实现时必须接入本期 RBAC 体系：
  - 所有接口遵循「公开/自服务/权限码」分级，使用统一 `require_permission` 依赖；
  - 权限编码遵循 `模块:动作` 规范，建议预留 `assistant` 模块命名空间（如 `assistant:chat`、`assistant:list` 等），本期**不预先创建**相关权限点；
  - 前端菜单、路由、按钮与操作均通过统一权限上下文控制。

---

## 六、非功能需求

### 6.1 安全

1. 除公开接口与自服务接口外，不存在匿名可访问的业务接口。
2. 令牌黑名单 key 使用 `auth:blacklist:{jti}` 并设置 TTL，避免 Redis 无限增长。
3. 不将权限码写入 JWT，降低权限变更延迟与令牌泄露的影响面。
4. 401/403 响应不泄露内部异常堆栈（沿用全局异常处理器）。
5. 禁止通过删除自身账号或删除内置 `admin` 角色导致系统不可管理。

### 6.2 性能与可维护性

1. 鉴权依赖每次请求查询用户+角色+权限，沿用 `lazy="selectin"` 加载策略；不引入 N+1 查询。
2. 权限码集中定义（单一数据源），接口声明与前端映射均引用规范常量/字符串，避免散落硬编码不一致。
3. 业务 Service/Repository 不感知鉴权逻辑，鉴权仅存在于 API 依赖层。

### 6.3 兼容性

1. 现有 70+ 业务接口的请求参数、成功响应结构、业务错误码保持不变。
2. 现有前端 Mock 模式保持可用。
3. `start.bat` 保持 GBK 编码 + CRLF 换行（若改动启动脚本）。
4. 不引入新的第三方依赖；令牌黑名单复用现有 Redis/fakeredis 客户端，UUID 使用 Python 标准库。

---

## 七、验收标准

### 7.1 后端验收

| 编号 | 验收项 | 预期结果 |
|------|--------|----------|
| B-01 | 登录成功 | 返回 token；解码后含 `jti/sub/username/email/iat/exp` |
| B-02 | 未登录访问受保护接口（如 `GET /api/v1/agents`） | HTTP 401，`code=401` |
| B-03 | 无效/过期 token 访问受保护接口 | HTTP 401，`code=401` |
| B-04 | 登出后使用旧 token 访问受保护接口 | HTTP 401，`code=401`；黑名单 key 存在且带 TTL |
| B-05 | 无权限用户（如仅 `agent:list`）访问 `POST /api/v1/agents` | HTTP 403，`code=403` |
| B-06 | 有权限用户访问对应接口 | 正常返回原业务数据 |
| B-07 | 超级管理员访问任意受保护接口 | 放行；`/auth/me` 返回全部权限码与 `is_superuser=true` |
| B-08 | 多角色用户 | `/auth/me` 权限码为各角色权限并集且去重 |
| B-09 | 权限变更即时生效 | 修改角色权限/用户角色后，同一 token 下一次请求按新权限判定 |
| B-10 | 禁用用户 | 已登录用户下一次请求返回 401；登录返回原业务码 10004 |
| B-11 | 公开接口 | `/health`、`/captcha`、`/auth/login` 无 token 可访问 |
| B-12 | 自服务接口 | `/auth/me`、`/auth/logout`、`/users/me` 登录即可访问，无权限码也可访问 |
| B-13 | 权限目录同步 | 重复执行 `init_data.py` 幂等；权限目录为 69 项；废弃通配权限被清理；admin 角色拥有全部权限 |
| B-14 | 内置数据保护 | 删除 `admin`/`operator` 角色被拒绝；删除内置权限点被拒绝；删除当前登录用户自身被拒绝 |
| B-15 | 接口覆盖 | 所有非公开/非自服务接口无 token 访问均返回 401（自动化测试覆盖） |
| B-16 | 现有测试回归 | `pytest` 全部通过（含新增 RBAC 测试） |
| B-17 | 关联表清理 | 删除自定义角色/用户/权限后，`user_roles`、`role_permissions` 无残留孤立记录（SQLite 环境验证） |
| B-18 | 既有登录业务码 | 验证码/账号/密码等登录失败仍返回原业务码（10001~10004），HTTP 200 与响应结构不变 |

### 7.2 前端验收

| 编号 | 验收项 | 预期结果 |
|------|--------|----------|
| F-01 | 登录后 | 自动调用 `/auth/me`，加载用户与权限，进入工作台 |
| F-02 | 刷新页面 | 重新调用 `/auth/me`，权限状态正确恢复 |
| F-03 | 管理员（超管）登录 | 全部菜单、路由、按钮可见可用 |
| F-04 | 只读账号登录 | 仅显示有权限的菜单；无创建/编辑/删除/发布等按钮；直接输入受限路由显示 403 页面 |
| F-05 | 自定义角色授权变更 | 重新请求 `/auth/me` 或刷新后菜单/按钮按新权限更新 |
| F-06 | 403 响应 | 不退出登录，提示无权限 |
| F-07 | 401 响应 / token 过期 | 清理登录态并跳转 `/login` |
| F-08 | 退出登录 | 调用 `/auth/logout`，本地清理，旧 token 失效 |
| F-09 | Mock 模式 | 显式设置 `VITE_USE_MOCK=true` 启动前端（如 `VITE_USE_MOCK=true npm run dev`）页面正常，权限判断逻辑生效；不设置时按 `app/.env.local` 连接真实后端 |
| F-10 | 构建与检查 | `npm run build`、`npm run lint` 通过 |

### 7.3 手工抽检流程建议

1. 使用 `admin / 123456` 登录，确认全部功能正常。
2. 在角色管理中创建「只读运营」角色，仅分配 `agent:list`、`agent:read` 等只读权限；创建测试用户并分配该角色。
3. 用测试用户登录：确认仅 Agent 相关菜单可见、Agent 列表可看、「新建/删除/启动/停止」按钮隐藏；直接访问 `/system/users` 显示无权限页；调用写接口返回 403。
4. 用测试用户访问未授权接口（可用 curl 携带 token）验证 HTTP 403。
5. 给测试用户追加权限后，不重新登录直接刷新页面，确认权限变化生效。
6. 退出登录后重放旧 token，确认返回 401。

---

## 八、实现指引（供开发参考）

### 8.1 后端

- `src/utils/jwt_utils.py`：签发时生成 `jti`；提供从已解码 payload 获取剩余有效期的方法；`oauth2_scheme` 设置 `auto_error=False` 以便缺省 token 时返回统一 401 信封。
- `src/core/exceptions.py`：`BizException` 支持可选 `http_status`（或新增认证/授权异常），全局处理器按 `http_status` 输出 HTTP 状态码，响应体保持 `{code, message, data}`。
- `src/core/deps.py`（或新增 `src/core/permissions.py`）：
  - `get_current_user` 增加黑名单校验、禁用检查、401 状态。
  - `get_current_token_payload`（用于登出获取 `jti/exp`）。
  - `require_permission(code: str)` 依赖工厂；加载用户角色与权限（推荐显式 `selectinload` 确保异步会话下一次加载）。
- `src/modules/auth/`：新增 `logout`、`me` 路由与 `MeResponse`/`UserMeRead` schema；Service 注入 Redis 执行黑名单写入。
- `src/modules/*/api.py`：为每个接口增加权限依赖（推荐 `dependencies=[Depends(require_permission("..."))]` 或参数级 `Depends`）。
- `src/modules/{user,role,permission}/service.py`：
  - 删除前显式清理关联表（`user_roles` / `role_permissions`），不依赖 SQLite 级联；
  - 禁止删除内置角色 `admin`/`operator` 与内置权限点（判断 `code` 是否属于内置目录）；
  - 禁止删除当前登录用户自身；
  - 可选在 `src/infra/database.py` 为 SQLite 连接设置 `PRAGMA foreign_keys=ON` 作为兜底，但业务代码仍须显式清理。
- 权限目录与内置角色：抽取为集中定义（如 `src/core/permission_catalog.py` 或模块内常量），`init_data.py` 复用并幂等同步。
- `src/modules/user/service.py` 现有 `assign_roles` 等无需大改，鉴权在入口完成。

### 8.2 前端

- 新增 `app/src/contexts/AuthContext.tsx`（或 `hooks/useAuth.ts` + Provider）：管理用户、权限 Set、加载态、`hasPermission`、`refresh`、`logout`。
- `app/src/App.tsx`：在路由外层包裹 `AuthProvider`（或布局内）；按 4.5.3 为各路由加权限守卫。
- `app/src/components/`：新增 `PermissionGuard`（路由级）、`Forbidden`（403 展示，可作为页面或组件）；`AuthGuard` 增强为登录态 + 权限初始化。
- `app/src/layouts/DashboardLayout.tsx`：菜单配置增加 `permission` 字段并按 `hasPermission` 过滤，系统管理分组按子项可见性显隐；退出登录调用 `authService.logout()` 异步登出。
- `app/src/services/api/client.ts`：统一 401/403 处理（区分无权限与未登录）。
- `app/src/services/api/auth.ts`：新增 `getMe()`、`logout()` 真实接口调用；`apiAuthService` 与 `mockAuthService` 契约一致。
- 各业务页面：使用 `useAuth().hasPermission` 控制操作按钮显隐；创建/编辑页保存按钮按创建/更新权限判断；Prompt 保存并发布需同时判断发布权限。
- `app/src/pages/model/Test.tsx`：修正直接 `fetch` 的 token 读取 key（改用 `tokenStorage.get()`）与请求地址（使用 `API_BASE` 拼接），并按统一规则处理 401/403。
- 类型定义：`AuthMe` 等类型放入对应服务类型文件，字段与后端 Schema 保持一致（snake_case）。

### 8.3 测试

- 后端在 `test/` 新增针对 RBAC 的 pytest（异步测试使用 `@pytest.mark.asyncio`），覆盖 7.1 的 B-01~B-16；可复用内存 SQLite / fakeredis。
- 前端暂无测试运行器，按 7.2/7.3 执行构建、lint 与浏览器手工验收。

---

## 九、风险与待确认项

| 编号 | 事项 | 影响 | 处理建议 |
|------|------|------|----------|
| R-01 | 升级前签发的旧 JWT 不含 `jti` | 旧令牌登出时无法立即失效，需等自然过期（最长 30 分钟） | 可接受；上线后重新登录即签发新令牌 |
| R-02 | 本地 fakeredis 重启后黑名单丢失 | 开发环境登出令牌可能在重启后恢复可用 | 仅本地开发；生产使用真实 Redis |
| R-03 | `conversation/analytics/api_key/audit/alert/system_setting` 仅前端占位 | 这些页面无后端接口，权限仅前端控制 | 后续实现对应后端模块时按同规范补接口级鉴权 |
| R-04 | 通过界面可创建自定义权限码 | 自定义权限码不自动保护任何接口 | 文档已说明，仅内置权限目录绑定接口 |
| R-05 | 现有未提交代码改动较多 | 提交时需只暂存本次产物，避免夹带无关变更 | 提交前核对 `git status`，按路径提交 |
| R-06 | 远程仓库当前配置为 Gitee（`origin`），用户要求推送 GitHub | 无法直接推送到 GitHub，需确认目标远程 | 待用户审查通过后确认远程地址/仓库 |
| R-07 | 智能助手业务形态未明确 | 后续需求可能影响权限命名空间与菜单结构 | 本期仅占位，后续独立评审 |

---

## 十、审查记录

| 审查轮次 | 审查人 | 日期 | 结论 | 备注 |
|----------|--------|------|------|------|
| 第 1 轮（自审 + 独立审查） | Claude | 2026-12-17 | 通过（已修正全部发现项） | 详见 `docs/prd/PROJECT_SPEC_V2_REVIEW.md` |
| 第 2 轮（用户审查） | 用户 | 2026-12-17 | 通过 | 用户确认无需修改；进入提交与推送 |

---

## 附录 A：默认角色权限（种子数据）

| 角色 | code | 权限 |
|------|------|------|
| 管理员 | `admin` | 全部 69 个内置权限点 |
| 运营人员 | `operator` | 只读权限：`agent:list`、`agent:read`、`model:list`、`model:read`、`provider:list`、`provider:read`、`prompt:list`、`prompt:read`、`knowledge:list`、`knowledge:read`、`tool:list`、`tool:read`、`user:list`、`user:read`、`role:list`、`role:read`、`permission:list`、`permission:read` |

> 说明：`admin` 用户（`admin / 123456`）同时具备 `is_superuser=true`，即使不依赖角色权限也拥有全部权限。`operator` 为默认演示/基础角色，可按需调整；自定义角色权限由管理员在角色管理页配置。

## 附录 B：本次涉及的文档与代码文件清单（预判）

**文档**

- `docs/prd/PROJECT_SPEC_V2.md`（本文件）
- `docs/prd/PROJECT_SPEC_V2_REVIEW.md`（审查记录）

**后端（预计修改/新增）**

- `src/utils/jwt_utils.py`
- `src/core/exceptions.py`
- `src/core/deps.py`（及可能的 `src/core/permissions.py` / 权限目录常量文件）
- `src/modules/auth/{api.py, schema.py, service.py}`
- `src/modules/{agent,provider,model,prompt,knowledge,tool,user,role,permission}/api.py`
- `src/modules/user/service.py`、`src/modules/role/service.py`（约束校验）
- `init_data.py`（权限目录与角色同步）
- `test/` 新增 RBAC 测试

**前端（预计修改/新增）**

- `app/src/services/api/client.ts`、`app/src/services/api/auth.ts`、`app/src/services/mock/auth.ts`、`app/src/services/auth.ts`
- 权限上下文与守卫：`app/src/contexts/AuthContext.tsx`（或等价）、`app/src/components/PermissionGuard.tsx`、403 页面/组件
- `app/src/App.tsx`、`app/src/layouts/DashboardLayout.tsx`
- `app/src/pages/**` 各业务页面操作按钮权限控制（含 `app/src/pages/model/Test.tsx` 直接 fetch 鉴权适配）
