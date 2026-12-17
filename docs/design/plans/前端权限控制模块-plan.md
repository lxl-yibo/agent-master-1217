# 前端权限控制模块实施计划（Frontend Permission Control）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让前端基于 `/auth/me` 建立权限上下文，实现菜单过滤、路由守卫（含 403 页面）、按钮级显隐，以及 401/403 统一处理与 Mock 模式兼容。

**Architecture:** 新增 `AuthProvider` + `useAuth()` 管理用户、角色、权限 `Set<string>` 与加载态；`AuthGuard` 负责登录态与权限初始化，`PermissionGuard` 负责路由所需权限（支持多权限同时满足）；菜单配置增加 `permission` 字段按权限过滤；`ApiClient` 区分 401（清登录态跳 `/login`）与 403（不登出、提示无权限）；权限不持久化到 localStorage，刷新后重新拉取 `/auth/me`。

**Tech Stack:** React 19、TypeScript 严格模式、react-router-dom v7、Vite、Tailwind CSS、现有 `apiClient` 与 `tokenStorage`。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §4.5、§4.6、§7.2（F-01~F-10）、§8.2

---

## Global Constraints

- 仅 PC Web（React 生态）；不做移动端/小程序。
- 权限码与后端 69 个内置权限点一致（`模块:动作`）；`is_superuser` 视为拥有全部权限。
- 菜单/路由/按钮统一使用 `useAuth()` 的方法：`hasPermission(code)`、`hasAllPermissions(codes)`、`hasAnyPermission(codes)`。
- 权限与用户信息仅存内存；token 存 `localStorage`（key `access_token`）；刷新后重新拉取 `/auth/me`，加载期间显示加载态不渲染受保护页面。
- 无权限访问路由展示 403 页面/组件，不跳登录页；401 清理 token 与用户信息并跳 `/login`（可携带原路径）。
- 操作按钮无权限时**不渲染**；后台接口鉴权是真正边界，前端守卫仅体验层。
- Mock 模式（`VITE_USE_MOCK` 仅在显式 `'false'` 时关闭）提供与真实接口一致的 `getMe()`/`logout()` 契约；按钮控制共用同一权限上下文，不写两套渲染逻辑。
- `app/src/pages/model/Test.tsx` 直接 `fetch` 改用 `tokenStorage.get()` 与 `API_BASE` 拼接，遵循 401/403 统一处理；后端本期不新增 `/chat/stream`。
- 不新增第三方依赖；`npm run build`、`npm run lint` 必须通过。

## Review Focus

- 刷新页面时 `/auth/me` 返回 401 → 清理本地并跳 `/login`，不闪现受保护页面。
- 401 后重定向带原路径，登录成功返回原目标页（非固定工作台）。
- 只读用户直接输入 `/system/users` → 显示 403 页面且不登出。
- 页面中某个请求返回 403 → 仅提示无权限，token 保持、页面不跳转。
- 多权限路由（如 `/models/create` 需 `model:create` + `provider:list`）缺任一权限 → 403 页面。

---

## 一、模块边界

| 类型 | 内容 |
|------|------|
| 上游依赖 | 认证模块（`/auth/login`、`/auth/logout`、`/auth/me`）、RBAC 权限码目录 |
| 下游依赖 | `DashboardLayout` 菜单、`App.tsx` 全部受保护路由、全部业务页面按钮、`pages/model/Test.tsx` |
| 不负责 | 后端鉴权实现、动态菜单配置后台、按钮权限配置化 |

## 二、架构设计

### 2.1 认证上下文

`app/src/contexts/AuthContext.tsx`：

| 成员 | 类型 | 说明 |
|------|------|------|
| `user` | `AuthUser \| null` | `{id, username, email, is_superuser}` |
| `roles` | `RoleBrief[]` | `{id, code, name}` |
| `permissions` | `Set<string>` | 权限码集合 |
| `loading` | `boolean` | 初始化中（挂载拉取 `/auth/me`） |
| `hasPermission(code)` | `boolean` | `is_superuser` 或集合包含 |
| `hasAllPermissions(codes)` | `boolean` | 全部包含 |
| `hasAnyPermission(codes)` | `boolean` | 任一包含 |
| `refresh()` | `Promise<void>` | 重新拉取 `/auth/me` |
| `logout()` | `Promise<void>` | 调 `/auth/logout`（忽略失败）→ 清理 → `/login` |

