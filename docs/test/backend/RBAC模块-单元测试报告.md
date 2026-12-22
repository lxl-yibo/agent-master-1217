# RBAC 模块后端单元测试报告

> 测试对象：`src/modules/rbac/`（RBAC 授权子包）及关联改造
> 执行日期：2026-12-22
> 项目根目录：`d:\rongchuang-agent-platform-v4`
> 测试用例文档：[RBAC模块-单元测试用例.md](./RBAC模块-单元测试用例.md)

## 一、测试结论

| 测试范围 | 结果 | 说明 |
|----------|------|------|
| RBAC 子包新增测试（3 个文件，24 项用例） | **24 passed，0 failed** | 耗时 19.59s，全部通过 |
| RBAC / 认证相关回归（6 个文件，38 项用例） | **38 passed，0 failed** | 耗时 14.51s，全部通过 |
| 全量后端测试 `pytest -q` | **91 passed，2 failed**（共 93 项） | 耗时 60.33s；2 个失败为与本模块无关的既有基线问题（见 §4.3） |

结论：RBAC 子包的模型、仓储、服务、API 四层以及授权依赖回归均验证通过。

## 二、测试环境

| 项目 | 说明 |
|------|------|
| 操作系统 | Windows 11（win32） |
| Python | 3.15.3 |
| 执行解释器 | `.venv/Scripts/python.exe` |
| 测试框架 | pytest 9.0.2、pytest-asyncio 1.3.0（mode=STRICT） |
| 数据库隔离 | `test/conftest.py:rbac_env`：每个用例独立临时 SQLite（`sqlite+aiosqlite`），开启 `PRAGMA foreign_keys=ON`，执行结束后销毁，不访问 `chenguang.db` |
| 缓存隔离 | 每个用例独立 `fakeredis.aioredis.FakeRedis` 实例 |
| HTTP 调用 | `httpx.AsyncClient` + `ASGITransport(app=app)` 进程内调用 |

## 三、执行命令

```bash
# RBAC 子包新增测试
.venv/Scripts/python.exe -m pytest \
  test/test_rbac_service.py \
  test/test_rbac_repository.py \
  test/test_rbac_api.py -v

# RBAC / 认证相关回归
.venv/Scripts/python.exe -m pytest \
  test/test_rbac_api.py \
  test/test_rbac_service.py \
  test/test_rbac_repository.py \
  test/test_api_permission_map.py \
  test/test_require_permission.py \
  test/test_auth_me.py -q

# 全量回归
.venv/Scripts/python.exe -m pytest -q
```

## 四、执行结果

### 4.1 RBAC 子包新增用例（24/24 通过）

| 编号 | 测试文件 | 用例名 | 结果 |
|------|----------|--------|------|
| RBAC-MOD-01 | `test/test_rbac_service.py` | `test_menu_catalog_has_unique_keys_paths_and_known_permissions` | PASSED |
| RBAC-MOD-02 | `test/test_rbac_service.py` | `test_collect_user_permission_codes_unions_roles_and_deduplicates` | PASSED |
| RBAC-MOD-03 | `test/test_rbac_service.py` | `test_has_permission_superuser_bypasses_and_exact_match_only` | PASSED |
| RBAC-MOD-04 | `test/test_rbac_service.py` | `test_check_permissions_supports_all_and_any_modes` | PASSED |
| RBAC-MOD-05 | `test/test_rbac_service.py` | `test_check_permissions_superuser_allows_unknown_code` | PASSED |
| RBAC-MOD-06 | `test/test_rbac_service.py` | `test_get_menu_accesses_filters_by_user_permissions` | PASSED |
| RBAC-MOD-07 | `test/test_rbac_service.py` | `test_get_menu_accesses_superuser_all_allowed` | PASSED |
| RBAC-MOD-08 | `test/test_rbac_service.py` | `test_get_permission_codes_superuser_returns_all_db_permissions` | PASSED |
| RBAC-MOD-09 | `test/test_rbac_service.py` | `test_get_permission_codes_regular_user_union_sorted` | PASSED |
| RBAC-MOD-10 | `test/test_rbac_service.py` | `test_get_profile_contains_roles_permissions_and_menus` | PASSED |
| RBAC-MOD-11 | `test/test_rbac_repository.py` | `test_get_user_with_access_preloads_roles_and_permissions` | PASSED |
| RBAC-MOD-12 | `test/test_rbac_repository.py` | `test_get_permission_codes_for_user_distinct_and_sorted` | PASSED |
| RBAC-MOD-13 | `test/test_rbac_repository.py` | `test_get_all_permission_codes_sorted_and_distinct` | PASSED |
| RBAC-MOD-14 | `test/test_rbac_repository.py` | `test_get_role_codes_for_user_sorted` | PASSED |
| RBAC-MOD-15 | `test/test_rbac_api.py` | `test_rbac_endpoints_reject_anonymous_requests` | PASSED |
| RBAC-MOD-16 | `test/test_rbac_api.py` | `test_get_rbac_me_returns_regular_user_profile` | PASSED |
| RBAC-MOD-17 | `test/test_rbac_api.py` | `test_get_rbac_me_for_user_without_roles` | PASSED |
| RBAC-MOD-18 | `test/test_rbac_api.py` | `test_get_rbac_me_superuser_returns_all_permissions` | PASSED |
| RBAC-MOD-19 | `test/test_rbac_api.py` | `test_rbac_check_supports_single_and_batch_modes` | PASSED |
| RBAC-MOD-20 | `test/test_rbac_api.py` | `test_rbac_check_superuser_allows_any_code` | PASSED |
| RBAC-MOD-21 | `test/test_rbac_api.py` | `test_rbac_check_reflects_permission_change_immediately` | PASSED |
| RBAC-MOD-22 | `test/test_rbac_api.py` | `test_rbac_check_rejects_empty_or_blank_codes` | PASSED |
| RBAC-MOD-23 | `test/test_rbac_api.py` | `test_get_rbac_menus_returns_all_menu_accesses` | PASSED |
| RBAC-MOD-24 | `test/test_rbac_api.py` | `test_rbac_menus_superuser_all_allowed` | PASSED |

