# 系统架构设计计划书（Architecture）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 明确辰光 Agent 平台「前后端分离」的总体架构、模块边界、技术选型、接口契约与安全架构，为 UI 设计、数据库设计和各业务模块计划提供统一基线。

**Architecture:** 浏览器端 React 19 PC Web 单页应用通过 HTTP/JSON 调用 FastAPI 后端 `/api/v1/**`；后端按 `api → service → repository → model` 分层，按业务域划分为 11 个模块；数据层使用 SQLAlchemy 2.0 async（本地 SQLite、可选 MySQL 8.4），Redis/fakeredis 承载验证码与令牌黑名单，MinIO 存储知识库文档。

**Tech Stack:** React 19 + TypeScript + Vite + Tailwind CSS + Radix/shadcn；Python 3.13 + FastAPI + SQLAlchemy 2.0 async + Pydantic v2 + PyJWT + bcrypt；SQLite/aiosqlite（本地）/ MySQL 8.4（可选）；Redis/fakeredis；MinIO。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §1、§2、§3、§6、§8

---

## Global Constraints

- 前后端分离，不是单体应用；前端仅支持 PC 浏览器（React 生态），**不做**鸿蒙、Android、iOS、微信小程序。
- 后端技术栈固定为 Python + FastAPI + SQLAlchemy + Pydantic。
- 全部业务接口挂载在 `/api/v1` 前缀下；统一响应信封 `{code, message, data}`。
- 除公开接口（`/health`、`/api/v1/captcha`、`POST /api/v1/auth/login`）与自服务接口（`/auth/logout`、`/auth/me`、`/users/me`）外，全部接口必须登录 + 权限码校验。
- 认证失败 HTTP 401，授权失败 HTTP 403，业务失败 HTTP 200 + 业务码。
- 权限码格式 `{模块}:{动作}`，精确匹配，共 69 个内置权限点；鉴权不使用跨请求缓存。
- 不新增第三方依赖；不修改现有业务接口请求/成功响应结构与业务错误码。
- 权限目录为单一数据源；前后端权限码保持一致。
- 本地开发免 Docker：SQLite + fakeredis；`start.bat` 保持 GBK 编码 + CRLF。
- `docs/design/plans/` 下计划书仅描述设计与实施步骤，不包含实现代码。

## Review Focus

- 浏览器直接访问受保护路由或接口 → 未登录跳 `/login`，无权限显示 403 页面，不登出。
- 后端缺失/过期/黑名单 token → 统一 HTTP 401 信封，而非 FastAPI 原生 `detail`。
- 跨域请求来自前端开发地址（`http://localhost:5173`）→ CORS 放行并允许 Authorization 头。
- 权限变更后同一 token 下一次请求 → 立即按新权限判定，无需重新登录。
- 本地 SQLite 重启 / fakeredis 重启 → 令牌黑名单仅内存丢失，业务数据不受影响。

---

## 一、架构总览

### 1.1 系统上下文

```mermaid
flowchart LR
    U[PC 浏览器<br/>React 19 SPA] -->|HTTP/JSON<br/>Authorization: Bearer JWT| API[FastAPI 后端]
    API --> CORE[core: 配置/依赖/异常/基类]
    API --> MOD[modules: 11 个模块]
    MOD --> SVC[Service 层]
    SVC --> REPO[Repository 层]
    REPO --> DB[(SQLite / MySQL)]
    SVC --> REDIS[(Redis / fakeredis<br/>验证码 / 令牌黑名单)]
    SVC --> MINIO[(MinIO<br/>知识库文档)]
    FE[前端 Vite 构建产物<br/>静态资源] -.部署.-> U
```

### 1.2 技术选型（已确定）

| 层面 | 选型 | 说明 |
|------|------|------|
| 前端 | React 19 + TypeScript + Vite | PC Web SPA，路由 `react-router-dom`，样式 Tailwind CSS + Radix/shadcn |
| 后端 Web | FastAPI | 依赖注入、自动 OpenAPI、异步 |
| ORM | SQLAlchemy 2.0 async | 类型化 `Mapped` 声明；Repository 模式 |
| 校验/序列化 | Pydantic v2 | 请求/响应 Schema，镜像前端类型 |
| 数据库 | SQLite（本地）/ MySQL 8.4（可选） | 通过 `settings.DATABASE_URL` 切换 |
| 缓存 | Redis / fakeredis | 验证码、令牌黑名单 |
| 对象存储 | MinIO | 知识库文档 |
| 认证 | JWT HS256（30 分钟，含 `jti`） | `Authorization: Bearer <token>` |
| 测试 | pytest + pytest-asyncio | 后端 `test/`；前端暂无测试运行器 |

