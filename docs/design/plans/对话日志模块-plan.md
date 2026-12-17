# 对话日志模块实施计划（Conversation）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 明确对话日志模块（`/conversations`、`/conversations/:id`）的本期范围、页面设计、页面级权限与数据来源，确保仅通过 `conversation:list` 控制菜单与路由，后端接口与数据表本期不实现。

**Architecture:** 本期为前端占位模块：页面与 Mock 数据已存在于 `app/src/pages/conversation/*`、`app/src/services/mock/conversation.ts`；路由与菜单由 `conversation:list` 页面级权限控制；不新增后端模块、不新增数据库表；后续实现后端时再补充 `conversation:*` 接口级权限与持久化设计。

**Tech Stack:** React 19 + TypeScript + Vite、Tailwind CSS、现有 mock service；后续规划 FastAPI + SQLAlchemy。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §2.2（本期不包含未实现模块后端接口）、§4.3.2（页面级权限）、§4.5.1~§4.5.4、§9 R-03

---

## Global Constraints

- 本期仅页面级权限：`conversation:list` 控制菜单（`/conversations`）与路由（`/conversations`、`/conversations/:id`）；不新增后端接口、数据表、`conversation:read` 等权限点。
- 页面数据来自 Mock（`VITE_USE_MOCK=true`）或前端占位数据；真实模式不得因后端无接口导致整页崩溃，需展示友好空态/占位。
- 操作按钮本期不做操作级权限控制（PRD §4.5.4 说明）。
- 视觉规范见 `UI设计-plan.md` §4.8；401 跳登录、403 提示不登出。
- 不新增依赖；不编写实现代码，仅按计划执行。

## Review Focus

- 无 `conversation:list` 的用户 → 菜单不显示「对话日志」，直接访问 `/conversations` 显示 403 页面。
- 超管或拥有权限用户 → 菜单与列表/详情页可访问；真实后端无接口时不出现未捕获异常。
- 对话详情路由 `:id` 不存在 → 展示空态/返回列表，不白屏。
- 长消息内容 → 时间线内换行/滚动，不撑破布局。

---

## 一、模块边界

| 类型 | 内容 |
|------|------|
| 上游依赖 | 前端权限控制模块（`conversation:list` 权限码）、前端 Mock 服务 |
| 下游依赖 | 无（本期终点为占位页面）；后续接入对话后端模块 |
| 不负责 | 会话存储、消息持久化、对话详情接口、后端检索与统计 |

## 二、架构设计

### 2.1 页面与路由

| 路由 | 页面 | 权限 |
|------|------|------|
| `/conversations` | `app/src/pages/conversation/List.tsx` | `conversation:list` |
| `/conversations/:id` | `app/src/pages/conversation/Detail.tsx` | `conversation:list` |

- 菜单项「对话日志」仅在 `hasPermission('conversation:list')` 时显示。
- `App.tsx` 为上述路由包裹 `PermissionGuard`。

### 2.2 数据来源策略

| 模式 | 行为 |
|------|------|
| Mock（`VITE_USE_MOCK=true`） | 使用 `services/mock/conversation.ts` 与 `services/mock/data/conversations.ts` 演示数据 |
| 真实模式 | 当前无后端 `/conversations` 接口；页面展示占位/空态，不发起必然失败的请求 |

### 2.3 后续扩展预留（非本期）

- 权限编码预留 `conversation` 模块命名空间（`conversation:list`、`conversation:read` 等），本期**不创建**新权限点。
- 后续新增数据表建议：会话表（`conversations`：id、user_id、agent_id、title、status、started_at、duration_ms 等）与消息表（`messages`：id、conversation_id、role、content、token_count、latency_ms、created_at 等），届时另立数据库设计计划并评审。

## 三、UI 设计

页面：`app/src/pages/conversation/{List,Detail}.tsx`；原型 `docs/design/prototypes/conversations.html`、`conversation-detail.html`；视觉参考 `docs/ui/v7_conversations.html`。

| 页面 | 布局与字段 | 状态/交互 |
|------|-----------|-----------|
| 列表 `/conversations` | 统计卡（会话总数、今日会话、平均轮次、满意率）；搜索/时间范围/Agent 筛选；表格：会话 ID、用户、Agent、轮次、耗时、状态、开始时间 | 行点击进详情；加载/空/失败/403；分页 |
| 详情 `/conversations/:id` | 顶部会话信息（用户、Agent、开始时间、总耗时）；消息时间线（用户/助手消息、Token、延迟）；右侧工具调用/元数据侧栏 | 返回列表；消息长文本换行；缺失会话展示空态 |

- 状态徽标：正常绿、异常红、进行中黄。
- 列表空态文案「暂无对话记录」；真实模式无接口时同样展示空态并说明「对话日志功能即将上线」。

## 四、数据库设计

本期**不新增数据表**。现有 `agents`、`users` 为后续会话表的潜在关联对象（见 §2.3 预留设计），不修改现有表结构。详见 `数据库设计-plan.md`。

## 五、实施任务

### Task 1: 路由与菜单权限接入

**Files:** Modify `app/src/App.tsx`、`app/src/layouts/DashboardLayout.tsx`; Test `npm run lint`/`npm run build` + 手工

- [ ] 为 `/conversations` 与 `/conversations/:id` 包裹 `PermissionGuard`，权限为 `['conversation:list']`。
- [ ] 菜单配置为「对话日志」增加 `permission: 'conversation:list'`。
- [ ] 手工验证：无权限用户菜单隐藏、直接访问 403；超管显示并可访问。
- [ ] 提交：`git add app/src/App.tsx app/src/layouts/DashboardLayout.tsx`。

### Task 2: 页面真实模式占位与异常处理

**Files:** Modify `app/src/pages/conversation/{List,Detail}.tsx`、`app/src/services/conversation.ts`; Test 手工

- [ ] 真实模式下不请求不存在的后端接口；展示空态/占位说明。
- [ ] Mock 模式下展示演示数据；列表分页、筛选可用。
- [ ] 详情页缺失 ID 展示空态并可返回列表。
- [ ] 检查长文本与窄屏（≥1280px）布局。
- [ ] 提交：`git add app/src/pages/conversation app/src/services/conversation.ts`。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| CONV-01 | 菜单权限 | 仅 `conversation:list` 用户可见「对话日志」 |
| CONV-02 | 路由权限 | 无权限直接访问 `/conversations` 显示 403 页面 |
| CONV-03 | 页面可用 | 列表/详情在 Mock 模式正常展示；超管可访问 |
| CONV-04 | 真实模式 | 无后端接口时不崩溃，展示空态/占位 |
| CONV-05 | 范围控制 | 不新增后端接口、数据表、额外权限点 |
