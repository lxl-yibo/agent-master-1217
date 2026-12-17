# 数据库设计计划书（Database Design）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 输出辰光 Agent 平台的数据库概念模型（类图）与物理模型（ER 模型），明确 15 张表的字段、主键、外键、唯一约束、索引、关联清理规则，以及权限种子数据同步方案。

**Architecture:** 采用关系数据库（本地 SQLite/aiosqlite，生产可选 MySQL 8.4），统一继承 `BaseModel`（`id`、`created_at`、`updated_at`）；业务表 13 张 + RBAC 关联表 2 张；概念模型用 Mermaid 类图表达实体与关联，物理模型用 Mermaid ER 图 + 字段表表达；不新增表、不修改现有表结构（PRD §3.2）。

**Tech Stack:** SQLAlchemy 2.0 async ORM、Alembic 迁移、SQLite（本地开发）、MySQL 8.4（可选）。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §3.2、§4.1、§4.3.6、§4.3.7、§4.4、§8.1

---

## Global Constraints

- 不新增/修改表字段；现有 15 张表复用。
- 13 张实体表继承 `BaseModel`：`id BIGINT（SQLite 用 INTEGER）自增主键`、`created_at DATETIME`、`updated_at DATETIME`；2 张 RBAC 关联表（`user_roles`、`role_permissions`）使用复合主键，不含 `id/created_at/updated_at`。
- 外键约束：`models.provider_id → model_providers.id`（ON DELETE CASCADE）；`agent_versions.agent_id → agents.id`、`prompt_versions.prompt_id → prompts.id`、`documents.knowledge_base_id → knowledge_bases.id`、`segments.knowledge_base_id → knowledge_bases.id`、`segments.document_id → documents.id`（均 ON DELETE CASCADE）；`agents.model_id → models.id`（ON DELETE SET NULL）。
- RBAC 关联表：`user_roles(user_id, role_id)`、`role_permissions(role_id, permission_id)` 复合主键，天然防重。
- 本地 SQLite 默认未开启 `PRAGMA foreign_keys=ON`（本计划 Task 1 **必做**在 `src/infra/database.py` 连接事件中开启作为兜底）；业务 Service 层仍必须**显式清理关联表**（删除角色清 `user_roles` + `role_permissions`；删除权限清 `role_permissions`；删除用户清 `user_roles`）。
- 权限 `code`、角色 `code`、用户 `username`/`email`、模型 `model_id`、工具 `name` 全局唯一。
- 权限目录 69 个内置权限点，由 `init_data.py` 幂等同步；内置角色 `admin`（全权限）、`operator`（18 项只读权限）。
- 不使用数据库级触发器/存储过程；时间字段由 ORM/数据库 `func.now()` 维护。
- 迁移通过 Alembic；本地损坏数据库由 `bootstrap_db.py` 备份后重建。

## Review Focus

- SQLite 删除角色/权限/用户后，`user_roles`/`role_permissions` 是否残留孤立记录。
- JSON 字段（`config`、`tags`、`variables`）读写类型是否与 Schema 一致，空值是否安全。
- `Numeric(5,2)` 成功率/`Numeric(10,6)` 价格在 SQLite/MySQL 下精度是否一致。
- 删除供应商时其关联模型与 Agent 的 `model_id` 行为（CASCADE / SET NULL）是否符合预期。
- 重复执行 `init_data.py` 时，废弃通配权限是否被清理且不影响自定义角色权限。

---

## 一、概念模型（类图）