### 4.2 RBAC / 认证相关回归（38/38 通过）

| 测试文件 | 用例数 | 结果 |
|----------|--------|------|
| `test/test_rbac_service.py` | 10 | 全部通过 |
| `test/test_rbac_repository.py` | 4 | 全部通过 |
| `test/test_rbac_api.py` | 10 | 全部通过 |
| `test/test_api_permission_map.py` | 3 | 全部通过（期望映射已纳入 3 条 `/api/v1/rbac/**` 自服务路由） |
| `test/test_require_permission.py` | 6 | 全部通过 |
| `test/test_auth_me.py` | 5 | 全部通过 |

### 4.3 全量回归（91 passed，2 failed）

- 执行命令：`.venv/Scripts/python.exe -m pytest -q`
- 结果：`2 failed, 91 passed in 60.33s`
- 新增 24 项 RBAC 子包用例全部通过；相较改造前基线（67 passed，2 failed）新增 24 项通过、无新增失败。
- 2 个既有基线失败（与本次改动无关）：

| 失败用例 | 原因 |
|----------|------|
| `test/test_file_uploader.py::test_upload` | 依赖本地 MinIO 服务，当前环境未启动，重试连接失败（`urllib3.exceptions.MaxRetryError`） |
| `test/test_jwt.py::test_my_token` | 用例硬编码 token 的 `exp=1773754926` 已过期，`verify_jwt` 抛出「token已经过期」 |

## 五、需求覆盖映射

| 需求点 | 覆盖用例 | 结论 |
|--------|----------|------|
| 登录用户操作权限判断（单权限码） | RBAC-MOD-03、04、19 | 覆盖 |
| 多权限码全部满足 / 任一满足 | RBAC-MOD-04、19 | 覆盖 |
| 超级管理员绕过全部校验 | RBAC-MOD-03、05、07、18、20、24 | 覆盖 |
| 多角色权限并集去重与排序 | RBAC-MOD-02、09、12、16 | 覆盖 |
| 菜单访问权限判断（含无权限菜单） | RBAC-MOD-01、06、07、10、16、17、23、24 | 覆盖 |
| 权限变更即时生效（不使用跨请求缓存） | RBAC-MOD-21 | 覆盖 |
| 未登录访问返回 401 统一信封 | RBAC-MOD-15 | 覆盖 |
| 请求参数边界校验（空/空白权限码） | RBAC-MOD-22 | 覆盖 |
| 仓储层查询去重排序与空结果 | RBAC-MOD-11~14 | 覆盖 |
| 路由权限映射与既有接口回归 | 回归 38 项、全量 91 项通过 | 覆盖 |

## 六、遗留与说明

1. `test_file_uploader.py` 与 `test_jwt.py` 的 2 个失败在本次改造前即存在，不属于 RBAC 子包范围，未在本任务中修改。
2. 测试报告中的失败数据均为实际执行输出，未做修饰或跳过。
3. 前端尚未接入 `/api/v1/rbac/**` 接口，本任务仅覆盖后端模块。
