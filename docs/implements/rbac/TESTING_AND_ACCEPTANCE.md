# 测试与验收说明

> 对应测试目录：`test/`
> 详细执行报告见 [RBAC 授权功能单元测试报告](./RBAC_UNIT_TEST_REPORT.md)（由 `rbac-test-agent` 产出，本文件仅做导航与摘要，不覆盖该报告）。
> RBAC 独立子包（`src/modules/rbac/`）的测试用例与测试报告另见 `docs/test/backend/RBAC模块-单元测试用例.md`、`docs/test/backend/RBAC模块-单元测试报告.md`。
> 编写日期：2026-12-21（2026-12-22 补充 RBAC 子包测试说明）

## 一、测试环境与隔离

| 项目 | 说明 |
|------|------|
| 测试框架 | pytest + pytest-asyncio；异步用例均使用 `@pytest.mark.asyncio` |
| 执行解释器 | 项目虚拟环境 `.venv/Scripts/python.exe`（Windows Git Bash 下使用该路径；系统全局 Python 未安装 pytest） |
| 数据库隔离 | `test/conftest.py:rbac_env` 夹具基于 pytest `tmp_path` 为每个用例创建独立临时 SQLite 文件（`sqlite+aiosqlite`），在连接事件中执行 `PRAGMA foreign_keys=ON`，执行 `Base.metadata.create_all`，测试结束释放引擎；不连接、不污染本地 `chenguang.db` |
| Redis 隔离 | 每个用例创建独立 `fakeredis.aioredis.FakeRedis(decode_responses=True)` 实例，测试结束 `aclose()` |
| 依赖替换 | 通过 `app.dependency_overrides` 替换 `get_db` 与 `get_redis_client`，夹具退出后 `clear()` |
| HTTP 客户端 | `httpx.AsyncClient` + `httpx.ASGITransport(app=app)`，进程内调用 FastAPI 应用，不占用端口 |
| 公共辅助 | `test/rbac_helpers.py`（非测试用例模块）：`create_permissions`、`create_user`、`bind_role`、`make_token`、`auth_headers` |

## 二、运行命令

在项目根目录执行：

```bash
# 仅运行 12 个新增 RBAC / 认证测试文件
.venv/Scripts/python.exe -m pytest \
  test/test_permission_catalog.py \
  test/test_exceptions_http_status.py \
  test/test_jwt_rbac.py \
  test/test_auth_deps.py \
  test/test_auth_login.py \
  test/test_auth_logout.py \
  test/test_auth_me.py \
  test/test_require_permission.py \
  test/test_api_permission_map.py \
  test/test_rbac_constraints.py \
  test/test_init_sync.py \
  test/test_rbac_management_api.py -v

# RBAC 子包新增测试（2026-12-22）
.venv/Scripts/python.exe -m pytest \
  test/test_rbac_service.py \
  test/test_rbac_repository.py \
  test/test_rbac_api.py -v

# 全量回归
.venv/Scripts/python.exe -m pytest -q

# 运行单个测试
.venv/Scripts/python.exe -m pytest test/test_require_permission.py::test_permission_denied_returns_403 -v
```

## 三、测试文件清单

### 3.1 新增测试文件（12 个，共 60 项用例）

| 文件 | 用例数 | 覆盖范围 |
|------|--------|----------|
| `test/test_permission_catalog.py` | 6 | 权限目录 70 项唯一、分组顺序、内置角色集合、operator 18 项只读集、7 个废弃码与内置码无交集、`get_builtin_permission_codes()` 返回新集合 |
| `test/test_exceptions_http_status.py` | 4 | `BizException` 默认 HTTP 200、401/403 常量与消息、HTTP 401/403 统一信封 |
| `test/test_jwt_rbac.py` | 6 | `encode_jwt` 写入 `jti/iat/exp` 且 jti 唯一、保留调用方 jti、`get_token_remaining_seconds`、`jti_blacklist_key` 格式、`oauth2_scheme.auto_error is False` |
| `test/test_auth_deps.py` | 9 | 缺 token、非法 token、过期 token、黑名单 jti、用户不存在、禁用用户、合法 token、`/auth/me` 缺 token 统一信封、`roles → permissions` 预加载 |
| `test/test_auth_login.py` | 6 | 登录成功载荷含 `sub/username/email/jti/iat/exp` 与两次登录 jti 不同；业务码 10001/10002（验证码）/10002（用户不存在）/10003/10004 均 HTTP 200 |
| `test/test_auth_logout.py` | 5 | 登出写黑名单且 TTL ∈ (0, 1800]、旧 token 失效、重复登出幂等且不延长 TTL、无 jti 旧令牌登出不写黑名单、未登录 401、禁用用户 401 |
| `test/test_auth_me.py` | 5 | 超管返回数据库全部权限码（含自定义）、多角色并集排序与 roles 结构、无角色空权限、无 token 401、`/users/me` 保留可用 |
| `test/test_require_permission.py` | 6 | 有/无权限 200/403、无角色 403、超管绕过、多角色并集、撤销权限后同一 token 下一次请求立即 403、`collect_user_permission_codes` 并集去重 |
| `test/test_api_permission_map.py` | 3 | 全量路由权限映射与期望表完全一致且权限码均在目录内、全部 72 条受保护路由无 token 均 401、公开路由无 token 可达 |
| `test/test_rbac_constraints.py` | 7 | 删除 admin/operator 角色被拒、删除内置权限被拒且自定义权限删除后清理关联、禁删自身且删除他人清理 `user_roles`、删除自定义角色清理两张关联表、重复 code 拒绝、分配角色/权限无效 ID 无部分成功 |
| `test/test_init_sync.py` | 2 | 从旧 12 项权限同步两次幂等、废弃码清理、admin 70/operator 18、自定义角色保留、不重复创建 admin 用户、名称/描述 upsert；自定义权限/角色/已有 admin 保留 |
| `test/test_rbac_management_api.py` | 1 | 角色创建/更新/分配权限/详情，用户创建/分配角色/查询角色，权限创建/更新/列表成功路径 |

