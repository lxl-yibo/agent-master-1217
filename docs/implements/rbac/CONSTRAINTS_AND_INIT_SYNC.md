# 管理约束、统一响应与初始化同步

> 对应代码：`src/core/exceptions.py`、`src/core/base_schema.py`、`src/modules/{user,role,permission}/{service,repository,api}.py`、`src/infra/database.py`、`init_data.py`
> 相关测试：`test/test_rbac_constraints.py`、`test/test_rbac_management_api.py`、`test/test_exceptions_http_status.py`、`test/test_init_sync.py`

## 一、统一响应信封

### 1.1 成功响应

`src/core/base_schema.py`：

```python
class ResponseSchema(BaseModel, Generic[T]):
    code: int = 200
    message: str = "success"
    data: Optional[T] = None

class PageResult(BaseModel, Generic[T]):
    items: list[T] = []
    total: int = 0
    page: int = 1
    page_size: int = 20
```

- 普通成功响应：`{"code": 200, "message": "success", "data": <业务数据>}`。
- 分页响应 `data` 为 `PageResult`：`{"items": [...], "total": N, "page": P, "page_size": S}`。
- 部分接口返回自定义 `message`，例如 `DELETE /api/v1/permissions/{permission_id}` 成功返回 `{"code": 200, "message": "permission 删除成功", "data": null}`。

### 1.2 异常响应与 HTTP 状态码

`src/core/exceptions.py`：

```python
class BizException(Exception):
    def __init__(
        self,
        code: int = 400,
        message: str = "业务异常",
        http_status: int = 200,
    ) -> None:
        ...
```

- `http_status` 默认 `200`，保持既有「HTTP 200 + 业务码」行为。
- 认证失败传 `http_status=401`，授权失败传 `http_status=403`。
- 异常处理器 `biz_exception_handler` 输出：

```python
JSONResponse(
    status_code=exc.http_status,
    content={"code": exc.code, "message": exc.message, "data": None},
)
```

自定义常量：

| 常量 | 值 |
|------|----|
| `ERROR_CODE_400` / `ERROR_MSG_400` | `400` / `请求参数错误` |
| `ERROR_CODE_401` / `ERROR_MSG_401` | `401` / `未登录或 token 已过期` |
| `ERROR_CODE_403` / `ERROR_MSG_403` | `403` / `无权限执行该操作` |
| `ERROR_CODE_404` / `ERROR_MSG_404` | `404` / `资源不存在` |
| `ERROR_CODE_500` / `ERROR_MSG_500` | `500` / `服务器内部错误` |
| `ERR_PERM_NOT_FOUND` / `ERR_PERM_NOT_FOUND_MSG` | `40003` / `权限不存在` |

未捕获异常由 `global_exception_handler` 记录日志并返回 HTTP 500：

```json
{"code": 500, "message": "服务器内部错误", "data": null}
```

> 说明：`register_exception_handlers` 只注册了 `BizException` 与通用 `Exception` 处理器；请求体校验失败（FastAPI 默认 HTTP 422）与未匹配路由（FastAPI 默认 404）沿用框架默认响应格式，不走 `BizException` 信封。

### 1.3 错误码与 HTTP 状态汇总

#### 认证 / 授权（HTTP 状态码与响应体 `code` 一致）

| 场景 | HTTP 状态 | `code` | `message` | 抛出位置 |
|------|-----------|--------|-----------|----------|
| 缺 token / 非法 / 过期 / 黑名单 / `sub` 非法 | 401 | 401 | `未登录或 token 已过期` | `src/core/deps.py:_raise_unauthorized` |
| token 对应用户不存在 | 401 | 401 | `用户不存在` | `src/core/deps.py:_validate_user` |
| 用户被禁用 | 401 | 401 | `账号已被禁用` | `src/core/deps.py:_validate_user` |
| 缺少接口所需权限码 | 403 | 403 | `无权限执行该操作` | `src/core/permissions.py:require_permission` |

#### 登录 / 验证码业务码（HTTP 200）

| `code` | `message` | 场景 | 抛出位置 |
|--------|-----------|------|----------|
| 10001 | `验证码不存在或已过期` | 验证码 key 不存在 | `CaptchaService.verify_captcha` |
| 10002 | `验证码错误` | 验证码文本不匹配 | `CaptchaService.verify_captcha` |
| 10002 | `用户不存在` | 登录时用户名不存在 | `AuthService.login` |
| 10003 | `密码错误` | 登录密码校验失败 | `AuthService.login` |
| 10004 | `用户已被禁用` | 登录用户 `is_active=false` | `AuthService.login` |