### 1.3 非目标（明确排除）

- 移动端（鸿蒙/Android/iOS）、微信小程序、响应式移动优先设计。
- 单体应用（前端构建产物与后端独立部署，通过 HTTP 通信）。
- 刷新令牌、会话列表、踢下线、登录审计、密码策略、登录失败锁定（后续方案 B）。
- 数据权限/多租户（后续方案 C）。
- 动态菜单/按钮配置后台。
- 本期不实现智能助手的页面、接口、数据表与权限点（仅预留 `assistant` 命名空间）。

## 二、后端架构

### 2.1 目录与分层

| 目录 | 职责 | 约束 |
|------|------|------|
| `src/core/` | 配置、依赖注入（`get_db`、`get_current_user`、`PageParams`）、异常、日志、基类、权限目录与 `require_permission` | 不包含业务逻辑 |
| `src/infra/` | 数据库会话/引擎、Redis 客户端、MinIO 客户端 | 基础设施适配 |
| `src/modules/{module}/` | 每模块五件套：`model.py`、`schema.py`、`repository.py`、`service.py`、`api.py` | 模块间不直接调用 Service，必要时经依赖注入 |
| `src/utils/` | JWT、密码哈希 | 无状态工具 |
| `src/middlewares/` | 日志中间件 | 不处理鉴权 |
| `src/main.py` | 应用工厂：lifespan、CORS、路由注册、异常处理器 | `/health` 公开 |

分层调用方向：`api.py → service.py → repository.py → model.py`；`api` 层负责入参/鉴权依赖/响应包装，`service` 负责业务规则与 ORM→Schema，`repository` 负责数据访问。

### 2.2 后端模块清单

| 模块 | 目录 | API 前缀 | 数据表 | 权限码数 |
|------|------|----------|--------|----------|
| 认证 | `src/modules/auth` | `/auth` | 读 `users` | 0（公开/自服务） |
| 验证码 | `src/modules/captcha` | `/captcha` | — | 0（公开） |
| 用户 | `src/modules/user` | `/users` | `users`、`user_roles` | 5 |
| 角色 | `src/modules/role` | `/roles` | `roles`、`role_permissions`、`user_roles` | 6 |
| 权限 | `src/modules/permission` | `/permissions` | `permissions`、`role_permissions` | 5 |
| 模型供应商 | `src/modules/provider` | `/providers` | `model_providers` | 6 |
| 模型 | `src/modules/model` | `/models` | `models` | 5 |
| Prompt | `src/modules/prompt` | `/prompts` | `prompts`、`prompt_versions` | 7 |
| 知识库 | `src/modules/knowledge` | `/knowledge-bases` | `knowledge_bases`、`documents`、`segments` | 12 |
| 工具 | `src/modules/tool` | `/tools` | `tools` | 8 |
| Agent | `src/modules/agent` | `/agents` | `agents`、`agent_versions` | 9 |

> 以上为 11 个后端模块（`src/modules/` 下 11 个目录：auth、captcha、user、role、permission、provider、model、prompt、knowledge、tool、agent，与上表 11 行一一对应）。前端占位页面（对话日志、数据统计、API 密钥、审计日志、告警规则、系统配置）无后端模块，仅预留 6 个页面级权限码。

### 2.3 接口契约

- 成功/业务失败统一体：`{code: int, message: string, data: any}`。
- 分页响应 `data`：`{items, total, page, page_size}`；分页参数 `page`（≥1）、`page_size`（1~100）、`keyword`。
- 401：HTTP 401，`code=401`；403：HTTP 403，`code=403`；登录业务失败：HTTP 200，业务码 10001~10004。
- 路由命名：资源复数（`/agents`、`/knowledge-bases`），动作子路径（`/{id}/publish`、`/{id}/rollback`）。
- OpenAPI 文档默认 `/docs`、`/redoc`、`/openapi.json`，不在业务鉴权范围内。

### 2.4 安全架构

