# 模型管理模块实施计划（Model）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为模型管理模块（`/api/v1/models/**`）接入细粒度权限码，并在前端模型列表/创建/编辑/测试页实现按钮级权限显隐与路由守卫。

**Architecture:** 复用现有 `src/modules/model` 五件套与 `models` 表；API 层通过 `require_permission` 声明 5 个权限点；`Model.provider` 关系 `lazy="selectin"` 保持；响应字段 `provider_name`、`capabilities` 由 Service 转换不变；前端模型创建/编辑页加载供应商下拉需要 `provider:list`。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、pytest/pytest-asyncio、React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §4.3.2（Model）、§4.3.3（模型）、§4.3.3（前端联动说明）、§4.5.4、§8.2

---

## Global Constraints

- 接口权限：`POST /models` → `model:create`；`GET /models` → `model:list`；`GET /models/{model_id}` → `model:read`；`PUT /models/{model_id}` → `model:update`；`DELETE /models/{model_id}` → `model:delete`。
- 请求/成功响应结构与既有业务错误码不变；`model_id` 唯一约束保持。
- 前端路由：`/models` → `model:list`；`/models/create` → `model:create` + `provider:list`；`/models/:id/edit` → `model:read` + `model:update` + `provider:list`；`/models/:id/test` → `model:read`；`/models/providers` → `provider:list`。
- 前端按钮：新建 `model:create`、删除 `model:delete`、创建页保存 `model:create`、编辑页保存 `model:update`。
- `pages/model/Test.tsx` 直接 `fetch` 必须改用 `tokenStorage.get()` 与 `API_BASE`，按 401/403 统一处理；本期后端不新增 `/chat/stream`。
- 不新增依赖；不新增/修改表字段。

## Review Focus

- 拥有 `model:create` 但无 `provider:list` 的用户访问 `/models/create` → 403 页面。
- 创建模型传入不存在的 `provider_id` → 既有错误返回，不产生脏数据。
- 删除模型后（Task 2 完成显式置空修复后）引用它的 Agent `model_id` 为 NULL，Agent 仍可查询；现状 `delete_model` 仅批量删除，需按 Task 2 补充显式置空与 `PRAGMA foreign_keys=ON` 兜底。
- `model_id` 重复创建 → 明确业务错误。
- 编辑页直接刷新（路由含动态段）→ 仍按多权限守卫判定。

---

## 一、模块边界

| 类型 | 内容 |
|------|------|
| 上游依赖 | RBAC 核心模块（`require_permission`）、模型供应商模块（`provider_id` 外键） |
| 下游依赖 | Agent 管理模块（`model_id`）、前端 `pages/model/{List,Create,Test}.tsx`、`pages/Dashboard.tsx`（模型数统计） |
| 不负责 | 供应商维护（供应商模块）、真实模型调用/流式对话 |

## 二、架构设计

### 2.1 接口清单

| 方法 | 路径 | 权限码 | 说明 |
|------|------|--------|------|
| POST | `/api/v1/models` | `model:create` | 添加模型 |
| GET | `/api/v1/models` | `model:list` | 分页列表（含 `provider_name`） |
| GET | `/api/v1/models/{model_id}` | `model:read` | 详情 |
| PUT | `/api/v1/models/{model_id}` | `model:update` | 更新 |
| DELETE | `/api/v1/models/{model_id}` | `model:delete` | 删除 |

### 2.2 字段与枚举

- `capabilities`：逗号分隔字符串（`function_call,vision,streaming`），Schema 转换为 `list[str]`。
- `status`：`available` / `unavailable` / `rate_limited`。
- 价格：`input_price`、`output_price`（`Numeric(10,6)`，每 1K tokens）、`currency`（默认 USD）。
- `is_default`：默认模型布尔标记。

## 三、UI 设计

页面（原型见 `docs/design/prototypes/models.html`、`model-form.html`、`model-test.html`）：

| 页面 | 关键布局/字段 | 操作与权限 |
|------|---------------|------------|
| 列表 `pages/model/List.tsx` | 统计卡；搜索/供应商筛选；表格：名称、模型标识、供应商、能力标签、上下文长度、价格、状态、默认标记、操作 | 新建 `model:create`；删除 `model:delete`；行点击进入编辑（路由需 `model:read` + `model:update`） |
| 创建/编辑 `pages/model/Create.tsx` | 表单：名称、模型标识、供应商下拉、能力标签、上下文长度、输入/输出价格、货币、默认标记、描述 | 保存：创建 `model:create` / 编辑 `model:update`；供应商下拉依赖 `provider:list` |
| 测试 `pages/model/Test.tsx` | 参数输入与对话结果区（占位，`/chat/stream` 后端未实现） | 查看 `model:read`；`fetch` 使用 `tokenStorage.get()` + `API_BASE`，401/403 统一处理 |