#### 管理接口业务码（HTTP 200）

| 场景 | `code` | `message` | 抛出位置 |
|------|--------|-----------|----------|
| 创建权限时 `code` 重复 | 30001 | `权限码已存在` | `PermissionService.create_permission` |
| 权限不存在（详情/更新/删除） | 40003 | `权限不存在` | `PermissionService.get_permission` |
| 删除内置权限 | 400 | `内置权限 {code} 不可删除` | `PermissionService.delete_permission` |
| 创建角色时 `code` 重复 | 400 | `角色编码 {code} 已存在` | `RoleService.create_role` |
| 角色不存在（详情/更新/删除/分配权限） | 404 | `角色 {role_id} 不存在` | `RoleService.get_role` |
| 删除内置角色 | 400 | `内置角色 {code} 不可删除` | `RoleService.delete_role` |
| 分配角色权限含不存在的权限 ID | 40003 | `有部分权限不存在` | `RoleService.assign_permissions` |
| 创建用户时用户名重复 | 400 | `用户名已存在` | `UserService.create_user` |
| 创建用户时邮箱重复 | 400 | `邮箱已存在` | `UserService.create_user` |
| 用户不存在（详情/角色列表/删除） | 404 | `用户不存在` | `UserService.get_user` / `delete_user` |
| 分配角色时目标用户不存在 | 30001 | `用户不存在` | `UserService.assign_roles` |
| 分配角色含不存在的角色 ID | 30002 | `有部分角色不存在` | `UserService.assign_roles` |
| 删除当前登录用户自身 | 400 | `不能删除当前登录用户` | `UserService.delete_user` |

> 上述管理接口业务异常均未传 `http_status`，因此 HTTP 状态码为 200；测试 `test/test_rbac_constraints.py` 均以 `resp.status_code == 200` 且 `resp.json()["code"] != 200` 验证。

## 二、角色与权限管理约束

### 2.1 内置角色保护

| 约束 | 实现 |
|------|------|
| 内置角色范围 | `BUILTIN_ROLE_CODES = {"admin", "operator"}` |
| 禁止删除 | `RoleService.delete_role` 在 `get_role` 之后判断 `role.code in BUILTIN_ROLE_CODES`，命中抛 `BizException(code=400, message=f"内置角色 {role.code} 不可删除")`，删除与清理逻辑均不执行，数据库无变更 |
| `code` 不可修改 | `RoleUpdate` 仅含 `name: str | None` 与 `description: str | None` |
| 名称/描述可编辑 | `RoleService.update_role` 按非空值更新 `name`（`data.name or role.name`）与 `description`（`data.description or role.description`） |
| 权限分配 | `PUT /roles/{role_id}/permissions` 未对内置角色做额外拦截；但重新执行 `init_data.py` 同步时会把内置角色权限恢复为基线（admin 70 项、operator 18 项） |
| 删除关联清理 | 仅对非内置角色执行：`clear_user_roles(role_id)` → `clear_role_permissions(role_id)` → `delete_by_id(role_id)` |
| 删除成功响应 | `ResponseSchema[None](data=None)` → `{"code": 200, "message": "success", "data": null}` |

### 2.2 内置权限点保护

| 约束 | 实现 |
|------|------|
| 内置权限范围 | `get_builtin_permission_codes()`，即 `PERMISSION_CATALOG` 中 70 个权限码 |
| 禁止删除 | `PermissionService.delete_permission` 查询到权限后判断 `perm.code in get_builtin_permission_codes()`，命中抛 `BizException(code=400, message=f"内置权限 {perm.code} 不可删除")`，不执行关联清理与删除 |
| `code` 不可修改 | `PermissionUpdate` 仅含 `name: str | None` 与 `description: str | None` |
| 名称/描述可编辑 | `PermissionService.update_permission` 对 `if data.name:` / `if data.description:` 做非空更新；内置权限同样允许编辑，但再次执行同步时会被目录定义覆盖为新 `name`/`description` |
| 自定义权限可删除 | 非内置权限先 `clear_role_permissions(permission_id)` 清理 `role_permissions`，再 `delete_by_id(permission_id)` |
| 删除成功响应 | `ResponseSchema(message="permission 删除成功")` → `{"code": 200, "message": "permission 删除成功", "data": null}` |

### 2.3 禁止删除当前登录用户自身

