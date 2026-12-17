# 系统管理模块实施计划（System）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 明确系统管理模块中用户/角色/权限（已有独立计划）与 API 密钥、审计日志、告警规则、系统配置（前端占位）的页面设计、菜单/路由权限与实施边界。

**Architecture:** 系统管理作为侧边栏父级分组，子项为 7 个页面；用户/角色/权限三页在本期完成接口鉴权与按钮权限闭环（详见各自模块计划）；API 密钥、审计日志、告警规则、系统配置本期仅前端占位，分别由 `api_key:list`、`audit:list`、`alert:list`、`system_setting:read` 控制菜单与路由，不新增后端接口与数据表。

**Tech Stack:** React 19 + TypeScript + Vite、Tailwind CSS、现有 `pages/system/*` 与 Mock 服务；后续规划 FastAPI + SQLAlchemy。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §2.2、§4.3.2（页面级权限）、§4.5.2、§4.5.3、§4.5.4、§9 R-03

---

## Global Constraints

- 系统管理父级分组：任一子项可见即显示；全部子项不可见则隐藏整个分组（`hasAnyPermission`）。
- 子项权限：用户管理 `user:list`；角色管理 `role:list`；权限管理 `permission:list`；API 密钥 `api_key:list`；审计日志 `audit:list`；告警规则 `alert:list`；系统配置 `system_setting:read`。
- 用户/角色/权限三页的接口与按钮权限分别见 `用户管理模块-plan.md`、`角色管理模块-plan.md`、`权限管理模块-plan.md`。
- 占位页面（API 密钥/审计日志/告警规则/系统配置）本期不新增后端接口、数据表、细粒度操作权限；真实模式无接口时不崩溃，展示空态/占位。
- 视觉规范见 `UI设计-plan.md` §4.10；401 跳登录、403 提示不登出。
- 不新增依赖。

## Review Focus

- 仅有 `api_key:list` 的用户 → 系统管理分组显示且只显示「API密钥」子项；其它子项隐藏。
- 完全没有系统管理子项权限的用户 → 系统管理父级分组整体隐藏；直接访问 `/system/users` 等显示 403。
- 占位页面在真实模式（后端无接口）→ 展示占位说明，不持续报错。
- 超管 → 7 个子项全部可见且可访问。
- 角色分配权限弹窗与用户分配角色弹窗的依赖权限（`permission:list`、`role:list`+`user:read`）缺失时入口不显示。

---

## 一、模块边界

| 类型 | 内容 |
|------|------|
| 上游依赖 | RBAC 核心模块、前端权限控制模块、用户/角色/权限管理模块 |
| 下游依赖 | 前端 `pages/system/*`、`layouts/DashboardLayout.tsx`、`App.tsx` |
| 不负责 | API 密钥/审计日志/告警规则/系统配置的后端实现；动态菜单/按钮配置后台 |

## 二、架构设计

### 2.1 页面与路由

| 子项 | 路由 | 页面 | 权限 | 本期范围 |
|------|------|------|------|----------|
| 用户管理 | `/system/users` | `pages/system/Users.tsx` | `user:list` | 完整（用户模块计划） |
| 角色管理 | `/system/roles` | `pages/system/Roles.tsx` | `role:list` | 完整（角色模块计划） |
| 权限管理 | `/system/permissions` | `pages/system/Permissions.tsx` | `permission:list` | 完整（权限模块计划） |
| API密钥 | `/system/api-keys` | `pages/system/ApiKeys.tsx` | `api_key:list` | 前端占位 |
| 审计日志 | `/system/audit` | `pages/system/Audit.tsx` | `audit:list` | 前端占位 |
| 告警规则 | `/system/alerts` | `pages/system/Alerts.tsx` | `alert:list` | 前端占位 |
| 系统配置 | `/system/settings` | `pages/system/Settings.tsx` | `system_setting:read` | 前端占位 |

### 2.2 菜单分组逻辑

```mermaid
flowchart TD
    S[系统管理分组] --> CHK{任一子项 hasPermission?}
    CHK -->|否| HIDE[隐藏整个分组]
    CHK -->|是| SHOW[显示分组]
    SHOW --> U[用户管理 user:list]
    SHOW --> R[角色管理 role:list]
    SHOW --> P[权限管理 permission:list]
    SHOW --> K[API密钥 api_key:list]
    SHOW --> A[审计日志 audit:list]
    SHOW --> AL[告警规则 alert:list]
    SHOW --> ST[系统配置 system_setting:read]
```

