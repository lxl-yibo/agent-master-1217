# Agent 管理模块实施计划（Agent）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 Agent 管理模块（`/api/v1/agents/**`）接入细粒度权限码，并在前端 Agent 列表/创建/详情/版本页实现按钮级权限显隐与路由守卫。

**Architecture:** 复用现有 `src/modules/agent` 五件套与 `agents`、`agent_versions` 表；API 层通过 `require_permission` 声明权限（共 9 个权限点）；Service 层业务逻辑保持不变（启动/停止/发布/回滚/版本快照）；前端页面使用 `useAuth().hasPermission` 控制操作按钮，路由守卫按 `前端权限控制模块-plan.md` 配置。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、pytest/pytest-asyncio、React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §4.3.2（Agent）、§4.3.3（Agent）、§4.5.3、§4.5.4、§7.1/§7.2

---

## Global Constraints

- 接口权限：`POST /agents` → `agent:create`；`GET /agents` → `agent:list`；`GET /agents/{agent_id}` → `agent:read`；`PUT /agents/{agent_id}` → `agent:update`；`DELETE /agents/{agent_id}` → `agent:delete`；`POST /agents/{agent_id}/start` → `agent:start`；`POST /agents/{agent_id}/stop` → `agent:stop`；`POST /agents/{agent_id}/publish` → `agent:publish`；`GET /agents/{agent_id}/versions` → `agent:read`；`POST /agents/{agent_id}/rollback` → `agent:rollback`。
- 请求/成功响应结构、版本语义化（`v1.0`）、发布快照逻辑保持不变。
- 前端路由：`/agents` → `agent:list`；`/agents/create` → `agent:create`；`/agents/:id`、`/agents/:id/test`、`/agents/:id/versions`、`/agents/:id/monitor` → `agent:read`；`/agents/:id/edit` → `agent:read` + `agent:update`。
- 前端工作台快捷新建入口「新建 Agent」需 `agent:create`。
- 无权限按钮不渲染；403 提示不登出；401 清登录态跳 `/login`。
- 不新增依赖；不新增/修改表字段。

## Review Focus

- 仅拥有 `agent:list` 的用户调用 `POST /agents/{id}/start` → HTTP 403，Agent 状态不变。
- 没有 `agent:update` 的用户直接打开 `/agents/:id/edit` → 403 页面，不加载编辑表单。
- 调用 `POST /agents/{id}/rollback` 传入非当前 Agent 的版本 → 按既有业务错误返回，不越权修改其他 Agent。
- 删除 Agent 后 `agent_versions` 无残留版本记录。
- 分页接口 `keyword` 为空/超长时正常返回，不报 500。

---

## 一、模块边界

| 类型 | 内容 |
|------|------|
| 上游依赖 | RBAC 核心模块（`require_permission`）、模型管理模块（Agent 引用 `model_id`）、Prompt/知识库/工具模块（配置引用，仅存储 ID） |
| 下游依赖 | 前端 `pages/agent/*`、`pages/Dashboard.tsx`（快捷入口）、`services/api/agent.ts` |
| 不负责 | Agent 对话运行时、`/chat/stream` 后端接口、调用统计的真实计算 |

## 二、架构设计

### 2.1 接口清单

| 方法 | 路径 | 权限码 | 说明 |
|------|------|--------|------|
| POST | `/api/v1/agents` | `agent:create` | 创建 Agent |
| GET | `/api/v1/agents` | `agent:list` | 分页列表 |
| GET | `/api/v1/agents/{agent_id}` | `agent:read` | 详情 |
| PUT | `/api/v1/agents/{agent_id}` | `agent:update` | 更新配置 |
| DELETE | `/api/v1/agents/{agent_id}` | `agent:delete` | 删除（级联版本） |
| POST | `/api/v1/agents/{agent_id}/start` | `agent:start` | 启动 |
| POST | `/api/v1/agents/{agent_id}/stop` | `agent:stop` | 停止 |
| POST | `/api/v1/agents/{agent_id}/publish` | `agent:publish` | 发布版本快照 |
| GET | `/api/v1/agents/{agent_id}/versions` | `agent:read` | 版本列表 |
| POST | `/api/v1/agents/{agent_id}/rollback` | `agent:rollback` | 回滚到历史版本 |

### 2.2 配置结构（`Agent.config` JSON）

| 区块 | 字段 |
|------|------|
| `model` | `modelId`、`temperature`、`maxTokens`、`topP` |
| `prompt` | `systemPrompt`、`promptTemplateId` |
| `rag` | `enabled`、`knowledgeBaseIds`、`retrievalStrategy`、`topK`、`similarityThreshold` |
| `tools` | `enabled`、`toolIds` |
| `advanced` | `welcomeMessage`、`suggestedQuestions`、`maxTurns`、`timeout` |

## 三、UI 设计

页面（原型见 `docs/design/prototypes/agents.html`、`agent-form.html`、`agent-detail.html`、`agent-versions.html`、`agent-test.html`、`agent-monitor.html`）：

