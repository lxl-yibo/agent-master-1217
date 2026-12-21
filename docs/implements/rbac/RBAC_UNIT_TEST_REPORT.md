# RBAC 授权功能单元测试报告

> 编写节点：`rbac-test-agent` 节点 2（单元测试报告编写）
> 执行日期：2026-12-21
> 项目根目录：`d:\rongchuang-agent-platform-v4`

## 一、测试范围

覆盖 RBAC 核心模块（`docs/design/plans/RBAC核心模块-plan.md`）与认证模块后端部分（`docs/design/plans/认证模块-plan.md`）共 12 个新增测试文件，涉及：

- 权限目录单一数据源（69 个内置权限点、内置角色、operator 只读集、废弃权限码）
- `BizException` HTTP 状态码扩展（401/403 统一信封，默认业务异常仍 HTTP 200）
- JWT `jti`/`iat`/`exp` 签发、剩余有效期与黑名单 key 工具
- `get_current_user` 鉴权依赖（缺 token / 非法 / 过期 / 黑名单 / 用户不存在 / 禁用用户 / 角色权限预加载）
- 登录成功签发令牌与业务码 10001~10004 回归
- 登出接口黑名单写入、TTL、幂等、旧令牌兼容、未登录/禁用用户拒绝
- `/auth/me` 接口（超管全量权限、多角色并集排序、无角色空权限、无 token 401、`/users/me` 保留）
- `require_permission` 授权依赖（403、超管绕过、多角色并集、权限即时生效、无角色 403）
- 全量接口权限映射与受保护路由无 token 401、公开路由可达
- 内置数据保护、禁止删除自身、删除关联表清理、重复编码拒绝、无效 ID 不产生部分成功
- 初始化权限同步 `sync_permissions_and_roles` 幂等性与自定义数据保留
- 角色/权限/用户管理接口成功路径

## 二、测试环境与隔离说明

| 项目 | 说明 |
|------|------|
| 执行解释器 | `.venv/Scripts/python.exe` |
| Python 版本 | 3.15.3（pytest 输出所示） |
| 测试框架 | pytest 9.0.2，pytest-asyncio 1.3.0（`asyncio_mode=STRICT`） |
| 平台 | win32（Windows 11） |
| 异步用例标记 | 所有异步用例均使用 `@pytest.mark.asyncio` |
| 数据库隔离 | `test/conftest.py` 的 `rbac_env` 夹具基于 pytest `tmp_path` 为每个用例创建独立临时 SQLite 文件（`sqlite+aiosqlite`），启用 `PRAGMA foreign_keys=ON`，执行 `Base.metadata.create_all`；测试结束释放引擎与临时目录，**不连接、不污染 `chenguang.db`** |
| Redis 隔离 | 每个用例创建独立 `fakeredis.aioredis.FakeRedis` 实例，测试结束 `aclose()` |
| 依赖替换 | 通过 `app.dependency_overrides` 替换 `get_db` 与 `get_redis_client`，夹具退出时清空 override |
| HTTP 客户端 | `httpx.AsyncClient` + `ASGITransport`，进程内调用 FastAPI 应用，不占用端口 |
| 公共辅助 | `test/rbac_helpers.py` 提供创建权限/用户、绑定角色、签发令牌、构造 Authorization 头等辅助函数（非测试用例模块） |

## 三、执行命令

```bash
# 12 个新增测试文件（-v）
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

# 全量回归
.venv/Scripts/python.exe -m pytest -q
```

## 四、实际执行结果

### 4.1 新增 12 个测试文件

- 结果：**60 passed，0 failed**
- 耗时：**22.21s**
- 用例数分布：permission_catalog 6、exceptions_http_status 4、jwt_rbac 6、auth_deps 9、auth_login 6、auth_logout 5、auth_me 5、require_permission 6、api_permission_map 3、rbac_constraints 7、init_sync 2、rbac_management_api 1，合计 60。

### 4.2 全量回归（含既有测试）

- 结果：**67 passed，2 failed**（共 69 项）
- 耗时：**53.76s**
- 2 个失败均为既有基线问题，与本次 RBAC 改动无关：
  1. `test/test_file_uploader.py::test_upload` — 需要本地 MinIO 服务（连接重试失败，`MaxRetryError`）。
  2. `test/test_jwt.py::test_my_token` — 用例硬编码的 token 过期时间（exp=1773754926）已过，`verify_jwt` 抛「token已经过期」。