- Provider 挂在路由外层（`BrowserRouter` 内、`Routes` 外）或 `AuthGuard` 内；初始化：无 token → 未登录；有 token → 通过统一分发对象 `authService` 调 `getMe()`（Mock 模式下自动走 `mockAuthService`，真实模式走 `apiAuthService`，`apiAuthService.getMe()` 必须携带 `Authorization: Bearer <token>`）；401 → `tokenStorage.remove()` + 跳 `/login`；成功后写入状态。
- 不将权限写入 localStorage；用户信息可仅存内存（如需要可存非敏感基本信息但每次刷新仍以 `/auth/me` 为准）。

### 2.2 数据流

```mermaid
flowchart TD
    L[Login.tsx] -->|POST /auth/login| T[tokenStorage.set]
    T -->|GET /auth/me| M[AuthContext 写入 user/roles/permissions]
    A[应用启动/刷新] -->|有 token?| Q{/auth/me}
    Q -->|成功| M
    Q -->|401| C[清理并跳 /login]
    M --> G[AuthGuard → PermissionGuard]
    G -->|hasAllPermissions| P[渲染页面]
    G -->|不满足| F[403 页面/组件]
    P -->|API 请求| C1[apiClient]
    C1 -->|401| C
    C1 -->|403| T1[Toast: 无权限执行该操作]
```

### 2.3 路由权限表（`PermissionGuard` 使用）

| 路由 | 所需权限 |
|------|----------|
| `/`、`/profile`、`/settings` | 仅登录 |
| `/agents` | `agent:list` |
| `/agents/create` | `agent:create` |
| `/agents/:id`、`/agents/:id/test`、`/agents/:id/versions`、`/agents/:id/monitor` | `agent:read` |
| `/agents/:id/edit` | `agent:read` + `agent:update` |
| `/models` | `model:list` |
| `/models/create` | `model:create` + `provider:list` |
| `/models/:id/edit` | `model:read` + `model:update` + `provider:list` |
| `/models/:id/test` | `model:read` |
| `/models/providers` | `provider:list` |
| `/prompts` | `prompt:list` |
| `/prompts/create` | `prompt:create` |
| `/prompts/:id/edit` | `prompt:read` + `prompt:update`（页面内发布另需 `prompt:publish`） |
| `/prompts/:id/versions` | `prompt:read` |
| `/knowledge` | `knowledge:list` |
| `/knowledge/create` | `knowledge:create` |
| `/knowledge/:id`、`/knowledge/:id/documents`、`/knowledge/:id/segments` | `knowledge:read` |
| `/knowledge/:id/test` | `knowledge:read` + `knowledge:retrieval_test` |
| `/tools` | `tool:list` |
| `/tools/create` | `tool:create` |
| `/tools/:id` | `tool:read` |
| `/conversations`、`/conversations/:id` | `conversation:list` |
| `/analytics`、`/analytics/costs`、`/analytics/evaluation` | `analytics:view` |
| `/system/users` | `user:list` |
| `/system/roles` | `role:list` |
| `/system/permissions` | `permission:list` |
| `/system/api-keys` | `api_key:list` |
| `/system/audit` | `audit:list` |
| `/system/alerts` | `alert:list` |
| `/system/settings` | `system_setting:read` |
| `/403`（或 `Forbidden` 组件） | 任意登录用户 |
| `*` | 现有「页面开发中」提示 |

### 2.4 菜单权限表

