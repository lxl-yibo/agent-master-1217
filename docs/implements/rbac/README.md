# 后端 RBAC 授权功能实现文档

> 文档范围：后端 RBAC 权限目录、接口鉴权依赖、认证接口（登录 / 登出 / 当前用户）、管理约束与初始化同步。
> 编写依据：以当前仓库实际实现代码为准（`src/`、`init_data.py`、`test/`），对应设计计划 `docs/design/plans/RBAC核心模块-plan.md`、`docs/design/plans/认证模块-plan.md` 与数据库设计报告 `docs/design/db/DATABASE_DESIGN_REPORT.md`。
> 编写日期：2026-12-21

## 文档导航

| 文档 | 内容 |
|------|------|
| [实现概览与架构](./README.md)（本文档） | 分层架构、数据模型、文件清单、关键设计要点 |
| [权限目录说明](./PERMISSION_CATALOG.md) | 70 个内置权限点分组明细、内置角色、operator 只读 18 项、废弃权限码 |
| [鉴权执行流](./AUTH_FLOW.md) | 缺 token → 解码 → jti 黑名单 → 用户存在/启用 → 超管放行 → 多角色并集匹配 → 403 |
| [接口权限映射表](./API_PERMISSION_MAP.md) | 全量 84 条路由的方法、路径、权限码与访问级别 |
| [认证接口契约](./AUTH_API_CONTRACT.md) | login / logout / me 请求响应示例、黑名单 TTL 与幂等规则、`/auth/me` 权限码规则 |
| [管理约束与初始化同步](./CONSTRAINTS_AND_INIT_SYNC.md) | 内置数据保护、禁删自身、关联表清理、统一响应信封与错误码、`init_data.py` 同步规则 |
| [RBAC 模块后端开发手册](./RBAC_MODULE_DEVELOPMENT_MANUAL.md) | `src/modules/rbac/` 独立子包的分层结构、授权规则、接口契约、扩展指南与排查手册 |
| [测试与验收说明](./TESTING_AND_ACCEPTANCE.md) | 运行命令、测试文件清单、结果概览、验收项覆盖 |
| [RBAC 授权功能单元测试报告](./RBAC_UNIT_TEST_REPORT.md) | `rbac-test-agent` 产出的单元测试执行报告（本文档引用，不修改） |

## 一、实现概览

本期后端实现了「用户 → 角色 → 权限码」的完整授权闭环，核心能力如下：

1. **权限目录单一数据源**：`src/core/permission_catalog.py` 集中定义 70 个内置权限点、内置角色编码（`admin` / `operator`）、operator 只读 18 项权限集合与 7 个废弃权限码。
2. **统一授权依赖**：`src/core/permissions.py` 提供 `require_permission(code)` 依赖工厂，核心判定委托 RBAC 子包 `src/modules/rbac/service.py`（`has_permission` / `collect_user_permission_codes`）；授权只在 FastAPI 依赖层实现，业务 Service / Repository 不感知鉴权。
3. **认证能力补齐**：登录签发携带 `jti` 的 JWT；登出将 `jti` 写入 Redis 黑名单（TTL = 令牌剩余有效期）；新增 `GET /api/v1/auth/me` 返回用户信息、角色与权限码；保留 `GET /api/v1/users/me`。
4. **全接口接入**：84 条业务/认证/验证码/健康检查/RBAC 自查路由中，74 条声明了权限码，4 条公开，6 条仅需登录。
5. **统一响应与状态码**：`BizException` 新增可选 `http_status`（默认 200），认证失败返回 HTTP 401，授权失败返回 HTTP 403，响应体统一为 `{code, message, data}`。
6. **即时生效**：每次请求从数据库读取 `users → roles → permissions`，不使用跨请求权限缓存；禁用用户、撤销角色/权限后下一次请求立即生效。
7. **管理约束与初始化同步**：内置角色/内置权限不可删除、禁止删除当前登录用户自身、删除时显式清理关联表；`init_data.py` 幂等同步 70 项权限、内置角色基线权限与默认管理员。
8. **RBAC 独立子包**：授权判定能力封装于 `src/modules/rbac/`（`model/repository/service/schema/api` 五层），提供 `/api/v1/rbac/me`、`/rbac/check`、`/rbac/menus` 自查接口与 16 项菜单授权目录；详见 [RBAC 模块后端开发手册](./RBAC_MODULE_DEVELOPMENT_MANUAL.md)。