```mermaid
flowchart TD
    REQ[HTTP 请求] --> PUB{公开接口?}
    PUB -->|是| ROUTE[业务路由]
    PUB -->|否| TOKEN[解析 Bearer Token]
    TOKEN -->|缺失/无效/过期| E401[HTTP 401 code=401]
    TOKEN --> BL{Redis 黑名单?}
    BL -->|命中| E401
    BL -->|未命中| USER[查询用户 + roles/permissions]
    USER -->|不存在/禁用| E401
    USER --> SELF{自服务接口?}
    SELF -->|是| ROUTE
    SELF -->|否| SUPER{is_superuser?}
    SUPER -->|是| ROUTE
    SUPER -->|否| CODE{拥有 require_permission 权限码?}
    CODE -->|是| ROUTE
    CODE -->|否| E403[HTTP 403 code=403]
    ROUTE --> RESP[统一信封响应]
```

- 令牌载荷：`sub`（用户 ID 字符串）、`username`、`email`、`jti`、`iat`、`exp`；不写入权限码。
- 登出：`auth:blacklist:{jti}` 写入 Redis，TTL=剩余有效期；重复登出幂等。
- 权限变更即时生效：每次请求 DB 读取，无跨请求缓存。
- 超管：`is_superuser=true` 放行；`/auth/me` 返回数据库全部权限码。
- 权限目录单一数据源：`src/core/permission_catalog.py`，`init_data.py` 幂等同步。
- 异常：全局处理器输出统一信封，不泄露堆栈。
- 禁止删除自身账号、内置 `admin`/`operator` 角色与 69 个内置权限点。

## 三、前端架构

### 3.1 目录结构

| 路径 | 职责 |
|------|------|
| `app/src/App.tsx` | 路由表：`/login` + 受保护布局路由；各业务路由声明权限守卫 |
| `app/src/layouts/DashboardLayout.tsx` | 侧边栏（240px）、面包屑、用户菜单/退出登录 |
| `app/src/contexts/AuthContext.tsx` | 用户、权限 Set、加载态、`hasPermission`/`hasAllPermissions`/`hasAnyPermission`/`refresh`/`logout`（新增） |
| `app/src/components/AuthGuard.tsx`、`PermissionGuard.tsx`、`Forbidden.tsx` | 登录态守卫、权限路由守卫、403 展示（部分新增） |
| `app/src/services/api/client.ts` | 统一 fetch 封装、token 注入、401/403 处理 |
| `app/src/services/api/*.ts`、`mock/*.ts`、`types/*.ts` | 真实/Mock 服务与类型，契约一致 |
| `app/src/pages/**` | 按模块组织页面，按钮使用 `hasPermission` 控制显隐 |

### 3.2 前端数据流

1. 登录页提交 `{username, password, captcha_key, captcha_code}` → `POST /api/v1/auth/login` → 保存 `access_token`。
2. 调用 `GET /api/v1/auth/me` 获取用户、角色、权限码集合，存入 `AuthContext`（不持久化到 localStorage）。
3. 受保护区域挂载时：无 token → `/login`；有 token 则拉取 `/auth/me`，加载期间展示加载态。
4. 菜单按 `hasPermission` 过滤；路由经 `PermissionGuard`（支持 `hasAllPermissions`）；按钮按权限显隐。
5. 401 → 清除本地 token/用户信息并跳 `/login`；403 → 不登出，提示「无权限执行该操作」。
6. 退出登录 → `POST /api/v1/auth/logout`（忽略失败）→ 清理本地 → `/login`。

### 3.3 Mock 与真实模式

- `VITE_USE_MOCK` 仅在显式为 `'false'` 时关闭；`app/.env.local` 默认 `VITE_USE_MOCK=false`。
- Mock 模式 `getMe()` 返回 Mock 管理员（`is_superuser: true` 或含全部权限码）；`logout()` 仅清理本地。
- 页面按钮逻辑必须共用同一权限上下文，禁止两套渲染逻辑。
- `app/src/pages/model/Test.tsx` 的直接 `fetch` 必须改用 `tokenStorage.get()` 与 `API_BASE`，并遵循 401/403；后端本期不新增 `/chat/stream`。

## 四、部署与运行架构

| 组件 | 本地开发 | 可选 Docker | 说明 |
|------|----------|-------------|------|
| 前端 | `cd app && npm run dev`（Vite 5173） | 静态构建部署 | `VITE_API_BASE=http://localhost:8080/api/v1` |
| 后端 | `uvicorn src.main:app --port 8080 --reload` | 容器化 | CORS 放行 3000/5173 |
| 数据库 | `sqlite+aiosqlite:///./chenguang.db` | MySQL 8.4（3306） | `settings.DATABASE_URL` 切换 |
| 缓存 | fakeredis（内存） | Redis（6379） | 接口一致 |
| 对象存储 | MinIO 可选 | MinIO（9000/9001） | 上传失败不影响启动 |
| 一键启动 | `start.bat` | — | 必须 GBK + CRLF |

