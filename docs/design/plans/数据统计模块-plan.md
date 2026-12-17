# 数据统计模块实施计划（Analytics）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 明确数据统计模块（`/analytics`、`/analytics/costs`、`/analytics/evaluation`）的本期范围、页面设计、页面级权限与数据来源，确保仅通过 `analytics:view` 控制菜单与路由。

**Architecture:** 本期为前端占位模块：页面位于 `app/src/pages/analytics/*`，数据来自 Mock 或前端占位；菜单与三条路由由 `analytics:view` 页面级权限控制；不新增后端接口、不新增数据库表；后续接入真实统计时再补充后端聚合/查询设计。

**Tech Stack:** React 19 + TypeScript + Vite、Tailwind CSS、现有 mock/服务类型（`services/mock/analytics.ts`、`services/types/analytics.ts`）；后续规划 FastAPI + SQLAlchemy。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §2.2、§4.3.2（页面级权限）、§4.5.1~§4.5.4、§9 R-03

---

## Global Constraints

- 本期仅页面级权限：`analytics:view` 控制菜单「数据统计」与路由 `/analytics`、`/analytics/costs`、`/analytics/evaluation`；不新增后端接口、数据表、细粒度操作权限。
- 页面数据来自 Mock（`VITE_USE_MOCK=true`）或占位；真实模式无接口时展示空态，不整页报错。
- 无操作按钮权限控制（PRD §4.5.4 说明）。
- 视觉规范见 `UI设计-plan.md` §4.9；401 跳登录，403 提示不登出。
- 不新增依赖。

## Review Focus

- 无 `analytics:view` 用户 → 菜单隐藏，直接访问任一路由显示 403 页面。
- 有权限用户进入 `/analytics/costs` / `/analytics/evaluation` → 页面正常，子路由同样受 `analytics:view` 保护。
- 真实模式无后端接口 → 页面展示占位/空态而非持续 404 报错。
- 图表/表格数值为 0 或缺失 → 展示占位符，不出现 `NaN`/空白异常。

---

## 一、模块边界

| 类型 | 内容 |
|------|------|
| 上游依赖 | 前端权限控制模块（`analytics:view`）、Mock 数据/类型 |
| 下游依赖 | 无（本期占位）；后续数据统计后端 |
| 不负责 | 用量/费用/评估的真实聚合计算、数据仓库、报表导出 |

## 二、架构设计

### 2.1 页面与路由

| 路由 | 页面 | 内容 | 权限 |
|------|------|------|------|
| `/analytics` | `app/src/pages/analytics/Usage.tsx` | 用量统计：统计卡、按 Agent 统计表、按模型统计表、趋势图占位 | `analytics:view` |
| `/analytics/costs` | `app/src/pages/analytics/Costs.tsx` | 费用分析：总费用、按供应商/模型费用表、成本趋势 | `analytics:view` |
| `/analytics/evaluation` | `app/src/pages/analytics/Evaluation.tsx` | 效果评估：评估任务列表、指标卡、对比表 | `analytics:view` |

- 菜单「数据统计」仅在 `hasPermission('analytics:view')` 时显示。
- `App.tsx` 为三条路由包裹 `PermissionGuard`，`permissions: ['analytics:view']`。

### 2.2 数据来源策略

| 模式 | 行为 |
|------|------|
| Mock | 使用 `services/mock/analytics.ts` 演示数据 |
| 真实模式 | 无后端统计接口；展示空态/占位，不发起不存在的请求 |

### 2.3 后续扩展预留（非本期）

- 后续建议接口：`GET /api/v1/analytics/usage`、`GET /api/v1/analytics/costs`、`GET /api/v1/analytics/evaluations`（均为只读查询，权限码可沿用 `analytics:view` 或新增 `analytics:costs`/`analytics:evaluation`，届时评审）。
- 后续数据来源可能为 `agents.call_count_7d/success_rate`、`models.*_price` 等现有字段或独立统计表，本期不建表。

## 三、UI 设计

页面原型：`docs/design/prototypes/analytics-usage.html`、`analytics-costs.html`、`analytics-evaluation.html`；视觉参考 `docs/ui/v8_analytics.html`。

| 页面 | 布局与字段 |
|------|-----------|
| 用量 `/analytics` | 统计卡（总调用、总 Token、平均延迟、成功率）；「按 Agent 统计」表（Agent、调用次数、Token、成功率、平均延迟）；「按模型统计」表（模型、调用次数、Token、费用）；趋势图占位（按日） |
| 费用 `/analytics/costs` | 总费用卡、月度趋势占位；按供应商费用表、按模型费用表；货币单位与价格显示 |
| 效果评估 `/analytics/evaluation` | 评估任务列表（名称、Agent、数据集、状态、时间）；指标卡（准确率、相关性、满意度）；对比表 |

- 图表区域使用占位卡片/空态（本期不引入图表库依赖，遵循「不新增依赖」）。
- 表格空数据展示「暂无统计数据」。
- 数值格式化：Token 千分位；费用保留 2 位小数并带货币符号。

## 四、数据库设计

本期**不新增数据表**，不修改现有表结构。统计所需字段未来可从 `agents`（`call_count_7d`、`success_rate`）、`models`（`input_price`、`output_price`、`currency`）、`tools`（`call_count_7d`、`success_rate`、`avg_latency`）聚合；真实统计表设计留待后续需求评审。

## 五、实施任务

### Task 1: 路由与菜单权限接入

**Files:** Modify `app/src/App.tsx`、`app/src/layouts/DashboardLayout.tsx`; Test `npm run lint`/`npm run build` + 手工

- [ ] `/analytics`、`/analytics/costs`、`/analytics/evaluation` 包裹 `PermissionGuard`，权限 `['analytics:view']`。
- [ ] 菜单「数据统计」增加 `permission: 'analytics:view'`。
- [ ] 手工验证：无权限菜单隐藏、直接访问 403；超管可访问三条路由。
- [ ] 提交：`git add app/src/App.tsx app/src/layouts/DashboardLayout.tsx`。

### Task 2: 真实模式占位与数据格式化

**Files:** Modify `app/src/pages/analytics/{Usage,Costs,Evaluation}.tsx`; Test 手工

- [ ] 真实模式无接口时不请求不存在的 URL，展示空态说明。
- [ ] Mock 模式展示演示数据；空数据展示占位，不出现 `NaN`。
- [ ] 长表格横向滚动，窄屏（1280px）布局正常。
- [ ] 提交：`git add app/src/pages/analytics`。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| ANA-01 | 菜单权限 | 仅 `analytics:view` 用户可见「数据统计」 |
| ANA-02 | 路由权限 | 三条路由均受守卫保护，无权限显示 403 |
| ANA-03 | 页面 | 用量/费用/评估三页可访问；Mock 模式有演示数据 |
| ANA-04 | 真实模式 | 无后端接口时不报错，展示空态 |
| ANA-05 | 范围控制 | 不新增后端接口、数据表、额外权限点；不新增图表库依赖 |
