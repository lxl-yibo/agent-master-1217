# RBAC 模块后端单元测试用例

> 对应模块：`src/modules/rbac/`（RBAC 授权子包）
> 测试框架：pytest + pytest-asyncio
> 编写日期：2026-12-22
> 测试报告：[RBAC模块-单元测试报告.md](./RBAC模块-单元测试报告.md)

## 一、测试范围

RBAC 子包负责「登录用户 → 角色 → 权限码」的授权判定与自查能力，本次单元测试覆盖：

1. `model.py`：RBAC 关联表（`user_roles`、`role_permissions`）与 15 项菜单授权目录。
2. `repository.py`：用户-角色-权限关系查询、权限码去重排序、角色编码查询。
3. `service.py`：有效权限码并集、精确匹配、超管放行、批量权限校验（全部/任一模式）、菜单访问判定、授权画像组装。
4. `api.py`：`GET /api/v1/rbac/me`、`POST /api/v1/rbac/check`、`GET /api/v1/rbac/menus` 的认证、业务响应与参数校验。
5. 回归：`src/core/permissions.py` 授权依赖、`src/core/deps.py` 用户权限预加载、`/auth/me` 权限码返回、全量路由权限映射。

## 二、测试环境与隔离

| 项目 | 说明 |
|------|------|
| 执行解释器 | `.venv/Scripts/python.exe` |
| Python / pytest | Python 3.15.3、pytest 9.0.2、pytest-asyncio 1.3.0（asyncio mode = STRICT） |
| 隔离夹具 | `test/conftest.py:rbac_env`：每个用例独立临时 SQLite（`sqlite+aiosqlite`）+ 独立 `fakeredis` + `httpx.AsyncClient(ASGITransport)`，不连接 `chenguang.db` |
| 测试辅助 | `test/rbac_helpers.py`：`create_permissions`、`create_user`、`bind_role`、`make_token`、`auth_headers` |
| 异步用例 | 全部使用 `@pytest.mark.asyncio` 装饰 |

## 三、用例清单（共 24 项）

### 3.1 菜单目录与纯函数（`test/test_rbac_service.py` 前半部分）

| 编号 | 用例名 | 前置条件 | 步骤 / 输入 | 预期结果 |
|------|--------|----------|-------------|----------|
| RBAC-MOD-01 | `test_menu_catalog_has_unique_keys_paths_and_known_permissions` | 无 | 读取 `MENU_CATALOG` 与内置权限目录 | 共 15 项；`key`、`path` 均唯一；包含 `dashboard/agents/users/roles/permissions/settings`；非空 `required_permission` 均属于 69 项内置权限码 |
| RBAC-MOD-02 | `test_collect_user_permission_codes_unions_roles_and_deduplicates` | 构造含两个角色的用户：角色 A `agent:list/agent:read`，角色 B `agent:read/model:list` | 调用 `collect_user_permission_codes`；再构造无角色用户调用 | 返回三码并集去重 `{agent:list, agent:read, model:list}`；无角色返回空集合 |
| RBAC-MOD-03 | `test_has_permission_superuser_bypasses_and_exact_match_only` | 普通用户仅拥有 `agent:list`；另一个超管用户无角色 | 对普通用户校验 `agent:list`、`agent:create`、`agent:*`；对超管校验 `any:unknown` | 普通用户有权限码返回 `True`，未授权码与通配码返回 `False`；超管任意权限码返回 `True` |

### 3.2 服务层（`test/test_rbac_service.py`）