- 能力标签用徽标；默认模型用「默认」徽标；价格保留 6 位小数展示。
- 编辑页加载详情请求与供应商列表并行，失败可重试。

## 四、数据库设计（模块视角）

```mermaid
erDiagram
    MODEL_PROVIDERS ||--o{ MODELS : provides
    MODELS |o--o{ AGENTS : selected_by
    MODELS {
        bigint id PK
        varchar(100) name
        varchar(100) model_id UK
        bigint provider_id FK
        varchar(500) capabilities
        int context_length
        varchar(50) status
        decimal_10_6 input_price
        decimal_10_6 output_price
        varchar(10) currency
        bool is_default
        text description
        datetime created_at
        datetime updated_at
    }
```

- `models.provider_id → model_providers.id`（`ondelete=CASCADE`）。
- `models.model_id` 唯一。
- `agents.model_id → models.id`（`ondelete=SET NULL`）：删除模型后 Agent 的 `model_id` 置空；本地 SQLite 需通过 `PRAGMA foreign_keys=ON` + Service 显式处理保证生效。
- 不新增表/字段。

## 五、实施任务

### Task 1: 接口接入权限码

**Files:** Modify `src/modules/model/api.py`; Test `test/test_model_api_permissions.py`

- [ ] 按 §2.1 为 5 个接口添加 `require_permission`。
- [ ] 测试：无 token 全部 401；仅 `model:list` 用户调用 `POST /models`、`PUT /models/{id}`、`DELETE /models/{id}` → 403；`GET /models` → 200。
- [ ] 提交：`git add src/modules/model/api.py test/test_model_api_permissions.py`。

### Task 2: 业务回归测试与删除级联保障

**Files:** Modify `src/modules/model/service.py`（如需显式清理）; Test `test/test_model_regression.py`

- [ ] 按 `数据库设计-plan.md` Task 1 确保本地 SQLite 开启 `PRAGMA foreign_keys=ON`；并在 `delete_model` 中显式将引用该模型的 `agents.model_id` 置空，使 SQLite 与 MySQL 行为一致。
- [ ] 测试：创建（含供应商关联）→ 列表返回 `provider_name` 与能力数组 → 更新 → 删除后 Agent 引用置空（在 Task 2 显式置空实现完成后断言）；重复 `model_id` 创建返回已有错误；不存在的供应商 ID 返回既有错误。
- [ ] 运行 `pytest test/test_model_regression.py -v`；既有缺陷记录上报。
- [ ] 提交：`git add src/modules/model test/test_model_regression.py`。

### Task 3: 前端模型页权限控制

**Files:** Modify `app/src/pages/model/{List,Create,Test}.tsx`、`app/src/pages/Dashboard.tsx`（如需）; Test `npm run lint`/`npm run build` + 手工

- [ ] `List.tsx`：新建 `model:create`、删除 `model:delete` 按钮按 `hasPermission` 渲染；行点击编辑遵循路由守卫。
- [ ] `Create.tsx`：保存按钮创建模式 `model:create`、编辑模式 `model:update`。
- [ ] `Test.tsx`：直接 `fetch` 改为 `tokenStorage.get()`（key `access_token`）与 `API_BASE` 拼接；401 清理跳 `/login`、403 提示不登出。
- [ ] 路由守卫按 §Global Constraints 配置（`App.tsx` 统一处理）。
- [ ] 手工验证：缺 `provider:list` 访问 `/models/create` 显示 403；只读用户列表无写按钮。
- [ ] 提交：`git add app/src/pages/model`。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| MODEL-01 | 接口鉴权 | 5 个接口按映射表校验；无 token 全部 401 |
| MODEL-02 | 无权限操作 | 仅 `model:list` 用户写操作 403 |
| MODEL-03 | 业务回归 | 增删改查、`provider_name`/能力转换、唯一约束行为不变 |
| MODEL-04 | 级联（修复后） | 删除模型后 Agent `model_id` 为 NULL（Task 2 显式置空） |
| MODEL-05 | 前端路由与按钮 | 多权限路由正确守卫；按钮按权限显隐 |
| MODEL-06 | 测试页鉴权适配 | `Test.tsx` 请求携带 Bearer token、401/403 统一处理；lint/build 通过 |
