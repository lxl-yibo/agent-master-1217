# RBAC 前端权限控制 Mock 测试报告

| 项目 | 内容 |
|------|------|
| 测试日期 | 2026-12-21 |
| 测试对象 | 辰光 Agent 平台前端（`app/`）RBAC 授权与前端权限控制 |
| 测试方式 | Vitest + jsdom + React Testing Library，Mock 模式（`VITE_USE_MOCK=true`） |
| 测试用例目录 | `docs/test/frontend/` |
| 测试结果 | 10 个测试文件，62 个用例全部通过（0 失败） |

## 一、测试范围

本次测试覆盖「前端权限控制模块」与 RBAC 前端授权闭环：

1. **权限目录与 Mock 角色档案**：70 个内置权限点、模块分组、`operator` 18 项只读集合、`viewer` 只读集合、内置角色/权限判断。
2. **认证上下文（`AuthContext` / `useAuth`）**：启动加载 `/auth/me`、超管/只读账号权限判断、`hasPermission` / `hasAllPermissions` / `hasAnyPermission`、`refresh`、`logout`、401 事件清理。
3. **统一 API 客户端 401/403 处理**：成功响应解包、Authorization 头、401 清理并重定向、403 提示不登出、业务错误码透传、`responseType=blob` 二进制导出。
4. **路由守卫与 403 页面**：`AuthGuard` 未登录跳转、`PermissionGuard` 单权限/多权限（全部满足）/任一权限、403 页面展示。
5. **菜单过滤与布局**：`DashboardLayout` 按权限过滤平台菜单、系统管理分组及子项显隐、超管全量菜单。
6. **RBAC 系统管理页**：用户/角色/权限管理页按钮级显隐、内置角色/内置权限保护、当前登录用户行隐藏删除提示、Mock CRUD 持久化与关联清理。
7. **业务页面按钮与入口权限**：Agent、Prompt、知识库等页面操作按钮显隐、列表编辑按钮与路由所需权限条件一致、只读用户仅列表权限时标题/行不可点击且无查看入口。
8. **工作台权限控制**：快捷新建入口按创建权限显隐、无 `agent:list` 隐藏 Agent 排行榜、真实模式不调用不存在的 `/dashboard/*` 接口。
9. **真实模式占位降级**：数据统计、对话日志模块以及系统管理 4 个占位页（API 密钥/审计日志/告警/系统配置）在真实模式展示空态占位、不发起不存在的后端请求。
10. **登录页衔接**：登录成功后刷新权限并返回原目标路径、已登录自动跳转、验证码错误拦截。
11. **模型测试页直接 fetch 鉴权适配**：使用 `tokenStorage.get()` 与 `API_BASE`，403 不登出、401 清理并跳转登录。

## 二、测试环境与执行方式

| 项 | 值 |
|----|----|
| Node.js | v26.15.0 |
| npm | 11.21.3 |
| 测试框架 | Vitest 5.1.2 |
| DOM 环境 | jsdom |
| 组件测试 | @testing-library/react 16.3.3 |
| 测试环境变量 | `app/.env.test`：`VITE_USE_MOCK=true`、`VITE_API_BASE=http://localhost:8080/api/v1` |
| 测试配置 | `app/vitest.config.ts`（路径别名 `@` → `app/src`，`pool: 'vmThreads'` 保证 Git Bash / PowerShell 行为一致，测试用例从 `docs/test/frontend/` 加载） |

执行命令（均执行通过）：

```bash
cd app
npm test          # vitest run：10 test files / 62 tests 全部通过
npm run lint      # 0 errors（24 条历史 react-hooks/exhaustive-deps warning）
npm run build     # tsc -b && vite build 构建成功
```

说明：`app/package.json` 新增的 `vitest`、`jsdom`、`@testing-library/react`、`@testing-library/dom` 均为开发测试依赖，不影响生产运行依赖。

## 三、测试用例清单与结果

### 3.1 `permissions.test.ts`（9 个用例，全部通过）