| 菜单项 | 路径 | 可见条件 |
|--------|------|----------|
| 工作台 | `/` | 登录即可 |
| Agent管理 | `/agents` | `agent:list` |
| 模型管理 | `/models` | `model:list` |
| Prompt管理 | `/prompts` | `prompt:list` |
| 知识库 | `/knowledge` | `knowledge:list` |
| 工具管理 | `/tools` | `tool:list` |
| 对话日志 | `/conversations` | `conversation:list` |
| 数据统计 | `/analytics` | `analytics:view` |
| 系统管理（父级） | — | `hasAnyPermission` 子项任一可见 |
| └ 用户管理 | `/system/users` | `user:list` |
| └ 角色管理 | `/system/roles` | `role:list` |
| └ 权限管理 | `/system/permissions` | `permission:list` |
| └ API密钥 | `/system/api-keys` | `api_key:list` |
| └ 审计日志 | `/system/audit` | `audit:list` |
| └ 告警规则 | `/system/alerts` | `alert:list` |
| └ 系统配置 | `/system/settings` | `system_setting:read` |

## 三、UI 设计

- 403 页面/组件：居中展示 403 图标、标题「无权访问该页面」、说明文字、主按钮「返回工作台」；不提供登出；可放在布局内（保留侧边栏）或独立页。
- 加载态：AuthProvider 初始化时展示全屏/布局内加载骨架，不渲染受保护内容。
- 403 Toast：右上角错误提示「无权限执行该操作」，不触发跳转。
- 401：清 token 后 `navigate('/login', {state: {from}})`；登录成功后返回 `from` 或 `/`。
- 菜单过滤：隐藏无权限项；系统管理分组无可见子项时整组隐藏；当前路由被直接访问时由 `PermissionGuard` 拦截。
- 按钮控制：各模块页面按 PRD §4.5.4 按钮权限表与 `UI设计-plan.md` §4 各页面「操作与权限」列使用 `hasPermission` 决定是否渲染。

## 四、数据库设计

本模块不直接访问数据库，数据来自 `/auth/me`（用户、角色、权限码）。涉及表同 `认证模块-plan.md` §四。

## 五、实施任务

### Task 1: 统一 API 客户端 401/403 处理与认证服务

**Files:** Modify `app/src/services/api/client.ts`、`app/src/services/api/auth.ts`、`app/src/services/auth.ts`、`app/src/services/types/auth.ts`（或新增 `app/src/services/types/auth.ts`）、`app/src/services/mock/auth.ts`; Create `app/src/constants/permissions.ts`; Test 以 `npm run lint`/`npm run build` 与手工验证

**Interfaces:**
- `tokenStorage.get/set/remove` 保持
- `class ForbiddenError extends Error`（或错误对象带 `code: 403`）供页面识别
- `apiAuthService.getMe(): Promise<AuthMe>`、`apiAuthService.logout(): Promise<void>`；`getCaptcha`/`login` 保持；`rawGet`/`rawPost` 在 `getMe`/`logout` 请求中必须附加 `Authorization: Bearer <token>`（或统一走 `apiClient`）
- `authService` 统一分发对象（`USE_MOCK ? mockAuthService : apiAuthService`）暴露同一套契约：`getCaptcha/login/getMe/logout/isLoggedIn`；AuthProvider 只调用 `authService`
- `AuthMe` 类型：`id/username/email/is_active/is_superuser/roles[{id,code,name}]/permissions: string[]`
- `app/src/constants/permissions.ts`：集中导出 69 个内置权限码常量、内置权限码集合、模块分组；供权限管理页、Mock 服务、菜单/路由权限表复用（PRD §6.2 单一引用规范）。该文件为计划新增（PRD §8.2 附录 B 未列，属本次设计补充，不新增第三方依赖）。

- [ ] 修改 `handleResponse`：
  - `res.status === 401` 或 `json.code === 401` → 清 token、清用户信息、跳 `/login`（携带当前路径）；
  - `res.status === 403` 或 `json.code === 403` → 抛出 `ForbiddenError('无权限执行该操作')`，不清理 token；
  - 业务码非 200/0 仍抛出 `Error(json.message)`。
