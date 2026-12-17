# 工具管理模块实施计划（Tool）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为工具管理模块（`/api/v1/tools/**`）接入细粒度权限码（8 个），并在前端工具列表/创建/详情页实现按钮级权限显隐与路由守卫。

**Architecture:** 复用现有 `src/modules/tool` 五件套与 `tools` 表；API 层通过 `require_permission` 声明权限点；启用/禁用/测试工具的业务逻辑保持不变（测试返回 `ToolTestResponse`）；前端 `pages/tool/{List,Create,Detail}.tsx` 使用 `hasPermission` 控制按钮。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、pytest/pytest-asyncio、React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §4.3.2（Tool）、§4.3.3（工具）、§4.3.3（前端联动说明）、§4.5.3、§4.5.4

---

## Global Constraints

- 接口权限：`POST /tools` → `tool:create`；`GET /tools` → `tool:list`；`GET /tools/{tool_id}` → `tool:read`；`PUT /tools/{tool_id}` → `tool:update`；`DELETE /tools/{tool_id}` → `tool:delete`；`POST /tools/{tool_id}/enable` → `tool:enable`；`POST /tools/{tool_id}/disable` → `tool:disable`；`POST /tools/{tool_id}/test` → `tool:test`。
- 请求/成功响应结构与既有业务错误码不变；`tools.name` 唯一约束保持。
- 前端路由：`/tools` → `tool:list`；`/tools/create` → `tool:create`；`/tools/:id` → `tool:read`；不新增 `/tools/:id/edit` 路由（PRD §4.5.3 无该路由，工具更新接口仍按 `tool:update` 鉴权）。
- 前端按钮：注册 `tool:create`、启用 `tool:enable`、禁用 `tool:disable`、删除 `tool:delete`、测试工具 `tool:test`。
- 无权限按钮不渲染；403 不登出；401 跳登录。
- 不新增依赖；不新增/修改表字段。

## Review Focus

- 仅 `tool:list` 用户调用 `POST /tools/{id}/test` 或 `enable`/`disable` → 403，工具状态不变。
- 工具详情页缺少 `tool:test` 时测试面板按钮不渲染。
- 重复 `name` 注册工具 → 明确业务错误。
- 工具测试参数非法 JSON → 返回既有校验错误，不抛 500。
- 删除工具后与 Agent 配置中的 `toolIds` 仅存引用，无外键导致 500。

---

## 一、模块边界

| 类型 | 内容 |
|------|------|
| 上游依赖 | RBAC 核心模块（`require_permission`） |
| 下游依赖 | Agent 配置（`toolIds` 引用）、工作台（工具体验入口）、前端 `pages/tool/*` |
| 不负责 | 真实外部 HTTP 调用实现改造（沿用现有测试逻辑） |

## 二、架构设计

### 2.1 接口清单

| 方法 | 路径 | 权限码 | 说明 |
|------|------|--------|------|
| POST | `/api/v1/tools` | `tool:create` | 注册工具 |
| GET | `/api/v1/tools` | `tool:list` | 分页列表 |
| GET | `/api/v1/tools/{tool_id}` | `tool:read` | 详情 |
| PUT | `/api/v1/tools/{tool_id}` | `tool:update` | 更新 |
| DELETE | `/api/v1/tools/{tool_id}` | `tool:delete` | 删除 |
| POST | `/api/v1/tools/{tool_id}/enable` | `tool:enable` | 启用 |
| POST | `/api/v1/tools/{tool_id}/disable` | `tool:disable` | 禁用 |
| POST | `/api/v1/tools/{tool_id}/test` | `tool:test` | 测试工具 |

### 2.2 字段与枚举

- `type`：`builtin` / `http_api` / `custom_function`。
- `status`：`enabled` / `disabled` / `error`。
- JSON 字段：`config`（按类型不同）、`function_definition`（`FunctionDefinitionSchema`：名称/描述/参数等）。
- 统计字段：`call_count_7d`、`success_rate`（`Numeric(5,2)`）、`avg_latency`。

## 三、UI 设计

页面（原型见 `docs/design/prototypes/tools.html`、`tool-form.html`、`tool-detail.html`）：