- 路由 `DELETE /api/v1/users/{user_id}` 同时依赖 `require_permission("user:delete")` 与参数级 `current_user: User = Depends(get_current_user)`。
- 接口将 `current_user.id` 传入 `UserService.delete_user(user_id, current_user_id=current_user.id)`。
- 服务逻辑顺序：查询目标用户（不存在 → `code=404`「用户不存在」）→ 若 `current_user_id == user_id` → 抛 `BizException(code=400, message="不能删除当前登录用户")` → 否则 `clear_user_roles(user_id)` → `delete_by_id(user_id)`。
- 该校验在 Service 层执行，超级管理员亦不豁免；路由 `response_model` 为 `ResponseSchema[bool]`，成功时返回 `ResponseSchema()`，即 `{"code": 200, "message": "success", "data": null}`。

### 2.4 关联表显式清理

`BaseRepository.delete_by_id` 使用 `delete(self.model).where(self.model.id == id)` 批量 DELETE，不会触发 ORM 关系级联；SQLite 默认也未开启外键约束。因此删除操作由 Service 显式清理：

| 删除对象 | 清理顺序 | Repository 方法 |
|----------|----------|-----------------|
| 角色（非内置） | 1. `user_roles` 中 `role_id` 匹配记录<br/>2. `role_permissions` 中 `role_id` 匹配记录<br/>3. 删除 `roles` 记录 | `RoleRepository.clear_user_roles`、`RoleRepository.clear_role_permissions` |
| 权限（非内置） | 1. `role_permissions` 中 `permission_id` 匹配记录<br/>2. 删除 `permissions` 记录 | `PermissionRepository.clear_role_permissions` |
| 用户（非自身） | 1. `user_roles` 中 `user_id` 匹配记录<br/>2. 删除 `users` 记录 | `UserRepository.clear_user_roles` |

兜底与防重：

- `src/infra/database.py` 在 SQLite 引擎的 `connect` 事件中执行 `PRAGMA foreign_keys=ON`；
- `user_roles`、`role_permissions` 使用复合主键天然防重；
- 外键定义保留 `ondelete="CASCADE"`；
- 测试 `test/test_rbac_constraints.py` 在开启 SQLite 外键的隔离库中验证删除后关联表计数为 0。

### 2.5 唯一性约束

| 对象 | 应用层校验 | 数据库约束 | 重复时返回 |
|------|------------|------------|------------|
| 权限 `code` | `PermissionService.create_permission` 先 `get_by_code` | `permissions.code` 唯一 | `code=30001`，`message="权限码已存在"` |
| 角色 `code` | `RoleService.create_role` 先 `get_by_code` | `roles.code` 唯一 | `code=400`，`message="角色编码 {code} 已存在"` |
| 用户名 | `UserService.create_user` 先 `get_by_username` | `users.username` 唯一索引 | `code=400`，`message="用户名已存在"` |
| 邮箱 | `UserService.create_user` 先 `get_by_email` | `users.email` 唯一索引 | `code=400`，`message="邮箱已存在"` |

> 权限 `code` 的格式（如 `{模块}:{动作}`）未在服务层做正则校验，由调用方与权限目录规范约定。

### 2.6 分配校验：无效 ID 原子失败

**分配用户角色** `PUT /api/v1/users/{user_id}/roles`（`UserService.assign_roles`）：

1. 查询目标用户；不存在抛 `BizException(code=30001, message="用户不存在")`；
2. `unique_ids = list(dict.fromkeys(role_ids))` 去重并保持顺序；
3. `RoleRepository.get_by_ids(unique_ids)` 批量查询 `Role`；
4. 若 `len(role_list) != len(unique_ids)`，抛 `BizException(code=30002, message="有部分角色不存在")`；
5. 校验通过后 `user.roles = role_list` 整体替换，调用 `repo.update(user)`（flush + refresh）；
6. 返回 `UserWithRolesRead`（含刷新后的 `roles`）。

**分配角色权限** `PUT /api/v1/roles/{role_id}/permissions`（`RoleService.assign_permissions`）：

1. `get_role(role_id)`；不存在抛 `code=404`；
2. `unique_ids = list(dict.fromkeys(permission_ids))` 去重并保持顺序；
3. `PermissionRepository.get_by_ids(unique_ids)` 批量查询 `Permission`；
4. 若 `len(permission_list) != len(unique_ids)`，抛 `BizException(code=40003, message="有部分权限不存在")`；
5. 校验通过后 `role.permissions = permission_list` 整体替换，调用 `repo.update(role)`；
6. 返回 `RoleRead`（含刷新后的 `permissions`）。

原子性保证：