不在本次范围：刷新令牌、会话管理、数据权限、多租户、动态菜单配置；前端权限控制属于前端范围，本文档仅描述后端边界。

## 二、分层架构

### 2.1 鉴权只在依赖层

```mermaid
flowchart LR
    C["HTTP 请求<br/>Authorization: Bearer"] --> R["FastAPI 路由<br/>dependencies=[Depends(require_permission(code))]"]
    R --> P["require_permission 依赖工厂<br/>src/core/permissions.py"]
    P --> U["get_current_user<br/>src/core/deps.py"]
    U --> J["JWT 提取与解码<br/>src/utils/jwt_utils.py"]
    U --> B[("Redis / fakeredis<br/>auth:blacklist:jti")]
    U --> D[("数据库<br/>users → roles → permissions")]
    P -->|通过| H[接口处理函数 api]
    H --> S["Service 层<br/>不感知鉴权"]
    S --> RP[Repository 层]
    RP --> D
```

- **路由声明**：各模块 `api.py` 使用 `dependencies=[Depends(require_permission("..."))]` 声明所需权限码；`require_permission` 返回的依赖函数上通过 `setattr(permission_checker, "required_permission", code)` 记录所声明的权限码，供测试与审计读取。
- **认证依赖**：`get_current_user` 负责提取 Bearer token、校验 JWT、检查黑名单、查询用户并校验存在与启用状态，同时显式预加载 `User.roles → Role.permissions`。
- **授权依赖**：`require_permission(code)` 内部依赖 `get_current_user`，实现超管放行、多角色权限码并集精确匹配与 403 抛出。
- **业务模块 Service / Repository**：不包含任何鉴权判断；只负责业务规则（内置数据保护、关联清理、分配校验）与数据访问。RBAC 授权判定集中在 `src/modules/rbac/` 子包。
- **认证模块自服务接口**：`/auth/login` 公开；`/auth/logout` 使用专用 `get_logout_current_user` + `get_current_token_payload`；`/auth/me` 与 `/users/me` 仅依赖 `get_current_user`。

### 2.2 运行时组件

| 组件 | 位置 | 职责 |
|------|------|------|
| 权限目录 | `src/core/permission_catalog.py` | 70 个内置权限点、内置角色编码、operator 只读集、废弃权限码与集合读取函数 |
| 授权依赖 | `src/core/permissions.py`、`src/modules/rbac/service.py` | `require_permission` 依赖工厂（core）委托 `collect_user_permission_codes` / `has_permission`（rbac） |
| 认证依赖 | `src/core/deps.py` | `get_current_user`、`get_logout_current_user`、`get_current_token_payload`、`PageParams` |
| JWT 工具 | `src/utils/jwt_utils.py` | `oauth2_scheme`、`encode_jwt`、`verify_jwt`、`get_token_remaining_seconds`、`jti_blacklist_key` |
| 异常与信封 | `src/core/exceptions.py`、`src/core/base_schema.py` | `BizException(code, message, http_status)`、401/403 常量、统一异常处理器、`ResponseSchema`、`PageResult` |
| 数据库基础设施 | `src/infra/database.py` | 异步引擎、`get_db` 事务提交/回滚、SQLite 连接开启 `PRAGMA foreign_keys=ON` 兜底 |
| 缓存 | `src/infra/redis_cache.py` | 本地开发使用 fakeredis 内存实现，接口与 Redis 一致 |
| 认证模块 | `src/modules/auth/{api,service,schema}.py` | 登录、登出、当前用户信息与权限 |
| RBAC 授权模块 | `src/modules/rbac/{model,repository,service,schema,api}.py` | 关联表与菜单目录、用户-角色-权限查询、权限/菜单判定、`/api/v1/rbac/**` 自查接口 |
| 用户 / 角色 / 权限模块 | `src/modules/{user,role,permission}/` | 管理接口、约束校验、关联表显式清理 |
| 业务模块 API | `src/modules/{agent,provider,model,prompt,knowledge,tool}/api.py` | 逐路由声明权限码 |
| 初始化同步 | `init_data.py` | 权限目录 upsert、废弃权限清理、内置角色与默认管理员同步 |