| 用例 | 预期 | 结果 |
|------|------|------|
| 内置权限点共 70 个且编码唯一 | 目录/常量/集合均为 70，无重复编码 | 通过 |
| 模块分组数量符合后端目录 | agent 9 / provider 6 / model 5 / prompt 7 / knowledge 12 / tool 8 / user 5 / role 6 / permission 5 / assistant 1 / page 6 | 通过 |
| 运营人员只读权限为 18 项且全部属于内置目录 | 长度 18，全部 `isBuiltinPermission` 为真 | 通过 |
| 内置角色与内置权限判断正确 | `admin`/`operator` 为内置角色；`agent:list` 为内置权限；`custom:foo` 非内置 | 通过 |
| Mock 默认角色为 admin | `getMe` 返回 `is_superuser: true`、70 项权限 | 通过 |
| 切换 operator | 返回 18 项只读权限、`is_superuser: false` | 通过 |
| 切换 viewer | 返回 14 项页面只读权限，不含 `user:list` | 通过 |
| Mock logout | 清理 `access_token` 与 `user` | 通过 |
| 无 token 调 getMe | 抛出「未登录」 | 通过 |

### 3.2 `auth-context.test.tsx`（7 个用例，全部通过）

| 用例 | 预期 | 结果 |
|------|------|------|
| Provider 外使用 `useAuth` | 抛出「useAuth 必须在 AuthProvider 内使用」 | 通过 |
| 无 token 初始化 | loading 结束、user 为空、权限判断均为 false | 通过 |
| 超管加载 | 用户 admin、70 项权限、`hasPermission` 恒真 | 通过 |
| 只读运营账号权限判断 | 18 项权限；单权限/全权限/任一权限判断正确 | 通过 |
| `refresh()` 刷新授权 | 切换 Mock 角色后权限集合实时更新 | 通过 |
| `auth:unauthorized` 事件 | 清理 user/roles/permissions | 通过 |
| `logout()` | 清理 token 与用户状态并跳转 `/login` | 通过 |

### 3.3 `api-client.test.ts`（7 个用例，全部通过）

| 用例 | 预期 | 结果 |
|------|------|------|
| 成功响应 | 解包 `data`，请求头带 `Authorization: Bearer <token>` | 通过 |
| 401 响应 | 清理 token 与 user、派发 unauthorized 事件、调用登录重定向、抛 `UnauthorizedError` | 通过 |
| 403 响应 | token 保留、不跳转、Toast「无权限执行该操作」、抛 `ForbiddenError` | 通过 |
| HTTP 200 + 业务码 403 | 同样按无权限处理并保留 token | 通过 |
| 业务错误码（10002） | 抛出后端 `message`（用户不存在） | 通过 |
| `responseType=blob` 成功响应 | 返回 Blob 响应体（供报表/对话导出） | 通过 |
| `responseType=blob` 403 响应 | 按无权限处理并保留 token | 通过 |

### 3.4 `guards-menu.test.tsx`（9 个用例，全部通过）

| 用例 | 预期 | 结果 |
|------|------|------|
| 未登录访问受保护路由 | 跳转登录页，不渲染受保护内容 | 通过 |
| operator 访问 `/system/users`（`user:list`） | 允许访问 | 通过 |
| operator 访问 `/system/settings`（`system_setting:read`） | 展示 403 页面，不清理 token | 通过 |
| viewer 访问 `/system/users` | 展示 403 页面 | 通过 |
| 多权限路由 `model:create + provider:list` | operator 缺 `model:create` → 403；admin 通过 | 通过 |
| `PermissionGuard` any 模式 | 满足任一权限即通过 | 通过 |
| 超管菜单 | 平台菜单与系统管理 7 个子项全部可见 | 通过 |
| operator 菜单 | 隐藏对话日志/数据统计与系统管理中的 API密钥/审计/告警/系统配置，仅保留用户/角色/权限管理 | 通过 |
| viewer 菜单 | 系统管理分组整体隐藏 | 通过 |