### 3.2 支撑文件与既有测试

| 文件 | 说明 |
|------|------|
| `test/conftest.py` | `rbac_env` 隔离夹具 |
| `test/rbac_helpers.py` | 测试辅助函数 |
| `test/test_jwt.py`、`test/test_password.py`、`test/test_sample.py`、`test/test_async_sample.py` | 既有测试，不在本次 RBAC 改动范围内 |
| `test/test_file_uploader.py` | 既有测试，依赖本地 MinIO 服务 |
| `test_api.http`（仓库根目录） | 手工接口调试文件，非 pytest 用例 |

### 3.3 RBAC 子包新增测试（2026-12-22，3 个文件，共 24 项用例）

| 文件 | 用例数 | 覆盖范围 |
|------|--------|----------|
| `test/test_rbac_service.py` | 10 | 菜单目录唯一性与权限码合法性、权限并集去重、超管绕过、精确匹配、全部/任一模式批量校验、菜单访问判定、超管全量权限码、授权画像 |
| `test/test_rbac_repository.py` | 4 | 用户权限预加载、用户权限码去重排序、全量权限码排序、用户角色码查询 |
| `test/test_rbac_api.py` | 10 | `/api/v1/rbac/me`、`/rbac/check`、`/rbac/menus` 的认证 401、普通用户/无角色/超管响应、批量校验、即时生效、参数校验 |

> 详细用例与报告见 `docs/test/backend/RBAC模块-单元测试用例.md` 与 `docs/test/backend/RBAC模块-单元测试报告.md`。

## 四、结果概览

本节数据来自实际执行输出：2026-12-21 的 12 个 RBAC/认证测试文件结果见 [RBAC 授权功能单元测试报告](./RBAC_UNIT_TEST_REPORT.md)，2026-12-22 补充的 RBAC 子包测试结果见 `docs/test/backend/RBAC模块-单元测试报告.md`。

| 范围 | 结果 | 说明 |
|------|------|------|
| 新增 12 个 RBAC / 认证测试文件 | **60 passed，0 failed** | 权限目录 6、异常 4、JWT 6、auth_deps 9、auth_login 6、auth_logout 5、auth_me 5、require_permission 6、api_permission_map 3、rbac_constraints 7、init_sync 2、rbac_management_api 1 |
| RBAC 子包新增测试（3 个文件，2026-12-22） | **24 passed，0 failed** | `test_rbac_service.py` 10、`test_rbac_repository.py` 4、`test_rbac_api.py` 10 |
| 全量回归 `pytest -q`（2026-12-22） | **92 passed，1 skipped**（共 93 项） | 24 项 RBAC 子包新增用例全部通过；MinIO 集成用例在本地未启动 MinIO 时自动跳过，其余全部通过 |

基线用例修复说明（2026-12-22）：

| 用例 | 原问题 | 处理方式 |
|------|--------|----------|
| `test/test_file_uploader.py::test_upload` | 依赖本地 MinIO 服务与开发机固定文件路径，服务未启动即失败 | 改为探测 9000 端口，未启动时 `skip`；可用时以内存字节流上传，去除本机路径依赖 |
| `test/test_jwt.py::test_my_token` | 硬编码 token 的 `exp=1773754926` 已过期，用例随时间必然失败 | 改为用 `encode_jwt` 动态签发令牌后校验，保持原断言语义 |

> 详细用例清单、耗时与逐项断言见 `docs/implements/rbac/RBAC_UNIT_TEST_REPORT.md`。