- 无效 ID 校验发生在赋值之前，校验失败时不会修改现有角色/权限关联；
- `get_db` 依赖在异常时执行 `await session.rollback()`，不会留下部分成功数据；
- 测试 `test_assign_roles_with_invalid_id_no_partial_success` 与 `test_assign_permissions_with_invalid_id_no_partial_success` 验证原有 `user_roles` / `role_permissions` 关联保持不变。

### 2.7 其他查询与更新行为（按实际实现）

- `RoleRead.permissions` 嵌套返回角色拥有的权限；`GET /roles/{role_id}`、`POST /roles`、`PUT /roles/{role_id}`、`PUT /roles/{role_id}/permissions` 均返回 `RoleRead`。`Role.permissions` 关系设置 `lazy="selectin"`，`RoleRepository` 查询时自动加载。
- `UserRead` 仅含 `id/username/email/is_active`；`UserWithRolesRead` 额外含 `roles: list[RoleRead]`，用于 `GET /users/{user_id}` 与 `PUT /users/{user_id}/roles`。
- `GET /users/{user_id}/roles` 返回 `list[RoleRead]`，无角色时返回空数组 `[]`。
- 更新接口只更新非空字段：角色名称/描述为空字符串时不覆盖（`or` 逻辑）；权限名称/描述为空字符串时不更新（`if` 判断）。
- 全量列表默认受 `BaseRepository.get_all(offset=0, limit=100)` 限制：`GET /permissions/`、`GET /roles/` 默认最多返回 100 条；`GET /users` 接收 `offset`（默认 0）、`limit`（默认 100）查询参数。
- 分页搜索接口使用 `PageParams`：`page >= 1`、`1 <= page_size <= 100`、可选 `keyword` 模糊匹配：用户搜索字段 `username/email`，角色搜索字段 `name/code`，权限搜索字段 `code/name`；结果按 `id` 升序。

## 三、初始化与同步（`init_data.py`）

### 3.1 入口与执行顺序

- 命令：`python init_data.py`（使用项目虚拟环境解释器执行；脚本为异步 `asyncio.run(main())`）。
- `--auth-only`：仅执行 `sync_permissions_and_roles` 权限同步与内置角色基线维护，跳过全部业务演示数据，供 `bootstrap_db.py` 在存量数据库上补齐鉴权数据。
- `main()` 流程：

```mermaid
flowchart TD
    A["python init_data.py"] --> B["engine.begin: Base.metadata.create_all"]
    B --> C["AsyncSessionLocal 开启会话"]
    C --> D["seed_auth(db)"]
    D --> E["seed_providers_and_models"]
    E --> F["seed_prompts"]
    F --> G["seed_knowledge"]
    G --> H["seed_tools"]
    H --> I["seed_agents"]
    I --> J["db.commit"]
    J --> K["统计各表数量并打印"]
```

- `seed_auth(db)` 直接调用 `sync_permissions_and_roles(db)`，随后打印固定摘要：`[auth] 权限同步完成: 角色 2, 权限 70`（数字取自 `ROLE_DEFS` / `PERMISSION_CATALOG` 常量长度）。
- **无论数据库是否已有用户，每次执行都会运行权限同步**；其余演示数据种子函数仅在对应表计数为 0 时写入（`seed_providers_and_models`、`seed_prompts`、`seed_knowledge`、`seed_tools`、`seed_agents`）。

### 3.2 内置角色与默认管理员定义

```python
ROLE_DEFS = [
    ("admin", "管理员", "系统管理员,拥有全部权限"),
    ("operator", "运营人员", "日常业务操作人员"),
]
ADMIN_CREDENTIALS = ("admin", "123456", "admin@example.com")
```

### 3.3 `sync_permissions_and_roles(session)` 五步规则

#### 步骤 1：upsert 70 个内置权限点

1. 查询 `Permission` 全部记录，按 `code` 建立映射；
2. 遍历 `PERMISSION_CATALOG`：
   - 已存在：更新 `existing.name = perm_def.name`、`existing.description = perm_def.description`（以目录为准覆盖手工修改）；
   - 不存在：新增 `Permission(code, name, description)`；
3. `await session.flush()`。

#### 步骤 2：清理 7 个废弃权限码

1. 查询 `Permission.id WHERE code IN DEPRECATED_PERMISSION_CODES`；
2. 若存在：
   - 先 `DELETE FROM role_permissions WHERE permission_id IN (...)`（解除所有角色，包括自定义角色的关联）；
   - 再 `DELETE FROM permissions WHERE id IN (...)`；
   - `await session.flush()`。

#### 步骤 3：创建缺失的内置角色

