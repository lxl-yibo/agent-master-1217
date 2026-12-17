# 模型供应商模块实施计划（Provider）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为模型供应商模块（`/api/v1/providers/**`）接入细粒度权限码，并在前端供应商页面实现按钮级权限显隐与路由守卫。

**Architecture:** 复用现有 `src/modules/provider` 五件套与 `model_providers` 表；API 层通过 `require_permission` 声明 6 个权限点；Service 层业务逻辑（含连接测试）保持不变，`ProviderRead.model_count` 现状未计算（默认 0，按遗留项处理）；删除供应商时按外键策略级联删除其模型（Agent 的 `model_id` 置空），本地 SQLite 需开启 `PRAGMA foreign_keys=ON` 并在 Service 层显式处理关联数据；前端 `pages/model/Providers.tsx` 使用 `hasPermission` 控制按钮。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、pytest/pytest-asyncio、React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §4.3.2（Provider）、§4.3.3（供应商）、§4.3.3（前端联动说明）、§7

---

## Global Constraints

- 接口权限：`POST /providers` → `provider:create`；`GET /providers` → `provider:list`；`GET /providers/{provider_id}` → `provider:read`；`PUT /providers/{provider_id}` → `provider:update`；`DELETE /providers/{provider_id}` → `provider:delete`；`POST /providers/{provider_id}/test` → `provider:test`。
- 请求/成功响应结构（含 `model_count` 字段）与既有业务错误码不变。**现状核对**：`ProviderRead.model_count` 存在但 `ProviderService` 目前未计算（默认 0）；本模块计划保留该字段语义，是否在当前阶段补齐真实统计列为顺手修复/遗留项（不影响鉴权目标，测试按实际实现断言，不因该字段误判失败）。
- 前端路由 `/models/providers` → `provider:list`；模型创建页加载供应商下拉需 `provider:list`；模型编辑页需 `model:read` + `provider:list` + `model:update`。
- 前端按钮：新增 `provider:create`、编辑 `provider:update`、删除 `provider:delete`、测试连接 `provider:test`。
- 无权限按钮不渲染；403 不登出；401 跳登录。
- 不新增依赖；不新增/修改表字段。

## Review Focus

- 删除供应商时其下模型被删除、引用这些模型的 Agent 的 `model_id` 变为 NULL（外键策略 + SQLite `PRAGMA foreign_keys=ON` 必做兜底 + Service 显式处理）。
- `POST /providers/{id}/test` 在供应商无 API Key 或端点不可达时返回既有业务响应，不抛 500。
- 没有 `provider:list` 的用户进入模型创建页 → 403 页面（缺 `provider:list`）。
- 重复端点/名称的供应商创建按既有逻辑处理，不改变返回结构。
- 供应商列表响应中 `api_key` 不泄露明文（如现有响应已脱敏则保持；否则记录为遗留项）。

---

## 一、模块边界

| 类型 | 内容 |
|------|------|
| 上游依赖 | RBAC 核心模块（`require_permission`） |
| 下游依赖 | 模型管理模块（模型归属供应商）、Agent 配置（经模型间接关联）、前端 `pages/model/Providers.tsx`、`pages/model/Create.tsx` |
| 不负责 | 真实 LLM 调用、密钥加密改造（本期沿用现有字段） |

## 二、架构设计

### 2.1 接口清单

| 方法 | 路径 | 权限码 | 说明 |
|------|------|--------|------|
| POST | `/api/v1/providers` | `provider:create` | 创建供应商 |
| GET | `/api/v1/providers` | `provider:list` | 分页列表 |
| GET | `/api/v1/providers/{provider_id}` | `provider:read` | 详情 |
| PUT | `/api/v1/providers/{provider_id}` | `provider:update` | 更新 |
| DELETE | `/api/v1/providers/{provider_id}` | `provider:delete` | 删除（级联模型） |
| POST | `/api/v1/providers/{provider_id}/test` | `provider:test` | 连接测试 |

### 2.2 字段与枚举

- `type`：`openai` / `anthropic` / `aliyun` / `azure` / `local` / `custom`。
- `status`：`connected` / `disconnected` / `error`。
- 响应 Schema 包含 `model_count` 字段；现状 Service 未计算（默认 0），若需真实统计需在 Service 补齐（顺手修复/遗留项，不阻塞鉴权验收）。

## 三、UI 设计

页面：`app/src/pages/model/Providers.tsx`（原型 `docs/design/prototypes/providers.html`）。

