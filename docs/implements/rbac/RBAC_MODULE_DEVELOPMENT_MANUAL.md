# RBAC 模块后端开发手册

> 模块位置：`src/modules/rbac/`
> 适用对象：参与辰光 Agent 平台后端开发的工程师（新增受保护接口、排查授权问题、扩展菜单权限）
> 编写日期：2026-12-22
> 依据文档：`docs/design/plans/RBAC核心模块-plan.md`、`docs/design/plans/认证模块-plan.md`、`docs/design/db/DATABASE_DESIGN_REPORT.md`、`docs/prd/PROJECT_SPEC_V2.md`

## 一、模块定位

RBAC 子包负责「**登录成功的用户是否对某个操作或菜单有操作权限**」这一授权判定能力，是后端鉴权体系的业务核心。

| 负责 | 不负责 |
|------|--------|
| 用户 → 角色 → 权限码关系查询（Repository） | 用户 / 角色 / 权限的增删改查 CRUD（分别归属 `user` / `role` / `permission` 模块） |
| 有效权限码并集、超管放行、操作权限校验、菜单访问判定（Service） | 登录、验证码、JWT 签发、登出黑名单（`auth` / `captcha` 模块与 `src/core/deps.py`） |
| 授权自查接口 `/api/v1/rbac/**`（API） | 数据权限、多租户、动态菜单配置 |
| RBAC 关联表与菜单授权目录定义（Model） | 权限目录 70 项内置权限点的定义（`src/core/permission_catalog.py`） |

## 二、目录结构与分层职责

```text
src/modules/rbac/
├── __init__.py
├── model.py        # RBAC 数据模型：user_roles / role_permissions 关联表 + MENU_CATALOG 菜单目录
├── schema.py       # Pydantic 请求/响应模型：权限校验请求与结果、菜单访问、授权画像
├── repository.py   # 数据访问层：用户-角色-权限关系查询
├── service.py      # 业务层：权限并集、操作校验、菜单判定、授权画像组装
└── api.py          # 接口层：/api/v1/rbac/me、/check、/menus
```

### 2.1 分层约束

| 层 | 文件 | 允许依赖 | 禁止事项 |
|----|------|----------|----------|
| API | `api.py` | `FastAPI`、`core.deps.get_current_user`、`service.py`、`schema.py` | 不写业务规则、不直接查询数据库 |
| Service | `service.py` | `repository.py`、`schema.py`、`model.py`、ORM 对象 | 不解析 HTTP 请求、不返回 HTTP 状态码、不直接写 SQL |
| Repository | `repository.py` | `AsyncSession`、ORM 模型、关联表 | 不包含授权判断、不抛业务异常 |
| Model | `model.py` | SQLAlchemy、`core.base_model` | 不写查询逻辑 |
| Schema | `schema.py` | Pydantic v2 | 不依赖 ORM / FastAPI |

> 说明：`RbacRepository.get_permission_codes_for_user` 与 `get_role_codes_for_user` 为预留的关联查询接口（当前已由单元测试覆盖），后续统计或管理端查询可直接复用；授权画像与判定当前由 `get_current_user` 预加载 + 内存并集计算完成，避免重复查询。

### 2.2 依赖方向

```mermaid
flowchart LR
    API["rbac/api.py<br/>/api/v1/rbac/**"] --> SVC["rbac/service.py<br/>RbacService / has_permission"]
    SVC --> REPO["rbac/repository.py<br/>RbacRepository"]
    SVC --> MODEL["rbac/model.py<br/>关联表 + MENU_CATALOG"]
    SVC --> SCHEMA["rbac/schema.py"]
    REPO --> MODEL
    CORE["core/permissions.py<br/>require_permission"] --> SVC
    DEPS["core/deps.py<br/>get_current_user"] --> REPO
    AUTH["modules/auth/service.py<br/>/auth/me"] --> SVC
```

### 2.3 与既有代码的集成点