```mermaid
classDiagram
    class User {
        +BigInt id
        +String username
        +String email
        +String hashed_password
        +Bool is_active
        +Bool is_superuser
        +DateTime last_login
    }
    class Role {
        +BigInt id
        +String code
        +String name
        +String description
    }
    class Permission {
        +BigInt id
        +String code
        +String name
        +String description
    }
    class ModelProvider {
        +BigInt id
        +String name
        +String type
        +String status
        +String endpoint
        +Text api_key
        +String description
    }
    class LLMModel {
        +BigInt id
        +String name
        +String model_id
        +BigInt provider_id
        +String capabilities
        +Int context_length
        +String status
        +Decimal input_price
        +Decimal output_price
        +String currency
        +Bool is_default
        +Text description
    }
    class Prompt {
        +BigInt id
        +String name
        +String description
        +String category
        +JSON tags
        +Text content
        +JSON variables
        +String version
        +String status
        +String created_by
    }
    class PromptVersion {
        +BigInt id
        +BigInt prompt_id
        +String version
        +Text content
        +String changelog
        +Bool is_current
        +String published_by
        +DateTime published_at
    }
    class KnowledgeBase {
        +BigInt id
        +String name
        +String description
        +String status
        +Int document_count
        +Int segment_count
        +String embedding_model
        +String chunk_method
        +Int chunk_size
        +Int chunk_overlap
        +String retrieval_strategy
        +Int top_k
        +Float similarity_threshold
        +String created_by
    }
    class Document {
        +BigInt id
        +BigInt knowledge_base_id
        +String file_name
        +String file_type
        +String file_size
        +String minio_path
        +String status
        +Int segment_count
        +Int word_count
        +Text error_message
        +String uploaded_by
        +DateTime processed_at
    }
    class Segment {
        +BigInt id
        +BigInt knowledge_base_id
        +BigInt document_id
        +Int position
        +Text content
        +Int word_count
        +Int token_count
        +Int hit_count
    }
    class Tool {
        +BigInt id
        +String name
        +Text description
        +String type
        +String status
        +JSON config
        +JSON function_definition
        +Int call_count_7d
        +Decimal success_rate
        +Int avg_latency
        +String created_by
    }
    class Agent {
        +BigInt id
        +String name
        +Text description
        +String type
        +String status
        +BigInt model_id
        +JSON config
        +Decimal success_rate
        +Int call_count_7d
        +String version
        +String created_by
    }
    class AgentVersion {
        +BigInt id
        +BigInt agent_id
        +String version
        +JSON config
        +String changelog
        +Bool is_current
        +String published_by
        +DateTime published_at
    }

    User "0..*" -- "0..*" Role : user_roles
    Role "0..*" -- "0..*" Permission : role_permissions
    ModelProvider "1" -- "0..*" LLMModel : provides
    LLMModel "0..1" -- "0..*" Agent : used_by
    Prompt "1" -- "0..*" PromptVersion : has_versions
    KnowledgeBase "1" -- "0..*" Document : contains
    Document "1" -- "0..*" Segment : split_into
    KnowledgeBase "1" -- "0..*" Segment : owns
    Agent "1" -- "0..*" AgentVersion : has_versions
```

