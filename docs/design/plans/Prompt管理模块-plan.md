# Prompt 管理模块实施计划（Prompt）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 Prompt 管理模块（`/api/v1/prompts/**`）接入细粒度权限码，并在前端 Prompt 列表/创建/编辑/版本页实现按钮级权限显隐与路由守卫。

**Architecture:** 复用现有 `src/modules/prompt` 五件套与 `prompts`、`prompt_versions` 表；API 层通过 `require_permission` 声明 7 个权限点；发布/回滚版本快照逻辑保持不变；前端「保存并发布」需同时判断保存权限与 `prompt:publish`。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、pytest/pytest-asyncio、React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §4.3.2（Prompt）、§4.3.3（Prompt）、§4.3.3（前端联动说明）、§4.5.3、§4.5.4

---

## Global Constraints

- 接口权限：`POST /prompts` → `prompt:create`；`GET /prompts` → `prompt:list`；`GET /prompts/{prompt_id}` → `prompt:read`；`PUT /prompts/{prompt_id}` → `prompt:update`；`DELETE /prompts/{prompt_id}` → `prompt:delete`；`POST /prompts/{prompt_id}/publish` → `prompt:publish`；`GET /prompts/{prompt_id}/versions` → `prompt:read`；`POST /prompts/{prompt_id}/rollback` → `prompt:rollback`。
- 请求/成功响应结构、`PromptVersion` 快照与当前版本标记逻辑不变。
- 前端路由：`/prompts` → `prompt:list`；`/prompts/create` → `prompt:create`；`/prompts/:id/edit` → `prompt:read` + `prompt:update`（页面内发布另需 `prompt:publish`）；`/prompts/:id/versions` → `prompt:read`。
- 前端按钮：新建 `prompt:create`、发布 `prompt:publish`、删除 `prompt:delete`、保存（创建/编辑）`prompt:create`/`prompt:update`、「保存并发布」需保存权限 + `prompt:publish`、回滚 `prompt:rollback`。
- 无权限按钮不渲染；403 不登出；401 跳登录。
- 不新增依赖；不新增/修改表字段。

## Review Focus

- 拥有 `prompt:create` 但无 `prompt:publish` 的用户在创建页看不到「保存并发布」按钮。
- 编辑页缺 `prompt:update` 直接访问 `/prompts/:id/edit` → 403 页面。
- 回滚到历史版本后 `version`/`content`/`status` 与快照一致，其他 Prompt 不受影响。
- 删除 Prompt 后 `prompt_versions` 无残留记录。
- `tags`/`variables` 为空的创建请求不报错，读取返回空数组。

---

## 一、模块边界

| 类型 | 内容 |
|------|------|
| 上游依赖 | RBAC 核心模块（`require_permission`） |
| 下游依赖 | Agent 配置（引用 `promptTemplateId`，仅存 ID）、前端 `pages/prompt/{List,Create,Versions}.tsx` |
| 不负责 | Prompt 实际渲染执行、变量填充运行时 |

## 二、架构设计

### 2.1 接口清单

| 方法 | 路径 | 权限码 | 说明 |
|------|------|--------|------|
| POST | `/api/v1/prompts` | `prompt:create` | 创建 Prompt |
| GET | `/api/v1/prompts` | `prompt:list` | 分页列表 |
| GET | `/api/v1/prompts/{prompt_id}` | `prompt:read` | 详情 |
| PUT | `/api/v1/prompts/{prompt_id}` | `prompt:update` | 更新 |
| DELETE | `/api/v1/prompts/{prompt_id}` | `prompt:delete` | 删除（级联版本） |
| POST | `/api/v1/prompts/{prompt_id}/publish` | `prompt:publish` | 发布新版本快照 |
| GET | `/api/v1/prompts/{prompt_id}/versions` | `prompt:read` | 版本列表 |
| POST | `/api/v1/prompts/{prompt_id}/rollback` | `prompt:rollback` | 回滚到历史版本 |

### 2.2 数据结构

- `Prompt`：`name`、`description`、`category`（默认 `general`）、`tags`（JSON 数组）、`content`、`variables`（JSON 数组：`name/type/description/default_value/required`）、`version`（默认 `v0.1`）、`status`（`draft`/`published`）、`created_by`。
- `PromptVersion`：`prompt_id`、`version`、`content`、`changelog`、`is_current`、`published_by`、`published_at`。

## 三、UI 设计

页面（原型见 `docs/design/prototypes/prompts.html`、`prompt-form.html`、`prompt-versions.html`）：

