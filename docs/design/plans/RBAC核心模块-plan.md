# RBAC 核心模块实施计划（RBAC Core）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建立「用户 → 角色 → 权限码」授权闭环：集中权限目录、统一 `require_permission` 依赖、全接口鉴权、权限即时生效与内置数据保护。

**Architecture:** 不新增/修改数据表，复用现有 `User / Role / Permission` 与 `user_roles`、`role_permissions` 关联表；鉴权只在 FastAPI 依赖层实现（`src/core/permissions.py`），业务 Service 不感知鉴权；权限目录为代码内单一数据源（69 个权限点），由 `init_data.py` 幂等同步。

**Tech Stack:** Python 3.13、FastAPI、SQLAlchemy 2.0 async（SQLite/aiosqlite + MySQL 可选）、Pydantic v2、Redis/fakeredis。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §4.1、§4.3、§4.4、§7.1

---

## Global Constraints

- 不新增/修改数据表字段；不新增第三方依赖；UUID 用 Python 标准库。
- 权限编码格式 `{模块}:{动作}`，精确匹配，不支持通配；共 69 个内置权限点。
- 权限变更即时生效：每次请求从数据库读用户→角色→权限，不使用跨请求缓存。
- 超级管理员（`User.is_superuser = true`）绕过全部权限校验；多角色权限取并集。
- 统一响应信封 `{code, message, data}`；认证失败 HTTP 401，授权失败 HTTP 403，业务错误维持 HTTP 200 + 业务码。
- `get_current_user` 缺失 Authorization 头也必须返回统一信封。
- 删除操作必须由 Service 显式清理 `user_roles` / `role_permissions`（SQLite 未开外键级联）。
- 内置角色 `admin`、`operator` 与 69 个内置权限点禁止删除；禁止删除当前登录用户自身。
- 现有接口请求/成功响应结构与业务错误码（10001~10004）保持不变。
- 测试：pytest + pytest-asyncio，位于 `test/`；每个异步用例加 `@pytest.mark.asyncio`。

## Review Focus

- 用户无任何角色时访问受保护接口 → HTTP 403（不是 401，也不是 500）。
- 用户被禁用后，已签发 token 的下一次请求 → HTTP 401「账号已被禁用」。
- 删除自定义角色/权限/用户后，关联表无孤立记录（SQLite 环境）。
- 内置权限点/内置角色被删除请求 → 明确业务错误，数据库无变更。
- 分配角色/权限时传入不存在的 ID → 返回「不存在」错误，不产生部分成功。

---

## 一、模块边界与依赖

| 依赖方向 | 内容 |
|----------|------|
| 上游 | 无（`src/core` 基础层） |
| 下游 | 认证模块（登录/登出/当前用户）、用户模块、角色模块、权限模块、全部业务 API 模块、前端权限控制 |
| 不负责 | 刷新令牌、会话管理、数据权限、多租户、动态菜单配置 |

## 二、架构设计

### 2.1 后端结构

| 文件 | 职责 | 变更 |
|------|------|------|
| `src/core/permission_catalog.py` | 69 个内置权限点、内置角色、只读权限集、废弃权限码的单一数据源 | 新增 |
| `src/core/permissions.py` | `collect_user_permission_codes(user)`、`require_permission(code)` 依赖工厂 | 新增 |
| `src/core/exceptions.py` | `BizException` 增加可选 `http_status`；新增 401/403 常量 | 修改 |
| `src/utils/jwt_utils.py` | `oauth2_scheme(auto_error=False)`；剩余有效期与黑名单 key 工具 | 修改 |
| `src/core/deps.py` | `get_current_user` 增加黑名单、禁用用户、统一 401 与角色权限预加载 | 修改 |
| `src/modules/*/api.py` | 每个受保护接口声明 `require_permission(...)`；`/users/me` 仅登录 | 修改 |
| `src/modules/{user,role,permission}/service.py` | 内置数据保护、禁止删自身、关联表显式清理 | 修改 |
| `init_data.py` | 调用权限目录同步函数，幂等 upsert 权限与内置角色 | 修改 |

### 2.2 鉴权执行流