| 集成点 | 说明 |
|--------|------|
| `src/main.py` | 注册 `rbac_router`：`app.include_router(rbac_router, prefix="/api/v1")` |
| `src/core/permissions.py` | `require_permission(code)` 委托 `rbac.service.has_permission(user, code)` 判定；并重导出 `collect_user_permission_codes`、`has_permission`，以兼容既有导入路径（如 `test/test_require_permission.py` 仍从 `src.core.permissions` 导入） |
| `src/core/deps.py` | `get_current_user` 校验令牌后，通过 `RbacRepository.get_user_with_access` 预加载 `User.roles → Role.permissions` |
| `src/modules/auth/service.py` | `GET /auth/me` 的权限码列表改为调用 `RbacService.get_permission_codes` |
| `src/modules/role/model.py`、`src/modules/user/model.py` | `user_roles`、`role_permissions` 关联表统一由 `rbac/model.py` 定义，`role/model.py` 保留导入以兼容既有代码 |
| `init_data.py` | 仍按 `permission_catalog` 同步 70 项权限与内置角色权限基线，不感知 `rbac` 子包内部实现 |

## 三、数据模型

本模块**不新增数据表与字段**，复用既有 5 张 RBAC 表：

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : "has"
    ROLES ||--o{ USER_ROLES : "assigned"
    ROLES ||--o{ ROLE_PERMISSIONS : "contains"
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : "granted"

    USERS {
        bigint id PK
        varchar username UK
        bool is_active
        bool is_superuser
    }
    ROLES {
        bigint id PK
        varchar code UK
        varchar name
    }
    PERMISSIONS {
        bigint id PK
        varchar code UK
        varchar name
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

- `user_roles`、`role_permissions` 定义在 `src/modules/rbac/model.py`，复合主键天然防重，外键带 `ondelete="CASCADE"`。
- 实体模型 `User`、`Role`、`Permission` 仍分别位于 `user/model.py`、`role/model.py`、`permission/model.py`。
- SQLite 默认关闭外键约束，`src/infra/database.py` 在连接事件中执行 `PRAGMA foreign_keys=ON` 兜底；删除用户/角色/权限时 Service 层仍显式清理关联表。

### 3.1 菜单授权目录

`rbac/model.py:MENU_CATALOG` 定义 16 个菜单与权限码的映射（与前端 `app/src/layouts/DashboardLayout.tsx` 保持一致）：

| key | 标题 | 路由 | 分组 | 所需权限码 |
|-----|------|------|------|------------|
| `dashboard` | 工作台 | `/` | platform | 无（登录即可访问） |
| `assistant` | 智能助手 | `/assistant` | platform | `assistant:chat` |
| `agents` | Agent管理 | `/agents` | platform | `agent:list` |
| `models` | 模型管理 | `/models` | platform | `model:list` |
| `prompts` | Prompt管理 | `/prompts` | platform | `prompt:list` |
| `knowledge` | 知识库 | `/knowledge` | platform | `knowledge:list` |
| `tools` | 工具管理 | `/tools` | platform | `tool:list` |
| `conversations` | 对话日志 | `/conversations` | platform | `conversation:list` |
| `analytics` | 数据统计 | `/analytics` | platform | `analytics:view` |
| `users` | 用户管理 | `/system/users` | system | `user:list` |
| `roles` | 角色管理 | `/system/roles` | system | `role:list` |
| `permissions` | 权限管理 | `/system/permissions` | system | `permission:list` |
| `api_keys` | API密钥 | `/system/api-keys` | system | `api_key:list` |
| `audit` | 审计日志 | `/system/audit` | system | `audit:list` |
| `alerts` | 告警规则 | `/system/alerts` | system | `alert:list` |
| `settings` | 系统配置 | `/system/settings` | system | `system_setting:read` |

## 四、授权规则与执行流

### 4.1 授权规则

1. **有效权限码**：`user → roles → permissions` 的权限码并集（去重）。无角色用户有效权限为空集。
2. **超级管理员**：`User.is_superuser = true` 绕过全部操作与菜单校验；其权限码列表取数据库全部权限码（含内置与自定义）。
3. **精确匹配**：权限码格式 `{模块}:{动作}`，区分大小写，不支持通配符（`agent:*` 不会匹配 `agent:list`）。
4. **即时生效**：不缓存用户权限，每次请求从数据库加载最新角色与权限；撤销角色/权限后同一 token 下一次请求立即按新权限判定。
5. **错误语义**：
   - 未登录 / token 无效 / 过期 / 已登出 / 用户被禁用 → HTTP 401，`{code: 401, message, data: null}`。
   - 受保护接口权限不足 → HTTP 403，`{code: 403, message: "无权限执行该操作", data: null}`。
   - 自查接口 `POST /rbac/check` 权限不足 → HTTP 200，`data.allowed = false`（用于前端条件渲染，不视为错误）。

### 4.2 受保护接口鉴权流程

```mermaid
flowchart TD
    A["请求受保护接口<br/>Depends(require_permission(code))"] --> B["get_current_user"]
    B --> C{Authorization Bearer token}
    C -->|缺失/非法/过期| E401["HTTP 401 code=401"]
    C -->|有效| D{jti 在 Redis 黑名单?}
    D -->|是| E401
    D -->|否| F["RbacRepository.get_user_with_access<br/>加载 users→roles→permissions"]
    F --> G{用户存在且 is_active?}
    G -->|否| E401
    G -->|是| H["has_permission(user, code)"]
    H --> I{is_superuser?}
    I -->|是| PASS["放行，进入接口处理函数"]
    I -->|否| J{code ∈ 权限码并集?}
    J -->|是| PASS
    J -->|否| E403["HTTP 403 code=403"]
```

### 4.3 自查接口鉴权流程

`/api/v1/rbac/me`、`/api/v1/rbac/check`、`/api/v1/rbac/menus` 仅依赖 `get_current_user`（登录即可访问），只返回/判断当前登录用户自身的授权数据，因此不声明额外权限码。

## 五、接口契约

统一响应信封：`{"code": 200, "message": "success", "data": ...}`。以下接口均需携带 `Authorization: Bearer <token>`。

### 5.1 `GET /api/v1/rbac/me` — 获取当前用户授权画像

响应 `data` 结构：

```json
{
  "user_id": 2,
  "username": "operator01",
  "is_superuser": false,
  "roles": [
    {"id": 2, "code": "operator", "name": "运营人员"}
  ],
  "permissions": ["agent:list", "agent:read", "model:list"],
  "menus": [
    {
      "key": "dashboard",
      "title": "工作台",
      "path": "/",
      "group": "platform",
      "required_permission": null,
      "allowed": true
    },
    {
      "key": "agents",
      "title": "Agent管理",
      "path": "/agents",
      "group": "platform",
      "required_permission": "agent:list",
      "allowed": true
    }
  ]
}
```

- 普通用户：`permissions` 为所有角色权限码并集去重后升序排列；`menus` 为全部 15 项菜单的 `allowed` 判定结果。
- 超级管理员：`is_superuser=true`，`permissions` 为数据库全部权限码（升序），`menus` 全部 `allowed=true`。
- 无角色用户：`roles=[]`、`permissions=[]`，仅 `dashboard` 菜单 `allowed=true`。
- 未登录：HTTP 401。

### 5.2 `POST /api/v1/rbac/check` — 校验当前用户操作权限

请求体：

```json
{
  "codes": ["agent:list", "agent:create"],
  "require_all": true
}
```

| 字段 | 类型 | 必填 | 规则 |
|------|------|------|------|
| `codes` | `string[]` | 是 | 1~100 项；每项去除首尾空白后不可为空；重复项自动去重并保持原顺序 |
| `require_all` | `bool` | 否 | 默认 `true`：全部满足才 `allowed=true`；`false`：任一满足即 `allowed=true` |

响应 `data` 结构：

```json
{
  "allowed": false,
  "is_superuser": false,
  "require_all": true,
  "results": [
    {"code": "agent:list", "allowed": true},
    {"code": "agent:create", "allowed": false}
  ]
}
```

- 超级管理员：任意权限码（含未知码）均 `allowed=true`。
- `codes` 为空数组或包含空白字符串：HTTP 422（Pydantic 校验失败）。
- 权限不足不返回 403，而是 HTTP 200 + `allowed=false`。

### 5.3 `GET /api/v1/rbac/menus` — 获取当前用户菜单访问权限

响应 `data` 为 `MenuAccess[]`（结构同 `/rbac/me` 中的 `menus`，包含全部 15 项菜单及 `allowed` 标记）。

- 菜单无 `required_permission`（如工作台）时，登录用户即可访问。
- 超级管理员所有菜单 `allowed=true`。

## 六、开发指南

### 6.1 为业务接口新增操作权限保护

1. 在 `src/core/permission_catalog.py:PERMISSION_CATALOG` 中新增权限点（编码格式 `{模块}:{动作}`），同步维护 `docs/design` 与前端 `app/src/constants/permissions.ts`。
2. 在业务模块 `api.py` 的路由声明中添加依赖：

   ```python
   from src.core.permissions import require_permission

   @router.post("", response_model=..., dependencies=[Depends(require_permission("module:create"))])
   async def create_item(...):
       ...
   ```

3. 运行 `python init_data.py`（或执行 `sync_permissions_and_roles`）将新权限写入内置角色基线。
4. 在 `test/test_api_permission_map.py:EXPECTED_PERMISSION_MAP` 登记路由与权限码映射，补充鉴权用例（无 token 401、无权限 403、有权限 200）。

### 6.2 在业务代码中做软性权限判断

需要根据权限返回不同数据（而非直接拒绝请求）时，使用服务层能力，不要在路由里重复拼权限集合：

```python
from src.modules.rbac.service import has_permission

can_export = has_permission(current_user, "module:export")
```

或注入 `RbacService` 做批量判断：

```python
from src.modules.rbac.service import RbacService

svc = RbacService(db)
result = svc.check_permissions(current_user, ["module:read", "module:export"], require_all=False)
```

> 前提：`current_user` 由 `get_current_user` 注入，其 `roles → permissions` 已预加载；不要再发起额外查询。

### 6.3 新增或调整菜单权限

1. 在 `src/modules/rbac/model.py:MENU_CATALOG` 增加/修改 `MenuDef`。
2. 同步修改前端 `app/src/layouts/DashboardLayout.tsx` 菜单配置与前端权限常量。
3. 在 `test/test_rbac_service.py` 与 `test/test_rbac_api.py` 补充菜单目录断言（key/path 唯一、所需权限码属于内置目录）。

### 6.4 开发约束

- 不新增/修改数据表字段；不新增第三方依赖。
- 权限目录是单一数据源，禁止在业务代码中硬编码游离的权限码清单。
- 不引入跨请求权限缓存（Redis 仅用于验证码与登出黑名单），确保权限变更即时生效。
- `service.py` 不依赖 FastAPI 请求/响应对象；`api.py` 只做参数接收与响应封装。
- 新增关联数据清理逻辑时，遵循 `role/service.py`、`permission/service.py`、`user/service.py` 的显式清理约定。

## 七、测试与验证

| 项目 | 路径 / 命令 |
|------|-------------|
| 新增测试用例 | `test/test_rbac_service.py`（10 项）、`test/test_rbac_repository.py`（4 项）、`test/test_rbac_api.py`（10 项） |
| 测试用例文档 | `docs/test/backend/RBAC模块-单元测试用例.md` |
| 测试报告 | `docs/test/backend/RBAC模块-单元测试报告.md` |
| 运行新增测试 | `.venv/Scripts/python.exe -m pytest test/test_rbac_service.py test/test_rbac_repository.py test/test_rbac_api.py -v` |
| 运行相关回归 | `.venv/Scripts/python.exe -m pytest test/test_api_permission_map.py test/test_require_permission.py test/test_auth_me.py -q` |
| 全量回归 | `.venv/Scripts/python.exe -m pytest -q` |

测试夹具说明：`test/conftest.py:rbac_env` 为每个用例创建独立临时 SQLite 与独立 `fakeredis`，通过 `dependency_overrides` 替换 `get_db` 与 `get_redis_client`，不会连接或污染本地 `chenguang.db`。

## 八、常见问题

| 问题 | 排查要点 |
|------|----------|
| 用户已分配角色仍返回 403 | 检查角色是否绑定权限码（`role_permissions`）；确认权限码精确匹配；确认用户 token 对应用户与角色绑定关系；确认不是仅分配了 `admin` 角色但 `is_superuser=false`（超管绕过只看 `is_superuser`） |
| 修改权限后需重新登录吗 | 不需要。每次请求重新从数据库加载用户→角色→权限；同一 token 下一次请求即按新权限判定 |
| 自查接口返回 401 | 检查 `Authorization: Bearer <token>` 是否缺失/格式错误/过期/已登出；用户被禁用同样返回 401 |
| `/rbac/check` 返回 422 | `codes` 为空数组、超过 100 项或包含纯空白字符串 |
| 菜单显示与权限不一致 | 核对 `rbac/model.py:MENU_CATALOG` 与前端 `DashboardLayout.tsx` 是否同步；后端返回的 `menus` 是权威判定结果 |