| 页面 | 关键布局/字段 | 操作与权限 |
|------|---------------|------------|
| 列表 `pages/prompt/List.tsx` | 搜索/分类筛选；表格：名称、分类、标签、版本、状态徽标、创建者、更新时间、操作 | 新建 `prompt:create`；发布 `prompt:publish`；删除 `prompt:delete` |
| 创建/编辑 `pages/prompt/Create.tsx` | 基本信息（名称、描述、分类、标签）；正文编辑器（等宽字体、变量高亮）；变量定义表（名称、类型、描述、默认值、必填）；右侧预览/帮助 | 保存 `prompt:create`/`prompt:update`；「保存并发布」需保存权限 + `prompt:publish` |
| 版本 `pages/prompt/Versions.tsx` | 版本时间线/列表：版本号、内容快照查看、变更说明、发布人、发布时间、当前标记 | 回滚 `prompt:rollback`；查看 `prompt:read` |

- 状态徽标：已发布绿、草稿灰。
- 变量定义表支持增删行，变量名重复校验。

## 四、数据库设计（模块视角）

```mermaid
erDiagram
    PROMPTS ||--o{ PROMPT_VERSIONS : versions
    PROMPTS {
        bigint id PK
        varchar(200) name
        varchar(500) description
        varchar(50) category
        json tags
        text content
        json variables
        varchar(50) version
        varchar(50) status
        varchar(100) created_by
        datetime created_at
        datetime updated_at
    }
    PROMPT_VERSIONS {
        bigint id PK
        bigint prompt_id FK
        varchar(50) version
        text content
        varchar(500) changelog
        bool is_current
        varchar(100) published_by
        datetime published_at
        datetime created_at
        datetime updated_at
    }
```

- `prompt_versions.prompt_id → prompts.id`（`ondelete=CASCADE`）；版本关系按 `id desc` 排序。现状 `Prompt.versions` 未声明 ORM cascade 且 Service 使用批量 `delete_by_id`，SQLite 下删除 Prompt 会残留版本记录；Task 1 要求补齐显式清理。
- JSON 字段 `tags`、`variables` 存数组。
- 不新增表/字段。

## 五、实施任务

### Task 1: 接口接入权限码与版本清理修复

**Files:** Modify `src/modules/prompt/api.py`、`src/modules/prompt/model.py`、`src/modules/prompt/service.py`; Test `test/test_prompt_api_permissions.py`

- [ ] 按 §2.1 为 8 个接口添加 `require_permission`。
- [ ] 为 `Prompt.versions` 关系补充 `cascade="all, delete-orphan"`，并确保 `delete_prompt` 通过 ORM 关系删除（或删除前显式删除 `prompt_versions`），使 SQLite 与 MySQL 删除 Prompt 均不残留版本记录。
- [ ] 测试：无 token 全部 401；仅 `prompt:list` 用户调用 `POST /prompts`、`POST /prompts/{id}/publish`、`POST /prompts/{id}/rollback`、`DELETE /prompts/{id}` → 403；`GET /prompts`、`GET /prompts/{id}/versions`（拥有 `prompt:read`）→ 200。
- [ ] 提交：`git add src/modules/prompt test/test_prompt_api_permissions.py`。

### Task 2: 业务回归测试

**Files:** Test `test/test_prompt_regression.py`

- [ ] 测试：创建（空 tags/variables 与带值）→ 更新 → 发布生成新版本且旧版本 `is_current=false` → 版本列表 → 回滚后当前内容与快照一致 → 删除后版本无残留。
- [ ] 运行 `pytest test/test_prompt_regression.py -v`；既有缺陷记录上报。
- [ ] 提交：`git add test/test_prompt_regression.py`。

### Task 3: 前端 Prompt 页面权限控制

**Files:** Modify `app/src/pages/prompt/{List,Create,Versions}.tsx`; Test `npm run lint`/`npm run build` + 手工

- [ ] `List.tsx`：新建 `prompt:create`、发布 `prompt:publish`、删除 `prompt:delete` 按钮按 `hasPermission` 渲染。
- [ ] `Create.tsx`：保存按钮按创建/编辑权限；「保存并发布」按钮需 `hasPermission('prompt:publish')` 且具备保存权限；编辑模式回填依赖 `prompt:read`（路由已要求）。
- [ ] `Versions.tsx`：回滚按钮 `prompt:rollback`。
- [ ] 路由守卫按 §Global Constraints（`App.tsx` 统一配置）。
- [ ] 手工验证：仅 `prompt:list`+`prompt:read` 用户只看到列表/版本页；超管全部可用。
- [ ] 提交：`git add app/src/pages/prompt`。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| PROMPT-01 | 接口鉴权 | 8 个接口按映射表校验；无 token 全部 401 |
| PROMPT-02 | 无权限操作 | 仅 `prompt:list` 用户写操作 403 |
| PROMPT-03 | 业务回归 | 创建/更新/发布/回滚/删除行为不变 |
| PROMPT-04 | 级联 | 删除 Prompt 后版本无残留 |
| PROMPT-05 | 前端路由与按钮 | 多权限路由守卫、保存并发布组合权限正确 |
| PROMPT-06 | 质量 | lint/build 通过 |