- [ ] `apiAuthService` 新增 `getMe()`（携带 `Authorization: Bearer <token>` 调用 `/auth/me`）、`logout()`（携带 token 调用 `POST /auth/logout`），登录/验证码保持原逻辑；`getMe`/`logout` 的 401/403 走统一处理（或使用 `apiClient`）。
- [ ] `authService` 分发对象保持 `USE_MOCK ? mockAuthService : apiAuthService`，类型上同时包含 `getMe`/`logout`；`mockAuthService` 提供同名契约（见 Task 8）。
- [ ] 创建 `app/src/constants/permissions.ts`：69 个内置权限码常量、内置集合、模块分组；后续权限管理页、Mock 服务、菜单/路由配置均引用该常量，不散落硬编码。
- [ ] 提交：`git add app/src/services app/src/constants/permissions.ts`。

### Task 2: AuthProvider 与 `useAuth`

**Files:** Create `app/src/contexts/AuthContext.tsx`（含 `AuthProvider`、`useAuth`）; Modify `app/src/App.tsx`; Test 手工 + lint/build

**Interfaces:** 见 §2.1 成员表；`useAuth()` 在 Provider 外使用抛出明确错误。

- [ ] 实现 Provider：初始化读取 `tokenStorage.get()`；无 token 设置未登录；有 token 调 `authService.getMe()`（Mock 模式自动走 `mockAuthService.getMe()`）；成功写入 `user/roles/permissions`；401 自动走客户端清理；设置 `loading` 结束。
- [ ] 实现 `hasPermission` / `hasAllPermissions` / `hasAnyPermission`（`is_superuser` 恒真）。
- [ ] 实现 `refresh()`（调用 `authService.getMe()`）与 `logout()`（调用 `authService.logout()`，忽略登出失败，最终清理并跳 `/login`）。
- [ ] 在 `App.tsx` 外层包裹 `AuthProvider`。
- [ ] 提交：`git add app/src/contexts/AuthContext.tsx app/src/App.tsx`。

### Task 3: 路由守卫与 403 页面

**Files:** Create `app/src/components/PermissionGuard.tsx`、`app/src/components/Forbidden.tsx`；Modify `app/src/components/AuthGuard.tsx`、`app/src/App.tsx`; Test 手工

**Interfaces:**
- `PermissionGuard({ permissions: string[]; all?: boolean; children })`：默认 `all=true` 用 `hasAllPermissions`；不满足渲染 `<Forbidden/>`；`children` 为路由元素
- `AuthGuard`：无 token 跳 `/login`；`loading` 展示加载态；未登录/加载失败不渲染子节点
- `Forbidden`：403 展示组件（可独立 `/403` 路由）

- [ ] `AuthGuard` 增强：登录态 + 权限初始化等待（加载态不渲染受保护页面）。
- [ ] 实现 `PermissionGuard` 与 `Forbidden`。
- [ ] `App.tsx` 按 §2.3 为每条路由包裹守卫；新增 `/403` 路由；未知路由保持「页面开发中」。
- [ ] 手工验证：未登录访问 `/agents` → `/login`；只读用户访问 `/system/users` → 403 页面；超管全部可访问。
- [ ] 提交：`git add app/src/components app/src/App.tsx`。

### Task 4: 菜单过滤与退出登录

**Files:** Modify `app/src/layouts/DashboardLayout.tsx`; Test 手工

- [ ] 菜单配置增加 `permission?: string` 与子项；渲染前用 `hasPermission` / `hasAnyPermission` 过滤；系统管理分组按子项可见性显隐。
- [ ] 用户菜单显示当前用户名/角色；退出登录调用 `useAuth().logout()`。
- [ ] 手工验证：只读用户菜单仅显示有权限项；超管全部显示。
- [ ] 提交：`git add app/src/layouts/DashboardLayout.tsx`。

### Task 5: 登录页与权限加载衔接

**Files:** Modify `app/src/pages/Login.tsx`; Test 手工

- [ ] 登录成功后调用 `refresh()`（或跳转后由 Provider 加载）并跳转 `state.from` 或 `/`。
- [ ] 登录失败展示后端 `message`；按钮 loading 防重复提交；验证码刷新。
- [ ] 已登录用户访问 `/login` 自动跳转 `/`。
- [ ] 提交：`git add app/src/pages/Login.tsx`。