## 五、验收项覆盖

### 5.1 RBAC 核心模块验收（`docs/design/plans/RBAC核心模块-plan.md`）

| 编号 | 验收项 | 覆盖用例 | 结论 |
|------|--------|----------|------|
| RBAC-01 | 未登录访问受保护接口 → HTTP 401，`code=401`，统一信封 | `test_auth_deps.py`、`test_exceptions_http_status.py`、`test_api_permission_map.py` | 通过 |
| RBAC-02 | 无权限用户访问接口 → HTTP 403，`code=403` | `test_require_permission.py::test_permission_denied_returns_403`、`test_user_without_roles_gets_403_not_401_or_500`、`test_exceptions_http_status.py::test_biz_exception_http_403_envelope` | 通过 |
| RBAC-03 | 超管访问任意接口放行；`/auth/me` 权限码 70 项 | `test_require_permission.py::test_superuser_bypasses_all_permission_checks`、`test_auth_me.py::test_me_superuser_returns_all_db_permissions_including_custom` | 通过（注：`/auth/me` 超管断言为等于数据库全量权限码（含自定义项），隔离环境中非固定 70 项；70 项目录与 admin 绑定 70 项由 `test_permission_catalog.py`、`test_init_sync.py` 单独验证） |
| RBAC-04 | 多角色权限并集去重 | `test_require_permission.py::test_multi_role_permission_union`、`test_collect_user_permission_codes_union`、`test_auth_me.py::test_me_multi_role_permissions_union_sorted` | 通过 |
| RBAC-05 | 权限变更即时生效 | `test_require_permission.py::test_permission_change_takes_effect_immediately` | 通过 |
| RBAC-06 | 禁用用户下一次请求 401 | `test_auth_deps.py::test_disabled_user_returns_401_message`、`test_auth_logout.py::test_logout_rejects_disabled_user`、`test_auth_login.py::test_login_disabled_user_returns_10004` | 通过 |
| RBAC-07 | 全部受保护接口无 token 均 401 | `test_api_permission_map.py::test_route_permission_map_matches_prd`、`test_all_protected_routes_return_401_without_token` | 通过 |
| RBAC-08 | 权限目录同步幂等、70 项、旧通配权限清理 | `test_init_sync.py`（2 项）、`test_permission_catalog.py`（6 项） | 通过 |
| RBAC-09 | 内置数据保护与关联清理 | `test_rbac_constraints.py`（7 项） | 通过 |
| RBAC-10 | 回归测试 `pytest` 全部通过 | 全量 `pytest -q`：92 passed，1 skipped（共 93 项） | 通过：新增 84 项全部通过；MinIO 集成用例在服务未启动时按设计跳过 |

### 5.2 认证模块验收（`docs/design/plans/认证模块-plan.md`）

| 编号 | 验收项 | 覆盖用例 | 结论 |
|------|--------|----------|------|
| AUTH-01 | 登录成功返回 token，载荷含 `jti/sub/username/email/iat/exp` | `test_auth_login.py::test_login_success_issues_token_with_claims`、`test_jwt_rbac.py` | 通过 |
| AUTH-02 | `/health`、`/captcha`、`/auth/login` 无 token 可访问 | `test_api_permission_map.py::test_public_routes_accessible_without_token` | 通过 |
| AUTH-03 | `/auth/me`、`/auth/logout`、`/users/me` 登录即可访问 | `test_auth_me.py`（含 `/users/me` 保留）、`test_auth_logout.py` | 通过 |
| AUTH-04 | 登出旧 token 其他接口 401；黑名单 key 存在且带 TTL；重复登出成功且不延长 TTL | `test_auth_logout.py::test_logout_blacklists_jti_and_old_token_fails`、`test_logout_is_idempotent_and_does_not_extend_ttl`、`test_logout_legacy_token_without_jti_succeeds_without_blacklist` | 通过 |
| AUTH-05 | 登录业务码 10001~10004 保持，HTTP 200 | `test_auth_login.py`（4 个业务码用例） | 通过 |
| AUTH-06 | 禁用用户下一次请求 401；登录返回 10004 | `test_auth_deps.py::test_disabled_user_returns_401_message`、`test_auth_login.py::test_login_disabled_user_returns_10004` | 通过 |
| AUTH-07 | `/auth/me` 返回用户+角色+权限码；超管返回全部权限码 | `test_auth_me.py`（5 项） | 通过 |

### 5.3 PRD 后端验收项对应（`docs/prd/PROJECT_SPEC_V2.md` §7.1）