| 页面 | 关键布局/字段 | 操作与权限 |
|------|---------------|------------|
| 列表 `pages/tool/List.tsx` | 统计卡；搜索/类型筛选；表格：名称、类型、状态、近7天调用、成功率、平均延迟、创建者、操作 | 注册 `tool:create`；启用 `tool:enable`；禁用 `tool:disable`；删除 `tool:delete` |
| 注册 `pages/tool/Create.tsx` | 表单：名称、描述、类型、配置（JSON 编辑器/按类型字段）、Function Calling 定义（JSON）、测试参数 | 保存 `tool:create` |
| 详情 `pages/tool/Detail.tsx` | 基本信息、配置只读视图、Function 定义、调用统计；测试面板（输入 JSON + 输出/延迟/错误） | 测试工具 `tool:test`；查看 `tool:read` |

- 状态徽标：enabled 绿、disabled 灰、error 红。
- JSON 编辑器做基本格式校验，非法 JSON 在提交前提示。

## 四、数据库设计（模块视角）

```mermaid
erDiagram
    TOOLS {
        bigint id PK
        varchar(200) name UK
        text description
        varchar(50) type
        varchar(50) status
        json config
        json function_definition
        int call_count_7d
        decimal_5_2 success_rate
        int avg_latency
        varchar(100) created_by
        datetime created_at
        datetime updated_at
    }
```

- `tools.name` 唯一。
- 无外键关联；Agent 配置中的 `toolIds` 为 JSON 引用，不建外键。
- 不新增表/字段。

## 五、实施任务

### Task 1: 接口接入权限码

**Files:** Modify `src/modules/tool/api.py`; Test `test/test_tool_api_permissions.py`

- [ ] 按 §2.1 为 8 个接口添加 `require_permission`。
- [ ] 测试：无 token 全部 401；仅 `tool:list` 用户调用 `POST /tools`、`PUT /tools/{id}`、`POST /tools/{id}/enable|disable|test`、`DELETE /tools/{id}` → 403；`GET /tools` → 200。
- [ ] 提交：`git add src/modules/tool/api.py test/test_tool_api_permissions.py`。

### Task 2: 业务回归测试

**Files:** Test `test/test_tool_regression.py`

- [ ] 测试：注册（重复 name 被拒）→ 更新 → 启用/禁用状态切换 → 测试返回 `ToolTestResponse` 结构 → 删除；不存在的工具 ID 返回既有错误。
- [ ] 运行 `pytest test/test_tool_regression.py -v`；既有缺陷记录上报。
- [ ] 提交：`git add test/test_tool_regression.py`。

### Task 3: 前端工具页面权限控制

**Files:** Modify `app/src/pages/tool/{List,Create,Detail}.tsx`; Test `npm run lint`/`npm run build` + 手工

- [ ] `List.tsx`：注册 `tool:create`、启用 `tool:enable`、禁用 `tool:disable`、删除 `tool:delete` 按钮按 `hasPermission` 渲染。
- [ ] `Create.tsx`：保存按钮 `tool:create`；本期不新增 `/tools/:id/edit` 路由与编辑模式（与 PRD §4.5.3 一致）；`PUT /tools/{id}` 接口仍按 `tool:update` 鉴权，前端编辑入口留待后续迭代。
- [ ] `Detail.tsx`：测试工具按钮 `tool:test`。
- [ ] 路由守卫按 §Global Constraints（`App.tsx` 统一配置）。
- [ ] 手工验证只读视角与超管视角；lint/build 通过。
- [ ] 提交：`git add app/src/pages/tool`。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| TOOL-01 | 接口鉴权 | 8 个接口按映射表校验；无 token 全部 401 |
| TOOL-02 | 无权限操作 | 仅 `tool:list` 用户写操作/测试 403 |
| TOOL-03 | 业务回归 | 注册/更新/启停/测试/删除行为不变 |
| TOOL-04 | 唯一性 | 重复 name 被拒 |
| TOOL-05 | 前端 | 按钮按权限显隐；路由守卫生效；lint/build 通过 |