### Task 6: 业务页面按钮权限接入

**Files:** Modify 各业务页面（清单见下）; Test 手工 + lint/build

- [ ] 按 PRD §4.5.4 按钮权限表与 `UI设计-plan.md` §4 各页面「操作与权限」列，对以下页面用 `hasPermission` 控制按钮显隐：
  - Agent：`List/Create/Detail/Versions`（`agent:create/update/delete/start/stop/publish`、`agent:rollback`）
  - 模型：`List/Create/Test/Providers`（`model:create/delete/update`、`provider:create/update/delete/test`）
  - Prompt：`List/Create/Versions`（`prompt:create/update/publish/delete`、`prompt:rollback`）
  - 知识库：`List/Create/Detail/Documents/Segments/Test`（`knowledge:*`）
  - 工具：`List/Create/Detail`（`tool:create/enable/disable/delete/test`）
  - 系统管理：`Users/Roles/Permissions`（见各模块计划）
  - 工作台快捷入口按创建权限显隐
- [ ] Prompt「保存并发布」需同时判断保存权限与 `prompt:publish`；编辑页需同时具备 `read+update`。
- [ ] 提交：`git add app/src/pages`。

### Task 7: `pages/model/Test.tsx` 直接 fetch 适配

**Files:** Modify `app/src/pages/model/Test.tsx`; Test 手工

- [ ] 将 `localStorage.getItem('token')` 改为 `tokenStorage.get()`；URL 使用 `${API_BASE}/chat/stream` 拼接（移除硬编码 `http://localhost:8080`）。
- [ ] 按统一规则处理 401（清理跳 `/login`）与 403（提示不登出）。
- [ ] 后端不存在 `/chat/stream`，页面提示保持既有降级；本期不新增后端接口。
- [ ] 提交：`git add app/src/pages/model/Test.tsx`。

### Task 8: Mock 模式兼容与构建验收

**Files:** Modify `app/src/services/mock/auth.ts`、`app/src/services/auth.ts`（如分发）；Test 手工 + lint/build

- [ ] `mockAuthService.getMe()` 返回 Mock 管理员（`is_superuser: true` 且 `permissions` 为 69 项或等价全量）；`logout()` 仅清理本地。
- [ ] Mock 模式下 `hasPermission` 生效；默认全权限管理员；可提供演示用角色切换但不得绕过权限上下文。
- [ ] 确认 `authService` 在 `VITE_USE_MOCK=true` 时提供 `getMe`/`logout`，AuthProvider 无需分支判断。
- [ ] 权限管理页的内置权限判定复用 `app/src/constants/permissions.ts` 的内置集合。
- [ ] 运行 `cd app && npm run lint`、`cd app && npm run build` 均通过。
- [ ] 手工验证 F-01~F-10（见验收标准）。
- [ ] 提交：`git add app/src/services`。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| F-01 | 登录后 | 自动调 `/auth/me`，加载用户与权限，进入工作台或原目标页 |
| F-02 | 刷新页面 | 重新调 `/auth/me`，权限状态正确恢复 |
| F-03 | 超管登录 | 全部菜单、路由、按钮可见可用 |
| F-04 | 只读账号 | 仅显示有权限菜单；无创建/编辑/删除/发布按钮；受限路由显示 403 页面 |
| F-05 | 授权变更 | 重新拉取 `/auth/me` 或刷新后菜单/按钮更新 |
| F-06 | 403 响应 | 不退出登录，提示无权限 |
| F-07 | 401 / token 过期 | 清理登录态并跳 `/login` |
| F-08 | 退出登录 | 调 `/auth/logout`，本地清理，旧 token 失效 |
| F-09 | Mock 模式 | 显式 `VITE_USE_MOCK=true` 启动时权限逻辑生效；默认连接真实后端 |
| F-10 | 构建与检查 | `npm run build`、`npm run lint` 通过 |