## 三、数据模型

本期**未新增或修改任何数据表字段**，复用现有 5 张 RBAC 相关表：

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

实现对应关系：

| 表 | ORM 模型 | 关键实现点 |
|----|----------|------------|
| `users` | `src/modules/user/model.py:User` | `username`、`email` 唯一索引；`is_active` 默认 `True`；`is_superuser` 默认 `False`；`roles` 关系 `secondary=user_roles`、`lazy="selectin"` |
| `roles` | `src/modules/role/model.py:Role` | `code` 唯一；`permissions` 关系 `secondary=role_permissions`、`lazy="selectin"` |
| `permissions` | `src/modules/permission/model.py:Permission` | `code` 唯一，即权限码 |
| `user_roles` | `rbac/model.py:user_roles`（`role/model.py` 保留导入兼容） | 复合主键 `(user_id, role_id)` 天然防重；外键 `ondelete="CASCADE"` |
| `role_permissions` | `rbac/model.py:role_permissions`（`role/model.py` 保留导入兼容） | 复合主键 `(role_id, permission_id)` 天然防重；外键 `ondelete="CASCADE"` |

其他说明：

- 3 张实体表继承 `BaseModel`，包含 `id`（SQLite 用 `Integer` 变体支持自增，MySQL 为 `BigInteger`）、`created_at`、`updated_at`。
- 2 张关联表不继承 `BaseModel`，仅有复合主键列。
- 虽然外键定义了 `ON DELETE CASCADE`，但 `BaseRepository.delete_by_id` 使用批量 DELETE，且 SQLite 默认不开启外键约束；因此 `src/infra/database.py` 在 SQLite 连接事件中执行 `PRAGMA foreign_keys=ON` 作为兜底，同时 Service 层仍显式清理关联表（见 [管理约束与初始化同步](./CONSTRAINTS_AND_INIT_SYNC.md)）。
- Redis 仅承载验证码 `captcha:{key}`（TTL 300 秒）与登出黑名单 `auth:blacklist:{jti}`，不缓存用户权限。

## 四、文件清单

### 4.1 新增文件