初始化流程：`bootstrap_db.py`（建库/迁移/损坏备份重建）→ `init_data.py`（幂等演示数据 + 权限目录同步）→ 启动后端。

## 五、计划书文档地图

| 计划书 | 覆盖范围 |
|--------|----------|
| `架构设计-plan.md` | 本文件：总体架构、技术栈、模块边界、安全架构、部署 |
| `UI设计-plan.md` | 设计系统、页面清单、原型文件规范、组件与交互、权限态视觉 |
| `数据库设计-plan.md` | 全局概念模型（类图）、全局物理模型（ER）、表清单与规范 |
| `RBAC核心模块-plan.md` | 权限目录、`require_permission`、约束与同步 |
| `认证模块-plan.md` | 登录、登出、`/auth/me`、JWT、黑名单、验证码 |
| `用户管理模块-plan.md` / `角色管理模块-plan.md` / `权限管理模块-plan.md` | 系统管理三模块 |
| `前端权限控制模块-plan.md` | AuthContext、菜单/路由/按钮控制、401/403、Mock |
| `Agent管理模块-plan.md` / `模型供应商模块-plan.md` / `模型管理模块-plan.md` / `Prompt管理模块-plan.md` / `知识库模块-plan.md` / `工具管理模块-plan.md` | 业务模块 |
| `工作台模块-plan.md` / `对话日志模块-plan.md` / `数据统计模块-plan.md` / `系统管理模块-plan.md` | 工作台与占位模块 |

## 六、架构实施任务

### Task 1: 后端基础设施对齐

**Files:** `src/core/{config,exceptions,deps,permission_catalog,permissions}.py`、`src/utils/jwt_utils.py`、`src/main.py`

- [ ] 核对 `src/main.py` 已注册 11 个模块路由和 `/health`。
- [ ] 按 `RBAC核心模块-plan.md`、`认证模块-plan.md` 添加权限目录、异常、依赖与鉴权路由。
- [ ] 核对 CORS 允许 `http://localhost:5173`、`http://localhost:3000` 与 `Authorization` 头。
- [ ] 验证 `/docs` 可访问且业务接口无 token 返回 401 统一信封。
- [ ] 提交架构基础设施变更。

### Task 2: 前端权限基础层

**Files:** `app/src/contexts/AuthContext.tsx`、`app/src/components/{AuthGuard,PermissionGuard,Forbidden}.tsx`、`app/src/services/api/client.ts`、`app/src/services/api/auth.ts`、`app/src/services/mock/auth.ts`、`app/src/App.tsx`、`app/src/layouts/DashboardLayout.tsx`

- [ ] 按 `前端权限控制模块-plan.md` 实现认证上下文与守卫。
- [ ] 按 `UI设计-plan.md` 中的 403 页面与登录态规范实现视觉。
- [ ] 运行 `cd app && npm run lint` 与 `npm run build`，两者通过。
- [ ] 提交前端权限基础层变更。

### Task 3: 模块计划执行顺序

- [ ] 第 1 批：`RBAC核心模块` → `认证模块` → `用户/角色/权限管理模块`。
- [ ] 第 2 批：`前端权限控制` → `UI设计`（静态原型校验）。
- [ ] 第 3 批：6 个业务模块（Agent、供应商、模型、Prompt、知识库、工具）接口鉴权与按钮控制。
- [ ] 第 4 批：工作台、对话日志、数据统计、系统管理占位模块。
- [ ] 每批完成后运行 `pytest`、`npm run lint`、`npm run build`。

## 七、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| A-01 | 架构形态 | 前端 SPA 与后端 API 独立运行、独立构建、HTTP/JSON 通信 |
| A-02 | 技术栈 | React 19 + TS + Vite；Python + FastAPI + SQLAlchemy + Pydantic |
| A-03 | 接口分级 | 公开/自服务/权限码三级，全部受保护接口无 token 返回 401 |
| A-04 | 权限闭环 | 后端 401/403/超管/即时生效 + 前端菜单/路由/按钮/403 全链路 |
| A-05 | 文档完整 | `docs/design/plans/` 下每个模块均有独立 `*-plan.md` |
| A-06 | 质量基线 | `pytest` 通过；`npm run build`、`npm run lint` 通过 |