### 3.5 `rbac-pages.test.tsx`（14 个用例，全部通过）

| 用例 | 预期 | 结果 |
|------|------|------|
| 用户页：operator | 隐藏添加用户、分配角色、删除按钮 | 通过 |
| 用户页：admin | 显示添加用户/分配角色/删除；当前登录用户（admin）行显示「当前账号」且行内无删除按钮，其他用户行有删除按钮 | 通过 |
| 角色页：operator | 隐藏创建/编辑/分配权限/删除，显示 2 处「内置不可删除」 | 通过 |
| 角色页：admin | 显示创建/编辑/分配权限；4 个角色可编辑、仅 2 个自定义角色可删除 | 通过 |
| Mock 服务删除内置角色 | 拒绝并提示「内置角色不可删除」 | 通过 |
| 权限页：operator | 隐藏创建/编辑/删除，内置权限显示「内置不可删除」 | 通过 |
| 权限页：admin | 可创建/编辑；当前页 5 项内置权限均无删除按钮并显示「内置不可删除」 | 通过 |
| Mock 服务删除内置权限 | 拒绝并提示「内置权限不可删除」 | 通过 |
| Agent 列表 | operator 无新建与行内操作按钮；admin 显示新建与行内按钮 | 通过 |
| Prompt 创建页 | 仅 `prompt:create` 显示保存草稿、隐藏发布；具备 `prompt:publish` 同时显示 | 通过 |
| Prompt 编辑页 | 仅 `prompt:read + prompt:update` 时显示保存草稿与版本历史，隐藏发布按钮 | 通过 |
| Agent 列表（仅 `agent:list`） | 行不可点击且无行内操作按钮 | 通过 |
| 知识库列表（仅 `knowledge:list`） | 标题不可点击且无查看/设置/删除按钮 | 通过 |
| 知识库检索测试页 | 无 `knowledge:retrieval_test` 隐藏开始检索按钮，超管可见 | 通过 |

### 3.6 `login.test.tsx`（3 个用例，全部通过）

| 用例 | 预期 | 结果 |
|------|------|------|
| 登录成功返回原目标路径 | `/login?from=/system/users` 登录后进入用户管理目标页 | 通过 |
| 已登录访问 `/login` | 自动跳转工作台 `/` | 通过 |
| 验证码错误 | 停留在登录页并提示「验证码错误」，不写入 token | 通过 |

### 3.7 `model-test-page.test.tsx`（2 个用例，全部通过）

| 用例 | 预期 | 结果 |
|------|------|------|
| 403 场景 | 请求 `${API_BASE}/chat/stream` 且携带 `Authorization: Bearer <token>`；提示无权限且不登出 | 通过 |
| 401 场景 | 清理 token 并触发登录重定向，页面提示登录过期 | 通过 |

### 3.8 `dashboard.test.tsx`（3 个用例，全部通过）

| 用例 | 预期 | 结果 |
|------|------|------|
| 超管工作台 | 显示全部 4 个快捷入口（新建 Agent / 新建 Prompt / 创建知识库 / 注册工具）及 Agent 排行榜 | 通过 |
| 只读运营账号工作台 | 不显示快捷入口；保留有 `agent:list` 权限的 Agent 排行榜 | 通过 |
| 无 `agent:list` 权限用户 | 隐藏 Agent 排行榜；无创建权限不显示快捷入口；模型总数卡片仍可展示 | 通过 |

### 3.9 `mock-system.test.ts`（4 个用例，全部通过）

| 用例 | 预期 | 结果 |
|------|------|------|
| 创建/编辑角色 | 写入内存并可在分页搜索中查询，更新后显示名称生效，删除后移除 | 通过 |
| 创建用户与唯一性 | 新用户写入内存可搜索；重复用户名/邮箱被拒绝 | 通过 |
| 删除自定义权限 | 从角色权限列表中清理对应权限编码 | 通过 |
| 重复权限编码 | 创建重复编码（`agent:list`）被拒绝 | 通过 |