1. 查询 `Role WHERE code IN {"admin", "operator"}`；
2. 对 `ROLE_DEFS` 中每个角色：若 `code` 不存在则新增 `Role(code, name, description)`；
3. 已存在的内置角色**不覆盖**其 `name`/`description`；
4. 不触碰任何自定义角色；
5. `await session.flush()`。

#### 步骤 4：同步内置角色权限基线

1. 查询全部 `(Permission.code, Permission.id)` 建立映射；
2. 计算目标集合：
   - `admin`：全部内置权限码（70 项）对应的权限 ID；
   - `operator`：`OPERATOR_READONLY_PERMISSIONS`（18 项）对应的权限 ID；
3. 对每个内置角色：
   - 查询当前 `role_permissions` 中该角色的 `permission_id` 集合 `existing_ids`；
   - `to_remove = existing_ids - desired_ids`：删除差集关联（基线之外的权限，包括自定义权限被手工绑定到内置角色的情况）；
   - `to_add = desired_ids - existing_ids`：批量插入缺失关联；
4. `await session.flush()`；
5. 自定义角色的权限关联不被读取、不被修改。

#### 步骤 5：默认管理员用户仅不存在时创建并确保绑定 admin 角色

1. 查询 `User WHERE username == "admin"`；
2. 若不存在，创建：
   - `username="admin"`、`email="admin@example.com"`；
   - `hashed_password=hash_password("123456")`（bcrypt）；
   - `is_superuser=True`、`is_active=True`；
   - `flush()` 并打印 `[auth] 创建默认管理员用户 [admin]`（不输出密码）；
3. 若已存在，不修改邮箱、密码、启用/超管标志；
4. 查询 `user_roles` 是否已有 `(admin_user.id, admin_role.id)` 关联，不存在则插入；
5. 不删除 admin 用户已有的其他角色关联；
6. `await session.flush()`。

### 3.4 幂等性对照表

| 数据对象 | 重复执行同步的行为 |
|----------|--------------------|
| 70 个内置权限点 | 按 `code` upsert；已存在仅更新 `name`/`description`，不重复插入 |
| 7 个废弃权限码 | 若存在则先删 `role_permissions` 关联再删权限记录；不存在则无操作 |
| `admin` / `operator` 角色 | 不存在则创建；已存在保留原 `name`/`description`，不重复创建 |
| 内置角色权限关联 | 按基线差量增删，结果恒为 admin=70、operator=18；重跑无重复 |
| 自定义角色 | 不创建、不删除、不修改其名称/描述/权限关联 |
| 自定义权限 | 不删除、不修改；权限总数 = 70 + 自定义数量 |
| `admin` 用户 | 不存在时创建；已存在不重复创建、不改动字段；确保 admin 角色关联存在 |

### 3.5 升级与变更流程

- **新环境**：`python init_data.py` 完成建表、权限同步、内置角色、默认管理员与演示数据。
- **一键启动**：`start.bat` 调用 `bootstrap_db.py`，在完成建库/迁移后自动执行 `python init_data.py --auth-only`，保证存量数据库的权限目录与内置角色基线与代码一致，不写入业务演示数据。
- **已有环境升级**：再次执行 `python init_data.py`，幂等同步 70 项权限、清理废弃权限、恢复内置角色基线并确保默认管理员存在。
- **权限目录升级**：修改 `src/core/permission_catalog.py` → 更新路由声明与 `test/test_api_permission_map.py` 期望映射 → 更新相关数量断言 → 执行 `python init_data.py` 同步。
- **管理员密码提示**：默认管理员 `admin / 123456` 为演示凭据，已存在时同步不会重置密码。

### 3.6 同步相关测试

| 测试用例 | 覆盖点 |
|----------|--------|
| `test/test_init_sync.py::test_sync_from_old_12_permissions_is_idempotent` | 从旧 12 项权限与内置角色出发连续同步两次：权限总数 70、7 个废弃码清除及其关联清理、admin 绑定 70 项、operator 绑定 18 项、自定义角色保留 `user:list` 且废弃 `agent:*` 关联被清理、不重复创建角色/admin 用户、`name`/`description` 以目录为准覆盖 |
| `test/test_init_sync.py::test_sync_preserves_custom_role_and_custom_permission_and_existing_admin` | 自定义权限 `report:view` 与自定义角色 `analyst` 关联保留（权限总数 70）；已存在 admin 用户不重复创建、邮箱/密码不被覆盖，且确保绑定 `admin` 角色并保留原 `analyst` 角色关联 |