| 区域 | 内容 | 权限/交互 |
|------|------|-----------|
| 页头 | 标题「模型供应商」、说明、新增按钮 | `provider:create` |
| 表格 | 名称、类型、状态徽标、端点、模型数、描述、操作 | 编辑 `provider:update`、测试连接 `provider:test`、删除 `provider:delete` |
| 新增/编辑弹窗 | 名称、类型下拉、端点、API Key（密码态、可留空编辑）、描述 | 保存按创建/更新权限 |
| 测试连接 | 点击后 loading、结果 Toast（成功/失败原因） | `provider:test` |
| 删除确认 | 提示将同时删除其下模型 | `provider:delete` |
| 状态 | 加载、空、失败重试 | 401/403 统一处理 |

## 四、数据库设计（模块视角）

```mermaid
erDiagram
    MODEL_PROVIDERS ||--o{ MODELS : provides
    MODELS |o--o{ AGENTS : selected_by
    MODEL_PROVIDERS {
        bigint id PK
        varchar(100) name
        varchar(50) type
        varchar(50) status
        varchar(500) endpoint
        text api_key
        varchar(500) description
        datetime created_at
        datetime updated_at
    }
    MODELS {
        bigint id PK
        bigint provider_id FK
        varchar(100) model_id UK
    }
    AGENTS {
        bigint id PK
        bigint model_id FK
    }
```

- `models.provider_id → model_providers.id`（`ondelete=CASCADE`）。
- `agents.model_id → models.id`（`ondelete=SET NULL`）；本地 SQLite 需通过 `PRAGMA foreign_keys=ON` + Service 显式处理保证生效。
- 删除供应商前可在 Service 层统计并提示影响模型数（沿用现有实现，不改变响应结构）。
- 不新增表/字段。

## 五、实施任务

### Task 1: 接口接入权限码

**Files:** Modify `src/modules/provider/api.py`; Test `test/test_provider_api_permissions.py`

- [ ] 按 §2.1 为 6 个接口添加 `require_permission`。
- [ ] 测试：无 token 全部 401；仅 `provider:list` 用户调用 `POST /providers`、`DELETE /providers/{id}`、`POST /providers/{id}/test` → 403；`GET /providers` → 200。
- [ ] 提交：`git add src/modules/provider/api.py test/test_provider_api_permissions.py`。

### Task 2: 业务回归测试与删除级联保障

**Files:** Modify `src/modules/provider/service.py`（如需显式清理）; Test `test/test_provider_regression.py`

- [ ] 按 `数据库设计-plan.md` Task 1 确保本地 SQLite 开启 `PRAGMA foreign_keys=ON`；并在 `delete_provider` 中显式处理关联数据（删除其下模型、置空引用这些模型的 `agents.model_id`），使 SQLite 与 MySQL 行为一致。
- [ ] 测试：创建 → 更新 → 列表返回结构不变（`model_count` 按当前实现断言，默认 0，若补齐统计则断言真实数量）→ 删除后其下模型被删除且 Agent `model_id` 为 NULL；连接测试返回结构不变；不存在的供应商 ID 返回既有错误。
- [ ] 运行 `pytest test/test_provider_regression.py -v`；若发现既有缺陷记录上报，不在本计划中改动无关业务逻辑。
- [ ] 提交：`git add src/modules/provider test/test_provider_regression.py`。

### Task 3: 前端供应商页权限控制

**Files:** Modify `app/src/pages/model/Providers.tsx`; Test `npm run lint`/`npm run build` + 手工

- [ ] 新增/编辑/删除/测试连接按钮按 `provider:create/update/delete/test` 用 `hasPermission` 渲染。
- [ ] 页面路由守卫 `/models/providers` 使用 `provider:list`（由 `App.tsx` 统一配置）。
- [ ] 手工验证：无写权限时仅列表可见；超管全部可用。
- [ ] 提交：`git add app/src/pages/model/Providers.tsx`。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| PROV-01 | 接口鉴权 | 6 个接口按映射表校验；无 token 全部 401 |
| PROV-02 | 无权限操作 | 仅 `provider:list` 用户写操作/测试 403 |
| PROV-03 | 业务回归 | 增删改查、连接测试行为不变；`model_count` 按现状/补齐后的实现断言 |
| PROV-04 | 级联 | 删除供应商后模型被删除、Agent `model_id` 置空 |
| PROV-05 | 前端 | 按钮按权限显隐；路由守卫生效；lint/build 通过 |