### 3.10 `real-mode-placeholder.test.tsx`（4 个用例，全部通过）

| 用例 | 预期 | 结果 |
|------|------|------|
| 数据统计真实模式 | 用量/费用/评估三页展示「功能即将上线」空态占位，`fetch` 零调用 | 通过 |
| 对话日志真实模式 | 列表/详情展示空态占位与返回列表按钮，`fetch` 零调用 | 通过 |
| 系统管理 4 个占位页真实模式 | API 密钥/审计日志/告警/系统配置展示空态占位，`fetch` 零调用 | 通过 |
| 工作台真实模式 | 仅请求 `/agents` 与 `/models`，不请求 `/dashboard/*` | 通过 |

## 四、验收标准对照（F-01 ~ F-10）

| 编号 | 验收项 | 覆盖用例 | 结论 |
|------|--------|----------|------|
| F-01 | 登录后自动调 `/auth/me`，进入原目标页或工作台 | `login.test.tsx` 登录成功用例、`auth-context.test.tsx` | 通过 |
| F-02 | 刷新页面重新拉取权限 | `auth-context.test.tsx` 有 token 加载超管用例 | 通过 |
| F-03 | 超管全部菜单、路由、按钮可用 | `auth-context` 超管、`guards-menu` 超管菜单、`rbac-pages` 超管、`dashboard` 超管用例 | 通过 |
| F-04 | 只读账号仅显示有权限菜单，无写操作按钮，受限路由 403 | `guards-menu` operator/viewer、`rbac-pages` 只读与单一 list 权限用例、`dashboard` 只读用例 | 通过 |
| F-05 | 授权变更后刷新权限更新 | `auth-context.test.tsx` `refresh()` 用例 | 通过 |
| F-06 | 403 不退出登录并提示无权限 | `api-client.test.ts` 403 用例、`model-test-page.test.tsx` 403 用例 | 通过 |
| F-07 | 401 清理登录态跳转 `/login` | `api-client.test.ts` 401 用例、`model-test-page.test.tsx` 401 用例 | 通过 |
| F-08 | 退出登录清理本地并跳转登录 | `auth-context.test.tsx` logout 用例、`permissions.test.ts` Mock logout 用例 | 通过 |
| F-09 | Mock 模式权限逻辑生效 | `app/.env.test` 启用 Mock，58 个 Mock 模式用例 + 4 个真实模式降级用例全部通过 | 通过 |
| F-10 | `npm run build`、`npm run lint` 通过 | 构建成功；lint 0 errors（仅历史 Hook 依赖 warning） | 通过 |

补充核对计划验收项：

- 工作台：DASH-01 登录即可访问（路由无权限守卫）；DASH-02 快捷入口按创建权限显隐；DASH-03 无 `agent:list` 隐藏最近 Agent/排行榜；DASH-04 局部接口失败降级；DASH-05 lint/build 通过。
- 数据统计：ANA-01/02 菜单与三条路由由 `analytics:view` 控制；ANA-03 Mock 演示数据可用；ANA-04 真实模式展示空态且不发起请求；ANA-05 未新增后端接口/表/权限点/依赖。
- 对话日志：CONV-01/02 菜单与路由由 `conversation:list` 控制；CONV-03 Mock 模式正常展示；CONV-04 真实模式展示空态且不发起请求；CONV-05 未新增后端接口/表/权限点。

## 五、审查修复记录与本次发现的问题

