# PROJECT_SPEC_V2 审查记录

| 项目 | 内容 |
|------|------|
| 审查对象 | `docs/prd/PROJECT_SPEC_V2.md` |
| 审查日期 | 2026-12-17 |
| 第 1 轮（作者自审） | 已完成，结论：通过（已修正发现项） |
| 第 1 轮（独立 builder 视角审查） | 已完成，结论：通过（8 项发现全部核实并处理） |
| 第 2 轮（用户审查） | 已完成，结论：通过（用户确认无需修改） |

---

## 一、作者自审

### 1.1 与现有代码的一致性核对

| 核对项 | 方法 | 结果 |
|--------|------|------|
| 权限目录数量与唯一性 | 提取 4.3.2 中权限码并去重统计 | 69 个，全部唯一 |
| 权限映射引用有效性 | 提取 4.3.3 映射表中权限码与权限目录比对 | 映射引用的权限码全部存在于目录；仅 6 个页面级权限未绑定接口（已在文档中说明为后端待实现模块） |
| 现有接口覆盖 | 扫描 `src/modules/*/api.py` 全部路由（共 76 条，另加 `/health`） | 除公开接口（登录、验证码、健康检查）与仅需登录接口（`/users/me` + 新增 `/auth/logout`、`/auth/me`）外，所有现有业务路由均在映射表中列出对应权限码 |
| 认证现状核对 | 阅读 `src/modules/auth/service.py`、`src/core/deps.py`、`src/utils/jwt_utils.py` | 与文档现状描述一致：已有验证码+密码+JWT 登录，无 `jti`/登出/黑名单，`get_current_user` 仅两处使用 |
| 前端现状核对 | 阅读 `app/src/App.tsx`、`DashboardLayout.tsx`、`AuthGuard.tsx`、`services/api/client.ts`、`services/api/auth.ts` | 与文档现状描述一致：菜单写死、仅判断本地 token、客户端未处理 403/统一 401 响应体 |
| 种子数据核对 | 阅读 `init_data.py` `seed_auth` 与 `ROLE_DEFS/PERM_DEFS` | 现有 12 个粗粒度权限、admin/operator 角色与 `admin/123456` 超管账号；文档中废弃清单与替换目标准确 |

### 1.2 自审发现及修正

| 编号 | 发现 | 修正 |
|------|------|------|
| SR-01 | 前端部分页面进入时会跨模块调用接口，仅列页面主权限会导致角色配置后页面局部 403（如模型创建页需先拉取供应商列表 `provider:list`；模型编辑页还需 `model:read`；Agent/Prompt 编辑页需回填详情 `agent:read`/`prompt:read`；知识库测试页需 `knowledge:read` + `knowledge:retrieval_test`；工具详情测试需 `tool:test`） | 在 4.3.3 增补「前端联动权限依赖说明」，并在 4.5.3 路由权限表中改为多权限 `+`（同时具备）写法；4.5.1 增加 `hasAllPermissions` 方法 |
| SR-02 | 仅说 401 响应体为统一信封，但现有 `OAuth2PasswordBearer` 缺少 token 时默认抛出 FastAPI 原生 401（`{"detail": ...}`），前后端契约会不一致 | 在 4.2.2 与 8.1 明确需 `auto_error=False` 或统一转换，确保缺 Authorization 头也返回 `{code, message, data}` |
| SR-03 | 路由映射表中一处路由写法笔误，且多权限含义未明确（AND/OR） | 修正为 `/agents/create` 并明确 `+` 表示需同时具备 |
| SR-04 | FastAPI 自带 `/docs`、`/openapi.json` 是否纳入鉴权未说明，验收时易产生歧义 | 在 4.2.5 增加说明：保持框架默认行为，不在本次业务接口鉴权范围 |
| SR-05 | 页面级权限（6 个）未绑定接口，可能被误解为自动生效 | 在 4.3.2 说明仅用于菜单/路由控制，自定义权限码不自动保护接口 |

### 1.3 自审结论

- 文档范围、决策记录、权限目录、接口映射、前端控制、验收标准之间未发现遗留矛盾。
- 已修正 5 项问题（SR-01 ~ SR-05）。
- 可进入独立审查与用户审查。

---

## 二、独立 builder 审查

### 2.1 审查方式

派出独立通用审查代理（不共享作者上下文），以「需要据此制定实现计划的资深全栈工程师」视角阅读 `docs/prd/PROJECT_SPEC_V2.md` 并核对项目源码（`src/modules/`、`src/core/`、`src/infra/`、`init_data.py`、`app/src/`），仅报告会导致猜测或影响实现的缺口与矛盾。

### 2.2 审查发现与处理