| 编号 | 用例名 | 前置条件 | 步骤 / 输入 | 预期结果 |
|------|--------|----------|-------------|----------|
| RBAC-MOD-04 | `test_check_permissions_supports_all_and_any_modes` | 用户角色仅绑定 `agent:list`，已预加载 roles→permissions | 分别以 `require_all=True`、`require_all=False`、单码、重复码调用 `RbacService.check_permissions` | 全部模式 `allowed=False` 且 results 中 `agent:list=True`、`agent:create=False`；任一模式 `allowed=True`；单码结果为 1 项；重复码去重后仅 1 项 |
| RBAC-MOD-05 | `test_check_permissions_superuser_allows_unknown_code` | 超管用户无任何角色 | 校验 `["agent:create","custom:unknown"]` | `allowed=True`、`is_superuser=True`，所有 result 项 `allowed=True` |
| RBAC-MOD-06 | `test_get_menu_accesses_filters_by_user_permissions` | 普通用户仅绑定 `agent:list` | 调用 `get_menu_accesses` 并转为 key→菜单映射 | 返回全部 15 项；`dashboard` 允许且无所需权限码；`agents` 允许且所需权限码为 `agent:list`；`models`、`users` 不允许 |
| RBAC-MOD-07 | `test_get_menu_accesses_superuser_all_allowed` | 超管用户 | 调用 `get_menu_accesses` | 返回 15 项且 `allowed` 全部为 `True` |
| RBAC-MOD-08 | `test_get_permission_codes_superuser_returns_all_db_permissions` | 数据库存在 `z:perm/a:perm/m:perm`，用户为超管 | 调用 `get_permission_codes` | 返回 `["a:perm","m:perm","z:perm"]`（数据库全量、去重排序） |
| RBAC-MOD-09 | `test_get_permission_codes_regular_user_union_sorted` | 普通用户绑定两个角色，权限并集为 `tool:list/agent:read/agent:list` | 调用 `get_permission_codes` | 返回 `["agent:list","agent:read","tool:list"]`（并集去重排序） |
| RBAC-MOD-10 | `test_get_profile_contains_roles_permissions_and_menus` | 普通用户绑定角色 `analyst`（名称「分析师」），权限 `agent:list` | 调用 `get_profile` | 返回 `user_id/username/is_superuser=False`；roles 含 `analyst`/「分析师」；permissions 为 `["agent:list"]`；menus 共 15 项，`agents` 允许、`tools` 不允许 |

### 3.3 仓储层（`test/test_rbac_repository.py`）

| 编号 | 用例名 | 前置条件 | 步骤 / 输入 | 预期结果 |
|------|--------|----------|-------------|----------|
| RBAC-MOD-11 | `test_get_user_with_access_preloads_roles_and_permissions` | 用户绑定角色 `rbac_repo_role` 及权限 `agent:list` | `RbacRepository.get_user_with_access(user.id)`；再查询不存在的 `999999` | 返回用户且已加载 `roles` 与 `roles[0].permissions`；不存在的 ID 返回 `None` |
| RBAC-MOD-12 | `test_get_permission_codes_for_user_distinct_and_sorted` | 用户两角色权限并集 `agent:list/agent:read/model:list`（含重复） | 调用 `get_permission_codes_for_user`；再查询不存在用户 | 返回去重排序列表；不存在用户返回 `[]` |
| RBAC-MOD-13 | `test_get_all_permission_codes_sorted_and_distinct` | 数据库创建 `z:perm/a:perm/m:perm` | 调用 `get_all_permission_codes` | 返回 `["a:perm","m:perm","z:perm"]` |
| RBAC-MOD-14 | `test_get_role_codes_for_user_sorted` | 用户绑定角色 `z_role`、`a_role` | 调用 `get_role_codes_for_user`；再查询不存在用户 | 返回 `["a_role","z_role"]`；不存在用户返回 `[]` |

### 3.4 API 层（`test/test_rbac_api.py`）