| 文件 | 说明 |
|------|------|
| `src/core/permission_catalog.py` | 权限目录单一数据源：`PermissionDef`、`PERMISSION_CATALOG`（70 项）、`BUILTIN_ROLE_CODES`、`OPERATOR_READONLY_PERMISSIONS`（18 项）、`DEPRECATED_PERMISSION_CODES`（7 项）、`get_builtin_permission_codes()` |
| `src/core/permissions.py` | 重导出 `collect_user_permission_codes` / `has_permission`，`require_permission(code)` 依赖工厂委托 RBAC 子包判定 |
| `src/modules/rbac/__init__.py` | RBAC 独立子包入口 |
| `src/modules/rbac/model.py` | `user_roles`、`role_permissions` 关联表、`MenuDef`、16 项 `MENU_CATALOG` 菜单授权目录 |
| `src/modules/rbac/schema.py` | 权限校验请求/结果、菜单访问、授权画像等 Pydantic 模型 |
| `src/modules/rbac/repository.py` | 用户权限预加载、用户权限码/角色码/全量权限码查询 |
| `src/modules/rbac/service.py` | `collect_user_permission_codes`、`has_permission`、`RbacService`（权限码/菜单/批量校验/授权画像） |
| `src/modules/rbac/api.py` | `GET /rbac/me`、`POST /rbac/check`、`GET /rbac/menus` 自查接口 |
| `test/conftest.py` | `rbac_env` 夹具：独立临时 SQLite + 独立 fakeredis + `httpx.AsyncClient`，通过 `dependency_overrides` 替换 `get_db` / `get_redis_client` |
| `test/rbac_helpers.py` | 测试辅助：创建权限/用户、绑定角色、签发令牌、构造 Authorization 头 |
| `test/test_permission_catalog.py` | 权限目录断言（70 项、分组顺序、内置角色、operator 只读集、废弃码） |
| `test/test_exceptions_http_status.py` | `BizException` 默认 HTTP 200 与 401/403 统一信封 |
| `test/test_jwt_rbac.py` | `jti/iat/exp` 签发、剩余有效期、黑名单 key、`oauth2_scheme.auto_error=False` |
| `test/test_auth_deps.py` | `get_current_user` 各类 401 场景、合法令牌、角色权限预加载 |
| `test/test_auth_login.py` | 登录成功签发令牌与业务码 10001~10004 回归 |
| `test/test_auth_logout.py` | 登出黑名单、TTL、幂等、旧令牌兼容、未登录/禁用用户拒绝 |
| `test/test_auth_me.py` | `/auth/me` 超管全量权限、多角色并集排序、无角色空权限、无 token 401、`/users/me` 保留 |
| `test/test_require_permission.py` | 403、无角色 403、超管绕过、多角色并集、权限即时生效、并集收集函数 |
| `test/test_api_permission_map.py` | 全量路由权限映射校验、受保护路由无 token 401、公开路由可达 |
| `test/test_rbac_constraints.py` | 内置角色/权限保护、禁删自身、关联清理、重复编码、无效 ID 原子失败 |
| `test/test_init_sync.py` | 权限同步幂等、废弃权限清理、自定义角色/权限/已有 admin 保留 |
| `test/test_rbac_management_api.py` | 角色/权限/用户管理接口成功路径 |
| `test/test_rbac_service.py` | RBAC 子包服务层与菜单目录（10 项） |
| `test/test_rbac_repository.py` | RBAC 子包仓储层查询（4 项） |
| `test/test_rbac_api.py` | `/api/v1/rbac/**` 接口契约、认证、校验与即时生效（10 项） |

### 4.2 修改文件

| 文件 | 变更要点 |
|------|----------|
| `src/core/exceptions.py` | `BizException` 增加 `http_status`（默认 200）；新增 `ERROR_CODE_400/401/403/404/500` 与消息常量；`ERR_PERM_NOT_FOUND=40003`；异常处理器按 `exc.http_status` 输出 HTTP 状态码，响应体保持 `{code, message, data: null}` |
| `src/core/deps.py` | `get_current_user` 增加黑名单检查、用户存在/启用校验、统一 401；`_load_user_with_permissions` 委托 `RbacRepository.get_user_with_access` 预加载 `roles → permissions`；新增 `get_current_token_payload`、`get_logout_current_user` |
| `src/utils/jwt_utils.py` | `oauth2_scheme` 改为 `auto_error=False`；`encode_jwt` 自动写入 `jti`（调用方已传则保留）、`iat`、`exp`；新增 `get_token_remaining_seconds`、`jti_blacklist_key` |
| `src/infra/database.py` | SQLite 连接事件开启 `PRAGMA foreign_keys=ON`（兜底，业务代码仍显式清理） |
| `src/modules/auth/api.py` | 新增 `POST /auth/logout`、`GET /auth/me`；`/auth/login` 保持公开 |
| `src/modules/auth/schema.py` | 新增 `RoleBrief`、`MeResponse` |
| `src/modules/auth/service.py` | 新增 `logout(payload, redis)`、`get_me(user)`（权限码复用 `RbacService.get_permission_codes`）；登录保持验证码/账号/密码校验与 `last_login` 更新 |
| `src/modules/user/model.py`、`src/modules/role/model.py` | `user_roles`、`role_permissions` 改由 `src/modules/rbac/model.py` 统一定义，原模块保留导入兼容 |
| `src/main.py` | 注册 `rbac` 模块路由（`/api/v1/rbac/**`） |
| `src/modules/user/{api,service,repository}.py` | 路由声明权限码；禁删自身；分配角色原子校验；显式清理 `user_roles`；`delete_user` 接收 `current_user_id` |
| `src/modules/role/{api,service,repository}.py` | 路由声明权限码；内置角色禁删；重复 code 校验；分配权限原子校验；显式清理 `user_roles` / `role_permissions` |
| `src/modules/permission/{api,service,repository}.py` | 路由声明权限码；内置权限禁删；重复 code 校验；显式清理 `role_permissions` |
| `src/modules/{agent,provider,model,prompt,knowledge,tool}/api.py` | 全量路由添加 `Depends(require_permission("..."))` |
| `init_data.py` | 新增 `sync_permissions_and_roles(session)` 与 `seed_auth(db)`；幂等同步权限目录、废弃权限清理、内置角色权限基线、默认管理员 |