- 新增 60 个 RBAC 相关用例全部通过。

## 五、用例清单

### 5.1 `test/test_permission_catalog.py`（6 项，全部通过）

| 用例名 | 覆盖点 |
|--------|--------|
| `test_catalog_has_69_unique_codes` | 权限目录共 69 项、编码唯一、名称与说明非空 |
| `test_catalog_group_counts_and_order` | 目录分组顺序与关键权限码（agent 9 项、provider 6 项、前端页面级 6 项、knowledge/user/role 动作码） |
| `test_builtin_role_codes` | 内置角色集合为 `{"admin", "operator"}` |
| `test_operator_readonly_permissions_subset_and_count` | operator 只读权限 18 项、为内置子集、含读权限不含写权限 |
| `test_deprecated_codes_disjoint_from_builtin` | 7 个废弃通配权限码集合与内置权限码无交集 |
| `test_get_builtin_permission_codes_returns_fresh_set` | 每次调用返回新集合，外部修改不污染目录 |

### 5.2 `test/test_exceptions_http_status.py`（4 项，全部通过）

| 用例名 | 覆盖点 |
|--------|--------|
| `test_biz_exception_default_http_status` | 默认 `http_status=200`；401/403 常量与消息文案 |
| `test_biz_exception_default_stays_http_200` | 业务异常默认 HTTP 200 与统一信封 `{code,message,data}` |
| `test_biz_exception_http_401_envelope` | `http_status=401` 输出 HTTP 401 与统一信封 |
| `test_biz_exception_http_403_envelope` | `http_status=403` 输出 HTTP 403 与统一信封 |

### 5.3 `test/test_jwt_rbac.py`（6 项，全部通过）

| 用例名 | 覆盖点 |
|--------|--------|
| `test_encode_jwt_includes_jti_iat_exp` | 解码后含 `sub/username/email/jti/iat/exp`，jti 为合法 UUID，exp > iat |
| `test_encode_jwt_generates_unique_jti` | 两次签发 jti 不同 |
| `test_encode_jwt_preserves_caller_jti` | 调用方显式传入 jti 时保留 |
| `test_token_remaining_seconds` | 剩余有效期为 int 且 0 < 剩余 ≤ 1800；过期/缺 exp 返回 0 |
| `test_jti_blacklist_key_format` | 黑名单 key 格式 `auth:blacklist:{jti}` |
| `test_oauth2_scheme_auto_error_disabled` | `oauth2_scheme.auto_error is False` |

### 5.4 `test/test_auth_deps.py`（9 项，全部通过）

| 用例名 | 覆盖点 |
|--------|--------|
| `test_missing_token_returns_401_envelope` | 无 token 访问 `/users/me` 返回 HTTP 401 统一信封 `code=401` |
| `test_auth_me_missing_token_returns_unified_envelope` | 无 token 访问 `/auth/me` 返回统一信封，无 `detail` 字段 |
| `test_invalid_token_returns_401` | 非法令牌返回 401 |
| `test_expired_token_returns_401` | 过期令牌返回 401 |
| `test_blacklisted_jti_returns_401` | jti 命中 Redis 黑名单返回 401 |
| `test_disabled_user_returns_401_message` | 禁用用户返回 401 且消息为「账号已被禁用」 |
| `test_missing_user_returns_401` | 令牌用户不存在返回 401 且消息为「用户不存在」 |
| `test_valid_token_returns_current_user` | 合法令牌返回当前用户信息 |
| `test_get_current_user_loads_roles_and_permissions` | 鉴权查询预加载 `roles → permissions`，无异步懒加载 |

### 5.5 `test/test_auth_login.py`（6 项，全部通过）

| 用例名 | 覆盖点 |
|--------|--------|
| `test_login_success_issues_token_with_claims` | 登录成功返回 `bearer` 令牌，载荷含 `sub/username/email/jti/iat/exp`，两次登录 jti 不同 |
| `test_login_captcha_missing_returns_10001` | 验证码不存在返回 HTTP 200 + `code=10001` |
| `test_login_wrong_captcha_returns_10002` | 验证码错误返回 HTTP 200 + `code=10002` |
| `test_login_user_not_found_returns_10002` | 用户不存在返回 HTTP 200 + `code=10002` |
| `test_login_wrong_password_returns_10003` | 密码错误返回 HTTP 200 + `code=10003` |
| `test_login_disabled_user_returns_10004` | 禁用用户登录返回 HTTP 200 + `code=10004` |

