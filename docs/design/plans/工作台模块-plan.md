# 工作台模块实施计划（Dashboard）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 明确工作台页面（`/`）的信息架构、快捷入口权限控制与数据来源，使工作台成为登录后的统一入口并符合 RBAC 权限体系。

**Architecture:** 前端 `app/src/pages/Dashboard.tsx` 为纯展示页；统计卡与最近 Agent 列表优先复用现有列表接口（`/agents`、`/models` 等）或现有前端 dashboard service；快捷新建入口按对应模块创建权限显隐；不新增后端接口、不新增数据表。

**Tech Stack:** React 19 + TypeScript + Vite、Tailwind CSS、现有 `services/api/*` 与 `services/mock/*`、`useAuth()`。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §4.5.2、§4.5.3、§4.5.4（工作台快捷新建入口）

---

## Global Constraints

- 工作台路由 `/` 仅需登录即可访问；不设独立权限码。
- 快捷入口权限：新建 Agent → `agent:create`；新建 Prompt → `prompt:create`；创建知识库 → `knowledge:create`；注册工具 → `tool:create`；无权限入口不渲染。
- 统计/列表数据来自既有接口或 Mock；无权限用户不应因工作台加载数据而触发 403（按已有权限调用；如有 403 则局部降级展示而非整页报错）。
- 不新增后端接口、不新增表字段、不新增依赖。
- 视觉规范见 `UI设计-plan.md` §4.2；401 跳登录，403 提示不登出。

## Review Focus

- 只读用户登录进入工作台 → 不显示任何创建快捷入口，统计卡/列表正常展示。
- 无 `agent:list` 权限的用户 → 最近 Agent 区块展示无权限/隐藏，而不是整页 403 报错。
- 刷新工作台时 `/auth/me` 尚未完成 → 显示加载态，不闪现无权限入口。
- 统计接口失败 → 展示占位或 0，不影响页面其他区块。
- 超管登录 → 全部快捷入口与区块可见。

---

## 一、模块边界

| 类型 | 内容 |
|------|------|
| 上游依赖 | RBAC 核心模块（权限码）、前端权限控制（`useAuth`）、Agent/模型/Prompt/知识库/工具服务 |
| 下游依赖 | 各业务模块列表/创建路由 |
| 不负责 | 新增统计分析后端接口、真实实时监控数据 |

## 二、架构设计

### 2.1 页面区块与数据来源

| 区块 | 内容 | 数据来源 | 权限 |
|------|------|----------|------|
| 欢迎区 | 欢迎语 + 当前用户名 | `useAuth().user` | 登录即可 |
| 统计卡 | Agent 总数、今日调用、成功率、模型数 | 真实模式：仅使用已有接口数据聚合（Agent 数取 `GET /agents` 分页 `total`（需 `agent:list`），模型数取 `GET /models` 分页 `total`（需 `model:list`），无权限或不统计的项展示 `—`），**不调用后端不存在的 `/dashboard/*` 接口**；Mock 模式使用 `services/mock/dashboard.ts` | 登录即可（各数据项按对应 list 权限加载） |
| 快捷入口 | 新建 Agent / 新建 Prompt / 创建知识库 / 注册工具 | 无（跳转路由） | 对应 `*:create` 权限 |
| 最近 Agent | 名称、类型、状态、成功率、调用次数、更新时间 | `GET /agents` 分页（需 `agent:list`） | `agent:list`；无权限时隐藏区块或展示无权限占位 |
| 快捷入口卡片 | 常用模块入口 | 路由表 + 菜单权限 | `hasPermission` |

### 2.2 权限流程

```mermaid
flowchart TD
    L[进入 /] --> A[AuthProvider 加载 /auth/me]
    A -->|loading| S[骨架屏]
    A -->|loaded| P[渲染工作台]
    P --> Q{hasPermission agent:create 等}
    Q -->|是| B[渲染对应快捷入口]
    Q -->|否| H[隐藏入口]
    P --> R{hasPermission agent:list?}
    R -->|是| T[展示最近 Agent]
    R -->|否| X[隐藏/占位 无权限]
```

## 三、UI 设计

页面：`app/src/pages/Dashboard.tsx`；原型 `docs/design/prototypes/dashboard.html`；视觉参考 `docs/ui/v1_dashboard.html`。

- 页头：标题「工作台」+ 欢迎语。
- 统计卡：4 列（≥1280px），每卡标题/主数值/说明/图标；数值为 0 或加载失败时有占位。
- 快捷入口区：卡片按钮（图标 + 标题 + 描述），按权限显示；空时隐藏整区。
- 最近 Agent 表格：列同 Agent 列表精简版；首屏最多 5~8 行；「查看全部」跳 `/agents`（需 `agent:list`）。
- 状态：加载骨架、接口失败局部提示、空列表占位。

## 四、数据库设计

工作台不拥有数据表；读取 `agents`、`models`、`knowledge_bases`、`tools` 等既有表（经现有接口）。详见 `数据库设计-plan.md`。

## 五、实施任务

### Task 1: 接入权限上下文与快捷入口过滤

**Files:** Modify `app/src/pages/Dashboard.tsx`; Test `npm run lint`/`npm run build` + 手工

- [ ] 使用 `useAuth()` 读取 `user` 与 `hasPermission`。
- [ ] 快捷入口配置增加权限字段，按 `hasPermission` 过滤渲染。
- [ ] 最近 Agent 区块在无 `agent:list` 时隐藏；接口返回 403 时局部降级展示。
- [ ] 加载态使用骨架屏，不渲染受保护内容。
- [ ] 提交：`git add app/src/pages/Dashboard.tsx`。

### Task 2: 统计与列表数据降级

**Files:** Modify `app/src/services/dashboard.ts`、`app/src/services/api/dashboard.ts`（如需）、`app/src/pages/Dashboard.tsx`; Test 手工

- [ ] 真实模式不调用不存在的 `/dashboard/*` 接口；统计卡改用 `GET /agents`、`GET /models` 分页 `total` 等已有数据聚合（按对应 list 权限调用），无法获取的指标（今日调用、成功率等）展示 `—` 或 0。
- [ ] Mock 模式继续使用 `services/mock/dashboard.ts` 演示数据。
- [ ] 最近 Agent 复用 `/agents` 接口时按分页参数读取；无权限不调用。
- [ ] 提交：`git add app/src/services app/src/pages/Dashboard.tsx`。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| DASH-01 | 访问权限 | 登录即可访问 `/`，无需权限码 |
| DASH-02 | 快捷入口 | 仅显示用户具备创建权限的入口 |
| DASH-03 | 最近 Agent | 无 `agent:list` 时隐藏；有权限时正常加载 |
| DASH-04 | 异常降级 | 局部接口失败不影响整页 |
| DASH-05 | 质量 | lint/build 通过 |