1. 请求进入 `require_permission(code)` → 依赖 `get_current_user`。
2. 提取 Bearer token；缺失/无效/过期 → HTTP 401，`code=401`。
3. token 的 `jti` 命中 Redis `auth:blacklist:{jti}` → HTTP 401。
4. 查询用户并显式加载 `roles → permissions`；用户不存在或 `is_active=false` → HTTP 401。
5. `is_superuser=true` → 放行。
6. 合并所有角色权限码，包含 `code` → 放行；否则 HTTP 403，`code=403`。

### 2.3 权限目录分组

| 分组 | 数量 | 权限码范围 |
|------|------|------------|
| Agent | 9 | `agent:list/read/create/update/delete/start/stop/publish/rollback` |
| 供应商 | 6 | `provider:list/read/create/update/delete/test` |
| 模型 | 5 | `model:list/read/create/update/delete` |
| Prompt | 7 | `prompt:list/read/create/update/delete/publish/rollback` |
| 知识库 | 12 | `knowledge:list/read/create/update/config/delete/doc_upload/doc_delete/doc_retry/segment_update/segment_delete/retrieval_test` |
| 工具 | 8 | `tool:list/read/create/update/delete/enable/disable/test` |
| 用户 | 5 | `user:list/read/create/delete/assign_role` |
| 角色 | 6 | `role:list/read/create/update/delete/assign_permission` |
| 权限 | 5 | `permission:list/read/create/update/delete` |
| 前端页面级 | 6 | `conversation:list`、`analytics:view`、`api_key:list`、`audit:list`、`alert:list`、`system_setting:read` |

## 三、UI 设计

本模块无独立页面；其约束体现在：

- 角色管理页「分配权限」弹窗展示 69 项权限并按模块分组（详见 `角色管理模块-plan.md`）。
- 权限管理页对内置权限隐藏/禁用删除操作并提示「内置权限不可删除」（详见 `权限管理模块-plan.md`）。
- 无权限用户访问菜单/路由/按钮的表现见 `前端权限控制模块-plan.md`。

## 四、数据库设计

### 4.1 概念模型（类图）

```mermaid
classDiagram
    class User {
        +BigInt id
        +String username
        +String email
        +String hashed_password
        +Bool is_active
        +Bool is_superuser
        +DateTime last_login
    }
    class Role {
        +BigInt id
        +String code
        +String name
        +String description
    }
    class Permission {
        +BigInt id
        +String code
        +String name
        +String description
    }
    User "0..*" -- "0..*" Role : user_roles
    Role "0..*" -- "0..*" Permission : role_permissions
```

授权规则：用户有效权限 = 所有角色权限码并集；无角色为空集；超管拥有全部权限。