> 说明：认证模块计划中 Task 2 提及的 `test_auth_login_codes.py` 实际合并在本文件的业务码用例中。

### 5.6 `test/test_auth_logout.py`（5 项，全部通过）

| 用例名 | 覆盖点 |
|--------|--------|
| `test_logout_blacklists_jti_and_old_token_fails` | 登出返回 `data=true`；黑名单 key 存在且 TTL ∈ (0,1800]；旧 token 再访问 `/users/me` 返回 401 |
| `test_logout_is_idempotent_and_does_not_extend_ttl` | 重复登出仍返回成功，黑名单 TTL 不被延长/重置 |
| `test_logout_legacy_token_without_jti_succeeds_without_blacklist` | 无 jti 旧令牌登出成功、不写黑名单，仍可访问 `/users/me` |
| `test_logout_requires_login` | 无 token 调登出返回 401 |
| `test_logout_rejects_disabled_user` | 禁用用户调登出返回 401「账号已被禁用」 |

### 5.7 `test/test_auth_me.py`（5 项，全部通过）

| 用例名 | 覆盖点 |
|--------|--------|
| `test_me_superuser_returns_all_db_permissions_including_custom` | 超管 `/auth/me` 返回 `is_superuser=true` 及数据库全部权限码（含自定义权限点），按序返回 |
| `test_me_multi_role_permissions_union_sorted` | 多角色用户权限并集去重排序，roles 结构为 `{id,code,name}` |
| `test_me_user_without_roles_has_empty_permissions` | 无角色用户 `roles=[]`、`permissions=[]` |
| `test_me_no_token_returns_401` | 无 token 访问 `/auth/me` 返回 401 |
| `test_users_me_still_works_for_logged_in_user` | 原 `/users/me` 接口对登录用户保持可用 |

### 5.8 `test/test_require_permission.py`（6 项，全部通过）

| 用例名 | 覆盖点 |
|--------|--------|
| `test_permission_denied_returns_403` | 仅有 `agent:list` 的用户 GET `/agents` 200，POST `/agents/1/start` 返回 HTTP 403 + `code=403` 信封 |
| `test_user_without_roles_gets_403_not_401_or_500` | 无角色用户访问受保护接口返回 403（非 401/500） |
| `test_superuser_bypasses_all_permission_checks` | 超管访问 `/roles/`、`/permissions/` 放行 |
| `test_multi_role_permission_union` | 多角色权限取并集（有权限 200、无权限 403） |
| `test_permission_change_takes_effect_immediately` | 同一 token 下撤销权限后下一次请求立即 403（无跨请求缓存） |
| `test_collect_user_permission_codes_union` | `collect_user_permission_codes` 并集去重结果正确 |

### 5.9 `test/test_api_permission_map.py`（3 项，全部通过）

| 用例名 | 覆盖点 |
|--------|--------|
| `test_route_permission_map_matches_prd` | 实际路由表与 PRD §4.3.3 权限映射完全一致；公开/仅登录路由不声明权限码；所有权限码均在权限目录中 |
| `test_all_protected_routes_return_401_without_token` | 遍历全部受保护路由，无 token 均返回 HTTP 401 且 `code=401` |
| `test_public_routes_accessible_without_token` | `/health`、`/captcha` GET/POST、`/auth/login` 无 token 可访问（非 401） |

### 5.10 `test/test_rbac_constraints.py`（7 项，全部通过）