## 二、物理模型（ER 图）

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : has
    ROLES ||--o{ USER_ROLES : assigned
    ROLES ||--o{ ROLE_PERMISSIONS : contains
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : granted
    MODEL_PROVIDERS ||--o{ MODELS : provides
    MODELS |o--o{ AGENTS : selected_by
    PROMPTS ||--o{ PROMPT_VERSIONS : versions
    KNOWLEDGE_BASES ||--o{ DOCUMENTS : contains
    DOCUMENTS ||--o{ SEGMENTS : split_into
    KNOWLEDGE_BASES ||--o{ SEGMENTS : owns
    AGENTS ||--o{ AGENT_VERSIONS : versions

    USERS {
        bigint id PK
        varchar(50) username UK
        varchar(100) email UK
        varchar(255) hashed_password
        bool is_active
        bool is_superuser
        datetime last_login
        datetime created_at
        datetime updated_at
    }
    ROLES {
        bigint id PK
        varchar(100) code UK
        varchar(100) name
        varchar(200) description
        datetime created_at
        datetime updated_at
    }
    PERMISSIONS {
        bigint id PK
        varchar(100) code UK
        varchar(100) name
        varchar(200) description
        datetime created_at
        datetime updated_at
    }
    USER_ROLES {
        bigint user_id PK, FK
        bigint role_id PK, FK
    }
    ROLE_PERMISSIONS {
        bigint role_id PK, FK
        bigint permission_id PK, FK
    }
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
    KNOWLEDGE_BASES {
        bigint id PK
        varchar(200) name
        varchar(500) description
        varchar(50) status
        int document_count
        int segment_count
        varchar(100) embedding_model
        varchar(20) chunk_method
        int chunk_size
        int chunk_overlap
        varchar(20) retrieval_strategy
        int top_k
        float similarity_threshold
        varchar(100) created_by
        datetime created_at
        datetime updated_at
    }
    DOCUMENTS {
        bigint id PK
        bigint knowledge_base_id FK
        varchar(500) file_name
        varchar(50) file_type
        varchar(50) file_size
        varchar(1000) minio_path
        varchar(50) status
        int segment_count
        int word_count
        text error_message
        varchar(100) uploaded_by
        datetime processed_at
        datetime created_at
        datetime updated_at
    }
    SEGMENTS {
        bigint id PK
        bigint knowledge_base_id FK
        bigint document_id FK
        int position
        text content
        int word_count
        int token_count
        int hit_count
        datetime created_at
        datetime updated_at
    }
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

## 三、表清单与约束汇总

| # | 表名 | 所属模块 | 主键 | 外键 | 唯一约束 | 关键索引 |
|---|------|----------|------|------|----------|----------|
| 1 | `users` | 用户/认证 | `id` | — | `username`、`email` | `username`、`email` |
| 2 | `roles` | 角色 | `id` | — | `code` | `code` |
| 3 | `permissions` | 权限 | `id` | — | `code` | `code` |
| 4 | `user_roles` | 角色/用户 | `(user_id, role_id)` | `user_id → users.id`、`role_id → roles.id` | 复合主键 | — |
| 5 | `role_permissions` | 角色/权限 | `(role_id, permission_id)` | `role_id → roles.id`、`permission_id → permissions.id` | 复合主键 | — |
| 6 | `model_providers` | 供应商 | `id` | — | — | — |
| 7 | `models` | 模型 | `id` | `provider_id → model_providers.id` | `model_id` | `provider_id` |
| 8 | `prompts` | Prompt | `id` | — | — | — |
| 9 | `prompt_versions` | Prompt | `id` | `prompt_id → prompts.id` | — | `prompt_id` |
| 10 | `knowledge_bases` | 知识库 | `id` | — | — | — |
| 11 | `documents` | 知识库 | `id` | `knowledge_base_id → knowledge_bases.id` | — | `knowledge_base_id` |
| 12 | `segments` | 知识库 | `id` | `knowledge_base_id → knowledge_bases.id`、`document_id → documents.id` | — | `knowledge_base_id`、`document_id` |
| 13 | `tools` | 工具 | `id` | — | `name` | `name` |
| 14 | `agents` | Agent | `id` | `model_id → models.id` | — | `model_id` |
| 15 | `agent_versions` | Agent | `id` | `agent_id → agents.id` | — | `agent_id` |

### 3.1 外键删除策略

| 关系 | `ondelete` | 业务层配合 |
|------|-----------|------------|
| `models.provider_id → model_providers.id` | CASCADE | 删除供应商时其模型一并删除；Agent 的 `model_id` 置空 |
| `agents.model_id → models.id` | SET NULL | 本地 SQLite 默认不执行外键动作，需在 `src/infra/database.py` 连接事件开启 `PRAGMA foreign_keys=ON`（必做兜底），并在模型/供应商删除 Service 中同步处理关联数据 |
| `agent_versions.agent_id → agents.id` | CASCADE | ORM `cascade="all, delete-orphan"` |
| `prompt_versions.prompt_id → prompts.id` | CASCADE | 现状：`Prompt.versions` 关系**未声明** ORM cascade 且 `PromptService.delete_prompt` 使用批量 `delete_by_id`，SQLite 下会残留版本记录。Prompt 模块计划 Task 1 要求为关系增加 `cascade="all, delete-orphan"`（或 Service 显式删除 `prompt_versions`） |
| `documents.knowledge_base_id → knowledge_bases.id` | CASCADE | ORM `cascade="all, delete-orphan"` |
| `segments.document_id → documents.id` | CASCADE | 同上 |
| `segments.knowledge_base_id → knowledge_bases.id` | CASCADE | ORM 关系未声明，仅数据库外键；需在 `delete_kb` 中显式清理 `segments`（或依赖 `Document.segments` ORM 级联），SQLite 下不能仅依赖数据库外键 |
| `user_roles` / `role_permissions` | 关联表 `ondelete=CASCADE` 仅作兜底 | Service 层必须显式 DELETE 关联记录 |

### 3.2 数据初始化顺序

1. 建表：`bootstrap_db.py`（Alembic `upgrade head` / `Base.metadata.create_all`）。
2. 权限目录同步：upsert 69 个内置权限点；清理 7 个废弃通配权限（先删 `role_permissions` 再删权限）。
3. 内置角色：创建/更新 `admin`（绑定全部 69 项）与 `operator`（绑定 18 项只读权限）。
4. 管理员用户：仅当 `admin` 不存在时创建（`admin / 123456`，`is_superuser=true`），不重复创建。
5. 演示业务数据：供应商 → 模型 → Prompt → 知识库/文档/分段 → 工具 → Agent/版本；均幂等（按名称或唯一键跳过已有）。
6. 保留用户已有角色关联与自定义角色权限，不覆盖。

### 3.3 数据库设计规范

- 字段命名：小写下划线（snake_case）；表名复数。
- 字符串长度按模型定义，不随意改；JSON 字段只存结构化对象/数组，不存大段二进制。
- 金额/价格用 `Numeric(10,6)`，成功率用 `Numeric(5,2)`，避免 Float 精度问题。
- 时间统一存 UTC（`func.now()`），前端按本地时区展示。
- 不在数据库中存储明文密码（bcrypt 哈希）；`api_key` 按现有约定（后续加密存储，本期不调整）。
- 状态字段使用约定枚举值（`agent.status`: active/inactive/error/draft；`document.status`: pending/processing/completed/failed 等），数据库不建 ENUM，校验在 Schema/Service 层。
- 索引：唯一字段自动唯一索引；高频查询外键字段建议索引（`models.provider_id`、`prompt_versions.prompt_id`、`documents.knowledge_base_id`、`segments.document_id`、`agent_versions.agent_id`）。

## 四、分模块数据库设计索引

| 模块计划 | 涉及表 | 设计要点 |
|----------|--------|----------|
| `认证模块-plan.md` | `users`（只读） | 无新表；JWT/黑名单属于 Redis，不落库 |
| `用户管理模块-plan.md` | `users`、`user_roles` | 用户唯一约束；删除用户清 `user_roles`；禁删自身 |
| `角色管理模块-plan.md` | `roles`、`role_permissions`、`user_roles` | `code` 唯一；内置角色禁止删除；删除清两张关联表 |
| `权限管理模块-plan.md` | `permissions`、`role_permissions` | `code` 唯一；69 内置目录；删除清关联、禁删内置 |
| `模型供应商模块-plan.md` | `model_providers`、`models` | 删除供应商级联模型、Agent.model_id 置空 |
| `模型管理模块-plan.md` | `models` | `model_id` 唯一；关联供应商 |
| `Prompt管理模块-plan.md` | `prompts`、`prompt_versions` | 版本快照与当前版本标记 |
| `知识库模块-plan.md` | `knowledge_bases`、`documents`、`segments` | 文档/分段级联删除；计数冗余字段同步 |
| `工具管理模块-plan.md` | `tools` | `name` 唯一；JSON 配置 |
| `Agent管理模块-plan.md` | `agents`、`agent_versions` | `model_id` 可空；版本快照 |

## 五、实施任务

### Task 1: 基线核对与迁移检查

**Files:** `src/core/base_model.py`、`src/infra/database.py`、`alembic/`、`docs/design/plans/数据库设计-plan.md`

- [ ] 核对 15 张表 ORM 定义与本文档字段/约束一致；发现偏差记录并修正文档或迁移（不新增表）。
- [ ] 核对 Alembic 当前版本能 `alembic upgrade head` 成功创建全部表。
- [ ] **必做兜底**：在 `src/infra/database.py` 的 SQLite 连接事件中执行 `PRAGMA foreign_keys=ON`（业务代码仍保留显式清理）；并为供应商/模型删除 Service 补充显式处理关联数据（删除供应商 → 删除其模型并置空 `agents.model_id`；删除模型 → 置空 `agents.model_id`），确保 SQLite 与 MySQL 行为一致。
- [ ] 提交基线核对结果。

### Task 2: 权限目录与角色同步落库

**Files:** `init_data.py`、`src/core/permission_catalog.py`、`test/test_init_sync.py`

- [ ] 验证 `sync_permissions_and_roles`：干净测试库中内置权限 69 项；存在自定义权限时自定义项保留，内置目录仍为 69 项、`admin` 绑定全部内置权限、`operator` 绑定 18 项只读权限。
- [ ] 验证旧通配权限清理时先删除 `role_permissions` 关联。
- [ ] 验证重复执行不产生重复数据、不覆盖自定义角色。
- [ ] 提交。

### Task 3: 关联表显式清理与约束

**Files:** `src/modules/{user,role,permission}/service.py`、`test/test_rbac_constraints.py`

- [ ] 验证删除自定义角色/权限/用户后关联表无残留（SQLite 环境；显式清理逻辑不依赖外键是否开启）。
- [ ] 验证内置角色/权限删除被拒、删除自身被拒。
- [ ] 提交。

### Task 4: 业务表关系与级联验证

**Files:** `test/test_db_relations.py`

- [ ] 验证删除供应商后模型被删除、Agent 的 `model_id` 为 NULL。
- [ ] 验证删除 Prompt/Agent/知识库后版本/文档/分段级联清理。
- [ ] 验证 JSON 字段（Agent config、Prompt tags/variables、Tool config）读写往返一致。
- [ ] 提交。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| DB-01 | 表数量与结构 | 15 张表，字段与 ORM 模型一致 |
| DB-02 | 概念模型 | 类图覆盖全部实体及 M:N/1:N 关系 |
| DB-03 | 物理模型 | ER 图与字段表覆盖全部表、主键、外键、唯一约束 |
| DB-04 | 权限数据 | 69 个内置权限点，内置角色权限正确，旧通配权限清理 |
| DB-05 | 幂等性 | 重复执行 `init_data.py` 无重复数据、自定义数据保留 |
| DB-06 | 关联清理 | 删除自定义角色/权限/用户后无孤立关联记录（SQLite） |
| DB-07 | 级联行为 | 供应商/模型/Prompt/Agent/知识库删除符合外键策略 |
| DB-08 | 既有测试 | `pytest` 全量通过 |