### 4.2 物理模型（ER 图）

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : "has"
    ROLES ||--o{ USER_ROLES : "assigned"
    ROLES ||--o{ ROLE_PERMISSIONS : "contains"
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : "granted"

    USERS {
        bigint id PK
        varchar(50) username UK
        varchar(100) email UK
        varchar(255) hashed_password
        bool is_active
        bool is_superuser
        datetime last_login
        datetime created_at
        datetime updated_at
    }
    ROLES {
        bigint id PK
        varchar(100) code UK
        varchar(100) name
        varchar(200) description
        datetime created_at
        datetime updated_at
    }
    PERMISSIONS {
        bigint id PK
        varchar(100) code UK
        varchar(100) name
        varchar(200) description
        datetime created_at
        datetime updated_at
    }
    USER_ROLES {
        bigint user_id PK, FK
        bigint role_id PK, FK
    }
    ROLE_PERMISSIONS {
        bigint role_id PK, FK
        bigint permission_id PK, FK
    }
```

### 4.3 约束与索引

| 表 | 约束/索引 | 说明 |
|----|-----------|------|
| `users` | `username` 唯一索引、`email` 唯一索引 | 现有 |
| `roles` | `code` 唯一 | 现有 |
| `permissions` | `code` 唯一 | 现有 |
| `user_roles` | 复合主键 `(user_id, role_id)` | 天然防重；删除时 Service 显式清理 |
| `role_permissions` | 复合主键 `(role_id, permission_id)` | 同上 |

> SQLite 本地默认不开启 `PRAGMA foreign_keys=ON`，不依赖 `ondelete=CASCADE`；按 `数据库设计-plan.md` Task 1（必做）在 `src/infra/database.py` 连接事件中开启作为兜底，业务代码仍保留显式清理。

## 五、实施任务

### Task 1: 权限目录单一数据源

**Files:** Create `src/core/permission_catalog.py`; Test `test/test_permission_catalog.py`

**Interfaces:** 提供 `PERMISSION_CATALOG`（69 项，按 PRD §4.3.2 顺序，元素为 编码/名称/说明）、`BUILTIN_ROLE_CODES = {"admin", "operator"}`、`OPERATOR_READONLY_PERMISSIONS`（18 项）、`DEPRECATED_PERMISSION_CODES`（7 个通配/废弃项）、`get_builtin_permission_codes()`。

- [ ] 编写 `test/test_permission_catalog.py`：断言目录 69 项且编码唯一、operator 只读集合是内置权限子集且数量 18、废弃编码与内置编码无交集。
- [ ] 运行 `pytest test/test_permission_catalog.py -v` 确认失败。
- [ ] 按 PRD §4.3.2、附录 A 创建目录文件。
- [ ] 运行测试至通过。
- [ ] 提交：`git add src/core/permission_catalog.py test/test_permission_catalog.py`，单行中文摘要。

### Task 2: 401/403 异常支持

**Files:** Modify `src/core/exceptions.py`; Test `test/test_exceptions_http_status.py`

**Interfaces:** `BizException(code=400, message="业务异常", http_status=200)`；新增 `ERROR_CODE_401/403` 与对应消息常量；处理器以 `exc.http_status` 输出 HTTP 状态码，响应体仍为 `{code, message, data: null}`。

- [ ] 测试：默认业务异常 HTTP 200；传入 `http_status=401` 时 HTTP 401 且响应体为统一信封。
- [ ] 运行测试确认失败。
- [ ] 修改 `BizException` 与处理器；保持既有调用方行为不变。
- [ ] 运行测试至通过。
- [ ] 提交：`git add src/core/exceptions.py test/test_exceptions_http_status.py`。

### Task 3: JWT `jti` 与剩余有效期

**Files:** Modify `src/utils/jwt_utils.py`; Test `test/test_jwt_rbac.py`

**Interfaces:** `encode_jwt(payload)` 签发时写入 `jti`（UUID 字符串，调用方已传入则保留）、`iat`、`exp`（30 分钟）；新增 `get_token_remaining_seconds(payload) -> int`、`jti_blacklist_key(jti) -> str`（`auth:blacklist:{jti}`）。

- [ ] 测试：解码登录令牌后 `jti/sub/username/email/iat/exp` 齐全；剩余秒数 `> 0`；key 格式正确；`test/test_jwt.py` 原有用例仍通过。
- [ ] 运行测试确认失败。
- [ ] 实现。
- [ ] 运行测试至通过。
- [ ] 提交：`git add src/utils/jwt_utils.py test/test_jwt_rbac.py`。

### Task 4: `get_current_user` 增强

**Files:** Modify `src/core/deps.py`、`src/utils/jwt_utils.py`; Test `test/test_auth_deps.py`

**Interfaces:** `get_current_user(token, db, redis) -> User`；`oauth2_scheme` 使用 `auto_error=False`；校验顺序：缺 token/解码失败 → `jti` 黑名单 → 用户不存在 → `is_active=false`，均抛 HTTP 401 统一信封；查询使用 `selectinload(User.roles).selectinload(Role.permissions)`。

- [ ] 测试：无 token 请求 `/api/v1/users/me` → HTTP 401 且 `code=401`；黑名单 jti → 401；禁用用户 → 401 且消息为「账号已被禁用」。
- [ ] 运行测试确认失败。
- [ ] 实现并保持 `get_current_user` 返回类型不变。
- [ ] 运行测试至通过。
- [ ] 提交：`git add src/core/deps.py src/utils/jwt_utils.py test/test_auth_deps.py`。

### Task 5: `require_permission` 依赖

**Files:** Create `src/core/permissions.py`; Test `test/test_require_permission.py`

**Interfaces:** `collect_user_permission_codes(user) -> set[str]`；`require_permission(code)` 返回依赖函数；超管放行；普通用户按并集判断；无权限抛 HTTP 403「无权限执行该操作」。

- [ ] 测试：仅 `agent:list` 用户调用 `POST /api/v1/agents` → HTTP 403 且 `code=403`；拥有 `agent:list` 用户调用 `GET /api/v1/agents` → 200；多角色权限并集去重正确。
- [ ] 运行测试确认失败。
- [ ] 实现依赖工厂，不使用缓存。
- [ ] 运行测试至通过。
- [ ] 提交：`git add src/core/permissions.py test/test_require_permission.py`。

### Task 6: 全接口权限接入

**Files:** Modify 9 个模块 `api.py`; Test `test/test_api_permission_map.py`

**Interfaces:** 按 PRD §4.3.3 映射；`/users/me` 仅 `get_current_user`；`/auth/logout`、`/auth/me` 见认证模块计划。

- [ ] 测试：遍历受保护路由表，无 token 请求全部返回 HTTP 401 且响应体 `code=401`；公开路由（`/health`、`/captcha`、`/auth/login`）无 token 返回非 401。
- [ ] 运行测试确认失败。
- [ ] 逐接口添加 `dependencies=[Depends(require_permission("..."))]`。
- [ ] 运行测试至通过；核对权限码全部存在于权限目录。
- [ ] 提交：`git add src/modules/*/api.py test/test_api_permission_map.py`。

### Task 7: 管理约束与关联表清理

**Files:** Modify `src/modules/{user,role,permission}/service.py`（必要时 repository）; Test `test/test_rbac_constraints.py`

**Interfaces:** 删除内置角色/内置权限抛业务异常；删除角色清理 `user_roles` 与 `role_permissions`；删除权限清理 `role_permissions`；删除用户清理 `user_roles` 且拒绝删除当前登录用户；重复 `code` 返回明确业务错误；不存在的角色/权限 ID 返回「不存在」错误。

- [ ] 测试：删除 `admin`/`operator` 被拒；删除内置权限被拒；删除自身被拒；删除自定义角色/权限/用户后关联表计数为 0；重复 code 被拒。
- [ ] 运行测试确认失败。
- [ ] 实现服务层校验与显式清理。
- [ ] 运行测试至通过。
- [ ] 提交：`git add src/modules/{user,role,permission}/service.py test/test_rbac_constraints.py`。

### Task 8: 权限同步与内置角色升级

**Files:** Modify `init_data.py`; Test `test/test_init_sync.py`

**Interfaces:** `sync_permissions_and_roles(session)`；upsert 69 项；清理 7 个废弃通配权限前先删 `role_permissions` 关联；`admin` 绑定全部 69 项；`operator` 绑定 18 项只读；不覆盖自定义角色；不重复创建 admin 用户。

- [ ] 测试：从旧 12 项权限数据出发执行同步两次，权限总数为 69、废弃编码不存在、`admin` 权限数 69、重复执行无重复数据；已有自定义角色权限保留。
- [ ] 运行测试确认失败。
- [ ] 修改 `init_data.py` 复用目录定义。
- [ ] 运行测试至通过，运行 `pytest` 全量回归。
- [ ] 提交：`git add init_data.py test/test_init_sync.py`。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| RBAC-01 | 未登录访问受保护接口 | HTTP 401，`code=401`，统一信封 |
| RBAC-02 | 无权限用户访问接口 | HTTP 403，`code=403` |
| RBAC-03 | 超管访问任意接口 | 放行；`/auth/me` 权限码 69 项 |
| RBAC-04 | 多角色权限 | 并集去重 |
| RBAC-05 | 权限变更即时生效 | 同一 token 下一次请求按新权限判定 |
| RBAC-06 | 禁用用户 | 下一次请求 401 |
| RBAC-07 | 全部受保护接口无 token | 均 401（自动化覆盖） |
| RBAC-08 | 权限目录同步 | 幂等、69 项、旧通配权限清理 |
| RBAC-09 | 内置数据保护与关联清理 | 拒绝删除内置数据/自身；无孤立关联记录 |
| RBAC-10 | 回归测试 | `pytest` 全部通过 |