| 用例名 | 覆盖点 |
|--------|--------|
| `test_delete_builtin_roles_rejected_without_db_changes` | 删除内置 `admin`/`operator` 角色被拒，数据库角色数量无变化 |
| `test_delete_builtin_permission_rejected_custom_deleted_with_links` | 删除内置权限被拒且关联保留；删除自定义权限后 `role_permissions` 关联计数为 0 |
| `test_delete_self_rejected_and_delete_other_cleans_user_roles` | 禁止删除当前登录用户；删除其他用户后 `user_roles` 关联计数为 0 |
| `test_delete_custom_role_cleans_user_roles_and_role_permissions` | 删除自定义角色后 `user_roles` 与 `role_permissions` 关联均清理为 0 |
| `test_duplicate_role_and_permission_code_rejected` | 重复角色/权限编码返回明确「已存在」业务错误 |
| `test_assign_roles_with_invalid_id_no_partial_success` | 分配角色含不存在 ID 返回「不存在」错误，原关联不变（无部分成功） |
| `test_assign_permissions_with_invalid_id_no_partial_success` | 分配权限含不存在 ID 返回「不存在」错误，原关联不变（无部分成功） |

### 5.11 `test/test_init_sync.py`（2 项，全部通过）

| 用例名 | 覆盖点 |
|--------|--------|
| `test_sync_from_old_12_permissions_is_idempotent` | 从旧 12 项权限与内置角色出发，连续同步两次：权限总数 69、废弃通配码清除及关联清理、admin 绑定 69 项、operator 绑定 18 项、自定义角色关联保留、不重复创建角色与 admin 用户、名称/说明以目录为准 upsert |
| `test_sync_preserves_custom_role_and_custom_permission_and_existing_admin` | 自定义权限与自定义角色关联保留；已存在 admin 用户不重复创建、邮箱/密码不被覆盖，且仍绑定 admin 角色 |

### 5.12 `test/test_rbac_management_api.py`（1 项，全部通过）

| 用例名 | 覆盖点 |
|--------|--------|
| `test_role_permission_user_management_success_paths` | 角色创建/更新/分配权限/详情，用户创建/分配角色/查询角色，权限创建/更新/列表的成功路径与刷新后的响应数据 |

## 六、验收项覆盖对照表

### 6.1 RBAC 核心模块验收项

| 编号 | 验收项 | 覆盖用例 | 结论 |
|------|--------|----------|------|
| RBAC-01 | 未登录访问受保护接口 → HTTP 401，`code=401`，统一信封 | `test_auth_deps.py`（缺/非法/过期/黑名单 token）、`test_exceptions_http_status.py`（401 信封）、`test_api_permission_map.py` | 已覆盖，通过 |
| RBAC-02 | 无权限用户访问接口 → HTTP 403，`code=403` | `test_require_permission.py::test_permission_denied_returns_403`、`test_user_without_roles_gets_403_not_401_or_500`、`test_exceptions_http_status.py::test_biz_exception_http_403_envelope` | 已覆盖，通过 |
| RBAC-03 | 超管访问任意接口放行；`/auth/me` 权限码 69 项 | `test_require_permission.py::test_superuser_bypasses_all_permission_checks`、`test_auth_me.py::test_me_superuser_returns_all_db_permissions_including_custom` | 已覆盖，通过（注：`/auth/me` 超管断言为等于数据库全量权限码（含自定义项），隔离环境中非固定 69 项；69 项目录与 admin 绑定 69 项由 `test_permission_catalog.py`、`test_init_sync.py` 单独验证） |
| RBAC-04 | 多角色权限并集去重 | `test_require_permission.py::test_multi_role_permission_union`、`test_collect_user_permission_codes_union`、`test_auth_me.py::test_me_multi_role_permissions_union_sorted` | 已覆盖，通过 |
| RBAC-05 | 权限变更即时生效 | `test_require_permission.py::test_permission_change_takes_effect_immediately` | 已覆盖，通过 |
| RBAC-06 | 禁用用户下一次请求 401 | `test_auth_deps.py::test_disabled_user_returns_401_message`、`test_auth_logout.py::test_logout_rejects_disabled_user`、`test_auth_login.py::test_login_disabled_user_returns_10004` | 已覆盖，通过 |
| RBAC-07 | 全部受保护接口无 token 均 401 | `test_api_permission_map.py::test_all_protected_routes_return_401_without_token`、`test_route_permission_map_matches_prd` | 已覆盖，通过 |
| RBAC-08 | 权限目录同步幂等、69 项、旧通配权限清理 | `test_init_sync.py`（2 项）、`test_permission_catalog.py`（6 项） | 已覆盖，通过 |
| RBAC-09 | 内置数据保护与关联清理 | `test_rbac_constraints.py`（7 项） | 已覆盖，通过 |
| RBAC-10 | 回归测试 `pytest` 全部通过 | 全量 `pytest -q`：67 passed, 2 failed | **未完全达成**：2 个失败为既有基线问题（MinIO 不可用、旧硬编码 token 过期），与本次 RBAC 改动无关；新增 60 项全部通过 |