| 编号 | 验收项 | 覆盖测试文件 | 状态 |
|------|--------|--------------|------|
| B-01 | 登录成功签发含全部标准声明的 token | `test_auth_login.py`、`test_jwt_rbac.py` | 通过 |
| B-02 | 未登录访问受保护接口 401 | `test_auth_deps.py`、`test_api_permission_map.py` | 通过 |
| B-03 | 无效/过期 token 访问 401 | `test_auth_deps.py` | 通过 |
| B-04 | 登出后旧 token 401；黑名单带 TTL | `test_auth_logout.py` | 通过 |
| B-05 | 无权限用户访问 403 | `test_require_permission.py` | 通过 |
| B-06 | 有权限用户正常返回业务数据 | `test_require_permission.py::test_permission_denied_returns_403`（GET `/agents` 200）、`test_rbac_management_api.py` | 通过 |
| B-07 | 超管放行；`/auth/me` 返回全部权限码与 `is_superuser=true` | `test_require_permission.py`、`test_auth_me.py` | 通过 |
| B-08 | 多角色 `/auth/me` 权限并集去重 | `test_auth_me.py`、`test_require_permission.py` | 通过 |
| B-09 | 权限变更即时生效 | `test_require_permission.py::test_permission_change_takes_effect_immediately` | 通过 |
| B-10 | 禁用用户下一次请求 401；登录返回 10004 | `test_auth_deps.py`、`test_auth_login.py` | 通过 |
| B-11 | 公开接口无 token 可访问 | `test_api_permission_map.py::test_public_routes_accessible_without_token` | 通过 |
| B-12 | 自服务接口登录即可访问 | `test_auth_me.py`、`test_auth_logout.py`、`test_auth_deps.py::test_valid_token_returns_current_user` | 通过 |
| B-13 | 权限目录同步幂等、70 项、废弃通配清理、admin 全量 | `test_init_sync.py`、`test_permission_catalog.py` | 通过 |
| B-14 | 内置角色/权限与自身删除保护 | `test_rbac_constraints.py` | 通过 |
| B-15 | 非公开/非自服务接口无 token 均 401 | `test_api_permission_map.py::test_all_protected_routes_return_401_without_token` | 通过 |
| B-16 | 既有测试回归 `pytest` 全部通过 | 全量回归 92 passed，1 skipped（共 93 项） | 通过（MinIO 集成用例未启动服务时按设计跳过） |
| B-17 | 删除后关联表无残留孤立记录 | `test_rbac_constraints.py` | 通过 |
| B-18 | 既有登录业务码 10001~10004 保持 HTTP 200 | `test_auth_login.py` | 通过 |

## 六、未覆盖项与范围说明

- **前端联调**：认证模块计划 Task 5 涉及 `app/src/services/api/auth.ts` 等前端代码，前端暂未配置测试运行器，不在后端 pytest 覆盖范围内，按前端 plan 以 lint/build 与手工验证为准。
- **真实外部服务**：黑名单与验证码测试基于 fakeredis；真实 Redis 行为依赖其接口一致性保证。`test_file_uploader.py` 依赖 MinIO，当前环境未启动导致既有失败。
- **数据库差异**：自动化测试使用临时 SQLite（开启外键）；MySQL 8.4 通过 `DATABASE_DESIGN_REPORT.md` 与 SQL 脚本约定，不在本套单元测试中直接验证。
- **框架默认响应**：请求体校验失败（FastAPI 422）与未匹配路由（FastAPI 404）沿框架默认格式，测试未覆盖，也不属于 `BizException` 信封范围。
- **性能与并发**：未包含压测或并发写冲突测试；权限即时生效通过「同一 token 撤销权限后下一次请求 403」验证。
- **基线用例状态**：`test_file_uploader.py::test_upload` 在本地 MinIO 未启动时自动跳过（不再失败）；`test_jwt.py::test_my_token` 改为动态签发令牌，当前全量回归为 92 passed、1 skipped。

## 七、新增测试编写约定

新增 RBAC 相关测试时：

1. 异步用例函数使用 `async def` 并添加 `@pytest.mark.asyncio`；
2. 需要完整 HTTP + 数据库 + Redis 环境时使用 `rbac_env` 夹具：
   ```python
   async def test_example(rbac_env):
       async with rbac_env.session_factory() as session:
           user = await create_user(session, "alice")
       resp = await rbac_env.client.get("/api/v1/agents", headers=auth_headers(user))
       assert resp.status_code == 403
   ```
3. 构造带权限的用户：`bind_role(session, user, role_code, ["agent:list"])`；
4. 构造管理员令牌：`create_user(session, "root", is_superuser=True)` 后使用 `auth_headers`；
5. 若改动路由权限声明，同步更新 `test/test_api_permission_map.py:EXPECTED_PERMISSION_MAP`；
6. 若改动权限目录数量或分组，同步更新 `test/test_permission_catalog.py` 与 `test/test_init_sync.py` 中的断言。