| 编号 | 用例名 | 前置条件 | 步骤 / 输入 | 预期结果 |
|------|--------|----------|-------------|----------|
| RBAC-MOD-15 | `test_rbac_endpoints_reject_anonymous_requests` | 无 Authorization 头 | 请求 `GET /rbac/me`、`GET /rbac/menus`、`POST /rbac/check` | 全部 HTTP 401，响应体 `code=401`、`data=None`（统一信封） |
| RBAC-MOD-16 | `test_get_rbac_me_returns_regular_user_profile` | 普通用户绑定角色 `rbac_api_role`（「测试角色」）及 `agent:list` | 带 token 请求 `GET /api/v1/rbac/me` | HTTP 200、`code=200`；返回用户信息、角色、权限 `["agent:list"]`、15 项菜单；`dashboard/agents` 允许，`models/users` 不允许 |
| RBAC-MOD-17 | `test_get_rbac_me_for_user_without_roles` | 普通用户无任何角色 | 请求 `GET /api/v1/rbac/me` | HTTP 200；`roles=[]`、`permissions=[]`；仅 `dashboard` 允许，其余菜单均不允许 |
| RBAC-MOD-18 | `test_get_rbac_me_superuser_returns_all_permissions` | 数据库权限 `custom:extra`、`agent:list`，用户为超管 | 请求 `GET /api/v1/rbac/me` | HTTP 200；`is_superuser=True`；`permissions=["agent:list","custom:extra"]`；15 项菜单全部允许 |
| RBAC-MOD-19 | `test_rbac_check_supports_single_and_batch_modes` | 普通用户仅绑定 `agent:list` | 分别请求单码、全部模式、任一模式、重复码 | 单码 `allowed=True` 且结构完整；全部模式 `allowed=False` 且逐项结果正确；任一模式 `allowed=True`；重复码结果去重仅 1 项 |
| RBAC-MOD-20 | `test_rbac_check_superuser_allows_any_code` | 超管用户 | 请求校验 `["agent:create","custom:unknown"]` | HTTP 200；`allowed=True`、`is_superuser=True`，所有项允许 |
| RBAC-MOD-21 | `test_rbac_check_reflects_permission_change_immediately` | 用户角色绑定 `agent:list`，持有 token | 先校验 `agent:list`；再从 `role_permissions` 删除该权限；用同一 token 再次校验 | 第一次 `allowed=True`；第二次 `allowed=False`（无跨请求缓存） |
| RBAC-MOD-22 | `test_rbac_check_rejects_empty_or_blank_codes` | 已登录用户 | 请求体分别为 `{"codes": []}` 与 `{"codes": ["   "]}` | 均返回 HTTP 422（Pydantic 边界校验） |
| RBAC-MOD-23 | `test_get_rbac_menus_returns_all_menu_accesses` | 普通用户仅绑定 `model:list` | 请求 `GET /api/v1/rbac/menus` | HTTP 200；返回 15 项；`dashboard/models` 允许，`agents/users` 不允许；`users.group == "system"` |
| RBAC-MOD-24 | `test_rbac_menus_superuser_all_allowed` | 超管用户 | 请求 `GET /api/v1/rbac/menus` | HTTP 200；全部菜单 `allowed=True` |

## 四、关联回归用例

本次改造同时影响 `src/core/permissions.py`、`src/core/deps.py`、`src/modules/auth/service.py`、`src/modules/role/model.py`、`src/modules/user/model.py`、`src/main.py`，执行以下既有测试回归：

| 测试文件 | 覆盖重点 |
|----------|----------|
| `test/test_api_permission_map.py` | 全量路由权限映射（新增 3 条 RBAC 自服务路由已纳入期望表）、受保护路由无 token 401 |
| `test/test_require_permission.py` | `require_permission` 403、超管绕过、多角色并集、权限即时生效 |
| `test/test_auth_me.py` | `/auth/me` 权限码返回（已改为复用 `RbacService`） |
| `test/test_auth_deps.py`、`test/test_auth_login.py`、`test/test_auth_logout.py` | 认证依赖、登录、登出回归 |
| `test/test_rbac_constraints.py`、`test/test_init_sync.py`、`test/test_rbac_management_api.py` | 关联表清理、初始化同步、管理接口回归 |