### 6.2 认证模块验收项

| 编号 | 验收项 | 覆盖用例 | 结论 |
|------|--------|----------|------|
| AUTH-01 | 登录成功返回 token，载荷含 `jti/sub/username/email/iat/exp` | `test_auth_login.py::test_login_success_issues_token_with_claims`、`test_jwt_rbac.py` | 已覆盖，通过 |
| AUTH-02 | `/health`、`/captcha`、`/auth/login` 无 token 可访问 | `test_api_permission_map.py::test_public_routes_accessible_without_token` | 已覆盖，通过 |
| AUTH-03 | `/auth/me`、`/auth/logout`、`/users/me` 登录即可访问 | `test_auth_me.py`（含 `/users/me` 保留）、`test_auth_logout.py` | 已覆盖，通过 |
| AUTH-04 | 登出旧 token 其他接口 401；黑名单 key 存在且带 TTL；重复登出成功且不延长 TTL | `test_auth_logout.py::test_logout_blacklists_jti_and_old_token_fails`、`test_logout_is_idempotent_and_does_not_extend_ttl`、`test_logout_legacy_token_without_jti_succeeds_without_blacklist` | 已覆盖，通过 |
| AUTH-05 | 登录业务码 10001~10004 保持，HTTP 200 | `test_auth_login.py`（4 个业务码用例） | 已覆盖，通过 |
| AUTH-06 | 禁用用户下一次请求 401；登录返回 10004 | `test_auth_deps.py::test_disabled_user_returns_401_message`、`test_auth_login.py::test_login_disabled_user_returns_10004` | 已覆盖，通过 |
| AUTH-07 | `/auth/me` 返回用户+角色+权限码；超管返回全部权限码 | `test_auth_me.py`（5 项） | 已覆盖，通过 |

## 七、未覆盖项与已知基线失败说明

### 7.1 已知基线失败（与本任务无关）

| 失败用例 | 原因 | 与 RBAC 改动关系 |
|----------|------|------------------|
| `test/test_file_uploader.py::test_upload` | 依赖本地 MinIO 服务，当前环境未启动导致连接重试失败（`urllib3.exceptions.MaxRetryError`） | 无关，既有基线 |
| `test/test_jwt.py::test_my_token` | 用例内硬编码 token 的 `exp`（1773754926）已过期，`verify_jwt` 抛「token已经过期」 | 无关，既有基线 |

### 7.2 未覆盖/范围外说明

- 认证模块 Task 5 的前端联调（`app/src/services/api/auth.ts` 等）属于前端范围，项目暂未配置前端测试运行器，按计划以 lint/build 与手工验证为准，不在本后端单元测试报告范围内。
- 权限同步用例均在隔离临时数据库中执行，未对真实 `chenguang.db` 执行迁移或同步操作。
- 登出黑名单 TTL 校验基于 fakeredis；真实 Redis 行为以 fakeredis 接口一致性保证，未做独立集成测试。
- 计划 Task 2 提及的 `test/test_auth_login_codes.py` 未单独建文件，相关业务码回归用例已合并至 `test/test_auth_login.py`。
- 未新增对 `test/test_password.py`、`test/test_sample.py`、`test/test_async_sample.py` 的修改；它们在本次全量回归中均通过（包含在 67 passed 内）。

## 八、统计汇总

| 指标 | 数值 |
|------|------|
| 新增测试文件 | 12 个（另含 `test/conftest.py`、`test/rbac_helpers.py` 支撑文件） |
| 新增用例总数 | 60 |
| 新增用例通过 | 60 |
| 新增用例失败 | 0 |
| 新增用例执行耗时 | 22.21s |
| 全量回归用例总数 | 69 |
| 全量回归通过 | 67 |
| 全量回归失败 | 2（既有基线，与 RBAC 无关） |
| 全量回归耗时 | 53.76s |