## 五、关键实现要点

| 要点 | 实现方式 | 代码位置 |
|------|----------|----------|
| 单一权限数据源 | 目录常量 + 集合访问函数每次返回新集合 | `src/core/permission_catalog.py` |
| 权限精确匹配 | `has_permission(user, code)` 精确匹配，不支持通配 | `src/modules/rbac/service.py`、`src/core/permissions.py` |
| 超管放行 | `if user.is_superuser: return True` | `src/modules/rbac/service.py:has_permission` |
| 多角色并集 | 遍历 `user.roles → role.permissions` 收集 `permission.code` 去重 | `src/modules/rbac/service.py:collect_user_permission_codes` |
| 无跨请求缓存 | 每次请求重新查询数据库；ORM 关系 `lazy="selectin"` + `selectinload` 预加载 | `src/core/deps.py`、`src/modules/rbac/repository.py` |
| 缺少 Authorization 统一信封 | `OAuth2PasswordBearer(auto_error=False)`，缺 token 由 `_decode_token` 抛出 401 `BizException` | `src/utils/jwt_utils.py`、`src/core/deps.py` |
| 黑名单 TTL | `SET auth:blacklist:{jti} "1" EX remaining_seconds NX` | `src/modules/auth/service.py:logout` |
| 重复登出幂等 | 登出专用依赖跳过黑名单拒绝 + Redis `NX` 不重写已有 key | `src/core/deps.py`、`src/modules/auth/service.py` |
| 统一 401/403 | `BizException(code=401/403, http_status=401/403)`，处理器按 `http_status` 返回 | `src/core/exceptions.py` |
| 内置数据保护 | 删除前判断 `code` 是否属于内置角色集合/内置权限目录 | `role/service.py`、`permission/service.py` |
| 关联表显式清理 | 删除角色/权限/用户前显式 DELETE 对应关联表记录 | `role/service.py`、`permission/service.py`、`user/service.py` 及各自 Repository |
| 初始化幂等 | 权限按 `code` upsert；内置角色权限按基线差量增删；admin 用户仅不存在时创建 | `init_data.py:sync_permissions_and_roles` |

## 六、参考与依据

- `docs/design/plans/RBAC核心模块-plan.md`
- `docs/design/plans/认证模块-plan.md`
- `docs/design/db/DATABASE_DESIGN_REPORT.md`
- `docs/prd/PROJECT_SPEC_V2.md`（§4.1~§4.4、§7.1、附录 A）
- 源码：`src/core/`、`src/utils/jwt_utils.py`、`src/infra/`、`src/modules/`（含 `src/modules/rbac/`）、`init_data.py`
- 测试：`test/conftest.py`、`test/rbac_helpers.py` 及 15 个 RBAC/认证测试文件
- 测试产物：`docs/test/backend/RBAC模块-单元测试用例.md`、`docs/test/backend/RBAC模块-单元测试报告.md`