### 2.3 占位页面数据策略

- Mock 模式使用 `services/mock/system.ts` 演示数据；真实模式无后端接口时展示空态说明「功能即将上线」，不发起不存在的请求。
- 后续实现对应后端模块时，按同一权限规范补充接口级校验；本期不创建额外权限点。

## 三、UI 设计

原型：`docs/design/prototypes/system-*.html`；视觉参考 `docs/ui/v9_system.html`。

### 3.1 用户/角色/权限页

详见各模块计划（`用户管理模块-plan.md` 等）与 `UI设计-plan.md` §4.10。

### 3.2 API 密钥 `/system/api-keys`

- 页头：标题、说明、创建密钥按钮（本期占位，按钮可隐藏或提示未开放）。
- 表格：名称、密钥前缀（打码，如 `sk-****1234`）、权限范围、状态徽标、创建时间。
- 创建弹窗（占位）：名称、权限范围多选、过期时间；提交禁用或提示未开放。
- 空态：「暂无 API 密钥」。

### 3.3 审计日志 `/system/audit`

- 过滤栏：时间范围、操作人、动作类型。
- 表格：时间、操作人、动作、资源、结果（成功/失败徽标）、IP。
- 空态：「暂无审计日志」。

### 3.4 告警规则 `/system/alerts`

- 顶部活跃告警列表/卡片（级别红/黄）。
- 表格：规则名称、监控指标、阈值、级别、启用状态、通知方式、操作（占位）。
- 空态：「暂无告警规则」。

### 3.5 系统配置 `/system/settings`

- 分区卡片/表单：基础设置（站点名称、语言等占位）、安全策略（占位）、通知设置（占位）；本期只读或禁用态。
- 空态/占位说明。

## 四、数据库设计

- 用户/角色/权限页使用 `users`、`roles`、`permissions`、`user_roles`、`role_permissions`（见各自计划与 `数据库设计-plan.md`）。
- API 密钥/审计日志/告警规则/系统配置本期**不新增数据表**；后续实现时另行设计（如 `api_keys`、`audit_logs`、`alert_rules`、`system_settings`），需评审后再建表。

## 五、实施任务

### Task 1: 菜单分组与路由守卫

**Files:** Modify `app/src/layouts/DashboardLayout.tsx`、`app/src/App.tsx`; Test `npm run lint`/`npm run build` + 手工

- [ ] 系统管理菜单配置 7 个子项及对应权限；父级使用 `hasAnyPermission` 判断显隐。
- [ ] 为 7 条路由包裹 `PermissionGuard`（权限见 §2.1）。
- [ ] 手工验证：仅 `api_key:list` 用户分组显示且仅「API密钥」可见；无系统权限用户分组隐藏且直接访问 403。
- [ ] 提交：`git add app/src/layouts/DashboardLayout.tsx app/src/App.tsx`。

### Task 2: 占位页面真实模式适配

**Files:** Modify `app/src/pages/system/{ApiKeys,Audit,Alerts,Settings}.tsx`; Test 手工

- [ ] 真实模式无接口时不请求不存在的 URL，展示占位/空态。
- [ ] Mock 模式正常展示演示数据；表格/状态徽标/空态风格统一。
- [ ] 检查 1280px 下布局无横向溢出。
- [ ] 提交：`git add app/src/pages/system`。

### Task 3: 用户/角色/权限页与系统分组联调

**Files:** 依 `用户管理模块-plan.md`、`角色管理模块-plan.md`、`权限管理模块-plan.md`; Test 手工

- [ ] 验证三个页面按钮权限、弹窗依赖权限与系统分组的联动。
- [ ] 验证超管全部可见可用。
- [ ] 提交联调修改（如有）。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| SYS-01 | 分组显隐 | 任一子项可见才显示系统管理分组 |
| SYS-02 | 子项权限 | 7 个子项按权限分别控制菜单与路由 |
| SYS-03 | 占位页面 | 4 个占位页可访问，真实模式不报错，展示空态 |
| SYS-04 | 三个完整页面 | 用户/角色/权限页符合各自计划验收 |
| SYS-05 | 范围控制 | 占位模块不新增后端接口、数据表、额外权限点 |
| SYS-06 | 质量 | lint/build 通过 |