| 编号 | 发现 | 代码核实 | 处理结果 |
|------|------|----------|----------|
| IR-01 | 验证码错误码冲突：`CaptchaService.verify_captcha` 验证码不存在返回 10001、验证码错误返回 10002；`AuthService.login` 用户不存在也返回 10002；PRD 原表把验证码错误并入 10001 且称「保持不变」 | 属实（`src/modules/captcha/service.py`、`src/modules/auth/service.py`） | 已修正 4.2.1 错误码表：准确列出 10001/10002/10003/10004 及 10002 的两种阶段含义，并明确本期不调整既有业务码、前端按 message 展示 |
| IR-02 | 级联删除不成立：SQLite 未开启 `PRAGMA foreign_keys=ON`，`BaseRepository.delete_by_id` 为批量 DELETE，删除角色/权限/用户会残留 `user_roles`/`role_permissions` 关联记录 | 属实（`src/infra/database.py`、`src/core/base_repository.py`、`role/permission service`） | 已修正 4.3.7 第 3 条为「关联表显式清理」要求；8.1 同步补充实现指引；验收新增 B-17 |
| IR-03 | F-09 与仓库现状矛盾：`app/.env.local` 设为 `VITE_USE_MOCK=false`，`npm run dev` 实际连接真实后端而非 Mock | 属实（`app/.env.local`、`app/src/services/config.ts`） | 已修正 4.5.6 与 F-09：明确当前配置现状，验证 Mock 需显式设置 `VITE_USE_MOCK=true` |
| IR-04 | 跨模块页面权限依赖遗漏（模型创建/编辑页需要 `provider:list` 等） | 属实（`app/src/pages/model/Create.tsx` 调用 `getProviders`） | 与作者自审 SR-01 重合；已确认 4.3.3/4.5.3/4.5.1 的修正覆盖该问题，并额外补充 Agent/Prompt/知识库/工具页面依赖 |
| IR-05 | 内置权限点是否受保护不明确：权限管理页可删除 69 个内置权限，删除后非超管对应权限校验将永久失败 | 属实（`PermissionService.delete_permission` 直接 `delete_by_id`，无内置判断） | 已修正 4.3.7：内置角色（admin/operator）与内置权限点禁止删除（Service 层校验）；验收 B-14 已更新；8.1 已补充 |
| IR-06 | 超管 `/auth/me` 权限来源表述矛盾：4.2.4 写「当前权限目录全部」，4.3.5 写「数据库全部」，存在自定义权限时结果不同 | 属实（文档表述不一致） | 已统一为「当前数据库中的全部权限码（包含内置与自定义权限点）」（4.2.4、4.3.5） |
| IR-07 | 直接 fetch 调用遗漏：`pages/model/Test.tsx` 直接 `fetch` 硬编码 `/api/v1/chat/stream`，且读取 `localStorage.getItem('token')`（实际 key 为 `access_token`） | 属实（`app/src/pages/model/Test.tsx:96-100`） | 已补入 4.6 兼容性说明、8.2 实现指引与附录 B 文件清单：改用 `tokenStorage.get()` + `API_BASE`，统一 401/403 处理；注明 `/chat/stream` 后端接口当前不存在，本期不新增 |
| IR-08 | 缺 Authorization 头的 401 响应体为 FastAPI 原生 `{"detail": ...}`，不满足统一信封 | 属实（`src/utils/jwt_utils.py` 的 `OAuth2PasswordBearer` 默认 `auto_error=True`） | 与作者自审 SR-02 重合；已确认 4.2.2 与 8.1 的修正覆盖该问题 |

### 2.3 独立审查结论

- 8 项发现均已核实并处理；其中 IR-04、IR-08 与作者自审重合，净新增 6 项问题全部已修正。
- 无未解决的阻塞问题，同意提交用户审查。

---

## 三、用户审查

### 3.1 请用户重点确认的事项

1. 权限目录共 69 个细粒度权限点（4.3.2）是否覆盖预期业务操作，命名是否符合团队习惯。
2. 内置 `operator` 角色默认权限（附录 A：只读 18 项）是否符合预期。
3. 认证接口错误响应由「HTTP 200 + code 401」调整为「HTTP 401/403 + 统一信封」是否接受（前端同步适配）；登录/验证码既有业务错误码（10001~10004）保持不变。
4. 内置角色（admin/operator）与内置权限点禁止删除的保护规则是否接受。
5. 智能助手仅作占位章节、本期不实现，是否符合预期。
6. 集成与部署注意：当前 `git remote` 指向 Gitee，不是 GitHub；审查通过后需确认推送目标远程仓库。
7. 本期是否仅需产出 PRD 并提交推送，还是审查通过后继续进行代码实现（当前任务默认仅完成 PRD 评审与提交推送）。

### 3.2 用户审查结论

**已通过**：用户于 2026-12-17 确认「暂时没有需要改的」，同意进入本地提交与远程推送流程。推送目标沿用当前 `origin` 远程仓库（Gitee）。