| 页面 | 关键布局/字段 | 操作与权限 |
|------|---------------|------------|
| 列表 `pages/agent/List.tsx` | 统计卡；搜索/状态筛选；表格：名称、类型、状态、关联模型、成功率、近7天调用、版本、更新时间 | 新建 `agent:create`；启动 `agent:start`；停止 `agent:stop`；删除 `agent:delete`；行点击进详情 |
| 创建/编辑 `pages/agent/Create.tsx` | 分区表单：基本信息、模型配置、Prompt、知识库 RAG、工具、高级设置 | 保存：创建 `agent:create` / 编辑 `agent:update`；编辑回填需 `agent:read`（路由已要求） |
| 详情 `pages/agent/Detail.tsx` | 基本信息、配置摘要、运行统计、版本入口 | 启动/停止/编辑/版本入口按对应权限显隐 |
| 测试 `pages/agent/Test.tsx` | 对话测试区、配置/调试侧栏；流式输出占位 | 查看 `agent:read`；测试发送依赖后续后端能力 |
| 版本 `pages/agent/Versions.tsx` | 版本列表：版本号、变更说明、发布人、发布时间、当前标记 | 回滚 `agent:rollback` |
| 监控 `pages/agent/Monitor.tsx` | 指标卡与趋势占位 | 查看 `agent:read` |

- 状态徽标：active 绿、inactive 灰、error 红、draft 灰/蓝；类型用文本或标签。
- 删除确认弹窗：红色确认按钮；长名称截断。

## 四、数据库设计（模块视角）

```mermaid
erDiagram
    MODELS |o--o{ AGENTS : selected_by
    AGENTS ||--o{ AGENT_VERSIONS : versions
    AGENTS {
        bigint id PK
        varchar(200) name
        text description
        varchar(50) type
        varchar(50) status
        bigint model_id FK
        json config
        decimal_5_2 success_rate
        int call_count_7d
        varchar(50) version
        varchar(100) created_by
        datetime created_at
        datetime updated_at
    }
    AGENT_VERSIONS {
        bigint id PK
        bigint agent_id FK
        varchar(50) version
        json config
        varchar(500) changelog
        bool is_current
        varchar(100) published_by
        datetime published_at
        datetime created_at
        datetime updated_at
    }
```

- `agents.model_id → models.id`（`ondelete=SET NULL`，可空）。
- `agent_versions.agent_id → agents.id`（`ondelete=CASCADE`，ORM `cascade="all, delete-orphan"`）。
- 版本关系 `order_by="AgentVersion.id.desc()"`；`is_current` 标记当前版本。
- 不新增表/字段。

## 五、实施任务

### Task 1: 接口接入权限码

**Files:** Modify `src/modules/agent/api.py`; Test `test/test_agent_api_permissions.py`

- [ ] 按 §2.1 为 10 个接口添加 `require_permission`。
- [ ] 测试：无 token 全部 401；仅 `agent:list` 用户调用 `POST /agents`、`POST /agents/{id}/start`、`DELETE /agents/{id}` → 403；拥有 `agent:list` 用户 `GET /agents` → 200。
- [ ] 提交：`git add src/modules/agent/api.py test/test_agent_api_permissions.py`。

### Task 2: 业务回归测试（版本与回滚）

**Files:** Test `test/test_agent_regression.py`（只读验证，不改业务逻辑）

- [ ] 测试：创建 → 更新 → 发布 → 版本列表含当前版本 → 回滚到历史版本后 `version` 与 `config` 一致；删除 Agent 后 `agent_versions` 无残留；访问其他 Agent 的版本按既有错误返回。
- [ ] 运行 `pytest test/test_agent_regression.py -v`，若失败记录为既有问题并上报（不在本模块引入功能变更）。
- [ ] 提交：`git add test/test_agent_regression.py`。

### Task 3: 前端 Agent 页面权限控制

**Files:** Modify `app/src/pages/agent/{List,Create,Detail,Test,Versions,Monitor}.tsx`、`app/src/pages/Dashboard.tsx`; Test `npm run lint`/`npm run build` + 手工

- [ ] `List.tsx`：新建 `agent:create`、启动 `agent:start`、停止 `agent:stop`、删除 `agent:delete` 按钮按 `hasPermission` 渲染。
- [ ] `Create.tsx`：编辑模式保存按钮需 `agent:update`，创建模式需 `agent:create`；编辑回填依赖路由 `agent:read`。
- [ ] `Detail.tsx`：启动/停止/编辑/版本入口按权限显隐。
- [ ] `Versions.tsx`：回滚按钮 `agent:rollback`。
- [ ] `Dashboard.tsx`：快捷新建 Agent 入口 `agent:create`。
- [ ] 手工验证只读视角（仅列表/详情可见、无写操作按钮）与超管视角；`/agents/:id/edit` 缺 `agent:update` 时显示 403。
- [ ] 提交：`git add app/src/pages/agent app/src/pages/Dashboard.tsx`。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| AGENT-01 | 接口鉴权 | 10 个接口按映射表校验；无 token 全部 401 |
| AGENT-02 | 无权限操作 | 仅 `agent:list` 用户写操作 403，数据不变 |
| AGENT-03 | 既有业务回归 | 创建/更新/发布/回滚/删除行为与原实现一致 |
| AGENT-04 | 级联清理 | 删除 Agent 后版本无残留 |
| AGENT-05 | 前端路由 | 各路由按 §Global Constraints 守卫，缺权限显示 403 |
| AGENT-06 | 前端按钮 | 列表/详情/版本/工作台按钮按权限显隐；lint/build 通过 |