1. **测试报告与用例保持一致**：修正 `rbac-pages.test.tsx` 用例数（14 个），拆分 Prompt 编辑页与知识库检索测试用例，补充「当前登录用户行无删除按钮」行级断言，将「69 项内置权限」表述修正为当前页验证。
2. **工作台接入权限控制**：`Dashboard.tsx` 使用 `useAuth()` 过滤 4 个快捷入口；无 `agent:list` 隐藏 Agent 排行榜；真实模式只调用 `GET /agents`、`GET /models` 既有接口并逐区块降级，不再调用不存在的 `/dashboard/*`；Mock 模式保留 `mockDashboardService`。
3. **编辑按钮/只读入口条件与路由守卫一致**：Agent/Model/Prompt 列表编辑按钮分别要求 `read + update`（模型另需 `provider:list`）；Agent 列表行点击需 `agent:read`；知识库列表标题点击与查看/设置按钮需 `knowledge:read`；工具列表/详情页移除指向不存在路由 `/tools/:id/edit` 的编辑入口。
4. **Mock RBAC 增改一致性**：`createUser`/`updateUser`/`createRole`/`updateRole` 写入/更新内存数组；角色编辑正确更新 `displayName`；删除自定义权限时清理角色权限关联。
5. **真实模式占位模块降级**：数据统计（用量/费用/评估）与对话日志（列表/详情）在真实模式直接渲染「功能即将上线」空态占位，不调用后端不存在的 analytics/conversation 接口，避免 404 后永久停留在「加载中」。
6. **Blob 导出路径修复**：`ApiClient` 支持 `responseType: 'blob'`，并保持 401/403 统一处理；`analytics.exportReport` 与 `conversation.exportConversation` 使用该能力。
7. **Vitest 跨 Shell 稳定性**：`app/vitest.config.ts` 增加 `pool: 'vmThreads'`，修复 Git Bash 环境下 `Vitest failed to find the current suite` 问题，实测 `npm test` 10 文件 / 62 用例通过。
8. **仓库原有 TypeScript 构建错误**：原始仓库存在 165 条 `tsc` 错误（`mock/data/conversations.ts`、`mock/data/analytics.ts`、`mock/data/system.ts`、`services/types/*` 等类型与页面/数据不一致），已统一对齐类型与 Mock 数据，`npm run build` 通过。
9. **仓库原有 ESLint 错误**：修复 45 条 error（`no-explicit-any`、未使用变量/导入、shadcn UI 文件的 `react-refresh/only-export-components`、侧边栏渲染期随机数等），`npm run lint` 0 errors。
10. **Mock 权限数据与后端不一致**：原 Mock 权限数据仅 25 项旧编码，已更新为与后端一致的 69 项内置权限点；角色权限同步为 69 项/新权限码。
11. **系统管理 4 个占位页面真实模式降级**：API 密钥/审计日志/告警/系统配置页按 `USE_MOCK` 分支，真实模式展示「功能即将上线」空态占位且不调用服务，Mock 模式保留演示数据（对应 `real-mode-placeholder.test.tsx`）；对话日志列表空态文案调整为「暂无对话记录」。
12. **`.gitignore` 误忽略前端源码目录**：根 `.gitignore` 的 `lib/` 规则会匹配 `app/src/lib/`，导致新增 `toast.ts` 与既有 `utils.ts` 无法入库；已追加 `!app/src/lib/` 与 `!app/src/lib/**` 例外规则并确认两文件纳入版本控制。

## 六、说明与限制

- 本次「Mock 测试」为 Vitest + jsdom 环境下的自动化 Mock 测试（验证权限上下文、路由守卫、菜单过滤、按钮与入口显隐、工作台权限入口、真实模式占位降级、Mock 认证/权限服务与统一请求处理），未进行真实后端联调与浏览器人工回归。
- Mock 模式默认角色为超级管理员（`admin`）；登录用户名 `operator`/`viewer` 时自动切换为运营只读/只读访客档案，也可通过 `setMockRole()` 切换。
- 占位页面（对话日志、数据统计、API 密钥/审计日志/告警/系统配置）当前仅受路由级权限控制；Mock 模式展示演示数据，真实模式统一展示空态占位且不发起不存在的后端请求。
- `npm run lint` 仍存在 24 条历史 `react-hooks/exhaustive-deps` warning（不影响退出码），本次未改动的数据加载 Hook 逻辑保持原样。
