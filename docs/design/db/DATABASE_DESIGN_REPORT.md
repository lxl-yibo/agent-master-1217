# 辰光 Agent 平台 · 数据库设计报告

| 项目 | 内容 |
|------|------|
| 文档版本 | V1.0 |
| 编写日期 | 2026-12-18 |
| 关联文档 | `docs/prd/PROJECT_SPEC_V2.md`、`docs/design/plans/数据库设计-plan.md`、各业务模块计划书 |
| 目标数据库 | MySQL 8.4（生产/上线环境），SQLite（当前本地开发环境） |
| 非关系数据库 | Redis（生产）/ fakeredis（本地开发） |
| 交付物 | `script.sql`、`init_data.sql`、`conceptual-er.png`、`physical-er.png`、本报告 |
| 设计原则 | 不新增/修改业务表结构与字段；统一 `BaseModel` 审计字段；RBAC 权限变更即时生效；不使用数据库触发器/存储过程/ENUM |

---

## 一、设计范围与总体结论

本期数据库设计覆盖辰光 Agent 平台当前全部持久化数据：

- **关系型数据库（MySQL 8.4 / 开发 SQLite）**：共 **15 张表**，包括 13 张业务/实体表与 2 张 RBAC 关联表：
  - RBAC：`users`、`roles`、`permissions`、`user_roles`、`role_permissions`
  - 模型：`model_providers`、`models`
  - Prompt：`prompts`、`prompt_versions`
  - 知识库：`knowledge_bases`、`documents`、`segments`
  - 工具：`tools`
  - Agent：`agents`、`agent_versions`
- **NoSQL 数据库（Redis）**：采用 STRING 键值结构，承载验证码与 JWT 登出黑名单，不持久化业务实体，不缓存用户权限。

本期范围说明：

- 智能助手仅做后续规划占位，不设计表、接口与权限点。
- 对话日志、数据统计、API 密钥、审计日志、告警规则、系统配置目前仅前端占位页面，不新增后端表；后续实现时按本报告的命名与建模规范扩展。
- 关系库表结构严格复用现有 ORM 模型，不新增字段、不新增表（详见 `PROJECT_SPEC_V2.md` §3.2）。

总体 ER 图：

- 概念模型：[conceptual-er.png](conceptual-er.png)（源文件 [conceptual-er.html](conceptual-er.html)）
- 物理模型：[physical-er.png](physical-er.png)（源文件 [physical-er.html](physical-er.html)）

---

## 二、数据库选型与部署策略

### 2.1 选型结论

| 数据库 | 选型 | 用途 | 当前阶段 | 上线阶段 |
|--------|------|------|----------|----------|
| 关系型 | **MySQL 8.4**（InnoDB） | 业务实体、RBAC、版本快照、知识库分段等持久化数据 | 本地以 SQLite（aiosqlite）运行，由 SQLAlchemy `Base.metadata.create_all` / Alembic 建表 | 切换为 MySQL 8.4，使用 `script.sql` 建库建表 |
| NoSQL | **Redis** | 验证码 `captcha:*` 与 JWT 登出黑名单 `auth:blacklist:*` | 本地以 fakeredis 内存实现替代（接口一致，进程重启后数据清空） | 使用真实 Redis（docker-compose 或托管 Redis） |

开发期与上线期的表结构保持一致，通过 SQLAlchemy 类型 `with_variant` 与统一 DDL 约定保证迁移平滑。

### 2.2 SQLite → MySQL 类型映射与差异处理

| 逻辑类型 | MySQL 8.4（`script.sql`） | SQLite（开发 ORM） | 说明 |
|----------|---------------------------|--------------------|------|
| 主键 | `BIGINT NOT NULL AUTO_INCREMENT` | `INTEGER PRIMARY KEY AUTOINCREMENT` | ORM 使用 `BigInteger().with_variant(Integer, "sqlite")` |
| 字符串 | `VARCHAR(n)` | `VARCHAR(n)`（TEXT 亲和） | 长度按 ORM 定义，不随意调整 |
| 长文本 | `TEXT` | `TEXT` | 描述、Prompt 正文、分段内容等 |
| 布尔 | `TINYINT(1)` | `INTEGER`（0/1） | ORM 层为 `Boolean` |
| 时间 | `DATETIME` | `TEXT/DATETIME` | 统一由应用/ORM 维护，MySQL 使用 `CURRENT_TIMESTAMP` 默认值与 `ON UPDATE` |
| JSON | `JSON` | `TEXT`（JSON 序列化） | `tags`、`variables`、`config`、`function_definition` |
| 小数 | `DECIMAL(10,6)` / `DECIMAL(5,2)` | `NUMERIC` | 价格、成功率，避免 Float 精度误差 |
| 浮点 | `FLOAT` | `REAL` | `knowledge_bases.similarity_threshold` |

**SQLite 开发环境注意事项：**

1. 本地 SQLite 默认不启用外键动作；`数据库设计-plan.md` Task 1 要求在 `src/infra/database.py` 的 SQLite 连接事件中执行 `PRAGMA foreign_keys=ON` 作为兜底。业务 Service 层仍必须显式清理关联表，不依赖数据库级联。
2. SQLite 无 MySQL `ON UPDATE CURRENT_TIMESTAMP` 语义，时间更新由 ORM `onupdate=func.now()` 负责。
3. 开发阶段建表使用 `bootstrap_db.py` / `Base.metadata.create_all` / `alembic upgrade head`；上线前在 MySQL 执行 `docs/design/db/script.sql`，再执行 `init_data.sql`。
4. MySQL DDL 使用 `ENGINE=InnoDB`、`utf8mb4`、`utf8mb4_unicode_ci`，与 `docker/docker-compose.yaml` 的 MySQL 8.4 配置一致。

---

## 三、概念模型设计

### 3.1 概念 ER 图

![辰光 Agent 平台概念设计模型 ER 图](conceptual-er.png)

图例：`#` 主键、`→` 外键、`M/N` 与 `1/N` 表示多对多/一对多基数；珊瑚色标注核心实体 `Agent`。

### 3.2 实体与关系清单

| 实体 | 所属域 | 说明 | 关键属性（概念层） |
|------|--------|------|---------------------|
| `User` | RBAC | 平台登录用户 | `id`、`username`、`email`、`hashed_password`、`is_active`、`is_superuser`、`last_login` |
| `Role` | RBAC | 角色 | `id`、`code`、`name`、`description` |
| `Permission` | RBAC | 权限点（`模块:动作`） | `id`、`code`、`name`、`description` |
| `ModelProvider` | 模型 | 模型供应商 | `id`、`name`、`type`、`status`、`endpoint` |
| `LLMModel` | 模型 | 大语言模型配置 | `id`、`name`、`model_id`、`provider_id`、`capabilities`、`context_length`、`status` |
| `Prompt` | Prompt | 提示词模板 | `id`、`name`、`category`、`content`、`version`、`status`、`created_by` |
| `PromptVersion` | Prompt | Prompt 版本快照 | `id`、`prompt_id`、`version`、`is_current`、`published_at` |
| `KnowledgeBase` | 知识库 | 知识库及其分段/检索配置 | `id`、`name`、`status`、`document_count`、`segment_count`、`chunk_method`、`retrieval_strategy`、`top_k` |
| `Document` | 知识库 | 知识库文档 | `id`、`knowledge_base_id`、`file_name`、`file_type`、`status`、`segment_count`、`word_count` |
| `Segment` | 知识库 | 文档分段 | `id`、`knowledge_base_id`、`document_id`、`position`、`content`、`hit_count` |
| `Tool` | 工具 | 工具注册与配置 | `id`、`name`、`type`、`status` |
| `Agent` | Agent | 智能体配置（核心实体） | `id`、`name`、`type`、`status`、`model_id`、`version`、`created_by` |
| `AgentVersion` | Agent | Agent 版本快照 | `id`、`agent_id`、`version`、`is_current`、`published_at` |

### 3.3 关系与基数

| 关系 | 基数 | 连接/实现 | 业务约束 |
|------|------|-----------|----------|
| `User` — `Role` | `M : N` | 关联表 `user_roles`（复合主键） | 用户权限 = 所有角色权限并集；无角色则为空 |
| `Role` — `Permission` | `M : N` | 关联表 `role_permissions`（复合主键） | 角色绑定权限码；权限码精确匹配 |
| `ModelProvider` — `LLMModel` | `1 : N` | `models.provider_id` | 删除供应商级联删除对应模型 |
| `LLMModel` — `Agent` | `1 : N`（Agent 侧 0..1） | `agents.model_id`（可空） | 删除模型时 `agents.model_id` 置空（SET NULL） |
| `Prompt` — `PromptVersion` | `1 : N` | `prompt_versions.prompt_id` | 发布/回滚维护 `is_current`；删除 Prompt 级联清理版本 |
| `KnowledgeBase` — `Document` | `1 : N` | `documents.knowledge_base_id` | 删除知识库级联清理文档 |
| `Document` — `Segment` | `1 : N` | `segments.document_id` | 删除文档级联清理分段 |
| `KnowledgeBase` — `Segment` | `1 : N` | `segments.knowledge_base_id` | 冗余关联便于按知识库检索/统计 |
| `Agent` — `AgentVersion` | `1 : N` | `agent_versions.agent_id` | 删除 Agent 级联清理版本 |
| `Tool` | 独立实体 | 无外键 | 当前 `Agent.config` 中引用工具名称，无独立关联表 |

### 3.4 概念层业务规则

1. 超级管理员 `User.is_superuser = true` 绕过权限码校验，并在 `/auth/me` 返回数据库中全部权限码。
2. 角色权限、用户角色变更不做跨请求缓存，下一次请求即生效；JWT 不固化权限清单。
3. `Role.code`、`Permission.code`、`users.username`、`users.email`、`models.model_id`、`tools.name` 均全局唯一。
4. 内置角色 `admin`、`operator` 与 69 个内置权限点受保护，不允许删除；通过界面创建的自定义权限点可删除。
5. `Agent`、`Prompt` 的发布通过版本快照表维护历史，`is_current` 标识当前版本。

---

## 四、物理模型设计

### 4.1 物理 ER 图

![辰光 Agent 平台物理设计模型 ER 图](physical-er.png)

图中展示全部 15 张表、主要列与 SQL 类型、`PK/FK/UQ` 约束标记以及表间一对多基数关系；完整列定义以本章字段表与 `script.sql` 为准。

### 4.2 表清单与约束/索引汇总

| # | 表名 | 所属模块 | 主键 | 外键（ON DELETE） | 唯一约束 | 关键索引 |
|---|------|----------|------|---------------------|----------|----------|
| 1 | `users` | 用户/认证 | `id` | — | `username`、`email` | `uk_users_username`、`uk_users_email` |
| 2 | `roles` | 角色 | `id` | — | `code` | `uk_roles_code` |
| 3 | `permissions` | 权限 | `id` | — | `code` | `uk_permissions_code` |
| 4 | `user_roles` | RBAC 关联 | `(user_id, role_id)` | `user_id → users.id (CASCADE)`、`role_id → roles.id (CASCADE)` | 复合主键 | `idx_user_roles_role_id` |
| 5 | `role_permissions` | RBAC 关联 | `(role_id, permission_id)` | `role_id → roles.id (CASCADE)`、`permission_id → permissions.id (CASCADE)` | 复合主键 | `idx_role_permissions_permission_id` |
| 6 | `model_providers` | 供应商 | `id` | — | — | — |
| 7 | `models` | 模型 | `id` | `provider_id → model_providers.id (CASCADE)` | `model_id` | `idx_models_provider_id` |
| 8 | `prompts` | Prompt | `id` | — | — | — |
| 9 | `prompt_versions` | Prompt | `id` | `prompt_id → prompts.id (CASCADE)` | — | `idx_prompt_versions_prompt_id` |
| 10 | `knowledge_bases` | 知识库 | `id` | — | — | — |
| 11 | `documents` | 知识库 | `id` | `knowledge_base_id → knowledge_bases.id (CASCADE)` | — | `idx_documents_knowledge_base_id` |
| 12 | `segments` | 知识库 | `id` | `knowledge_base_id → knowledge_bases.id (CASCADE)`、`document_id → documents.id (CASCADE)` | — | `idx_segments_knowledge_base_id`、`idx_segments_document_position (document_id, position)` |
| 13 | `tools` | 工具 | `id` | — | `name` | `uk_tools_name` |
| 14 | `agents` | Agent | `id` | `model_id → models.id (SET NULL)` | — | `idx_agents_model_id` |
| 15 | `agent_versions` | Agent | `id` | `agent_id → agents.id (CASCADE)` | — | `idx_agent_versions_agent_id` |

### 4.3 逐表字段设计

> 所有 13 张实体表均继承 `BaseModel`：`id BIGINT PK AUTO_INCREMENT`、`created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP`、`updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`；下表不再重复说明这两列（除非需要注意）。2 张关联表 `user_roles`、`role_permissions` 不继承 `BaseModel`。

#### 4.3.1 `users`（用户表）

| 字段 | MySQL 类型 | 可空 | 默认值 | 约束/说明 |
|------|------------|------|--------|-----------|
| `id` | BIGINT | NO | AUTO_INCREMENT | PK |
| `username` | VARCHAR(50) | NO | — | UNIQUE，登录名 |
| `email` | VARCHAR(100) | NO | — | UNIQUE |
| `hashed_password` | VARCHAR(255) | NO | — | bcrypt 哈希，禁止明文 |
| `is_active` | TINYINT(1) | NO | 1 | 1 启用 / 0 禁用；禁用后既有 token 下一次请求返回 401 |
| `is_superuser` | TINYINT(1) | NO | 0 | 1 超级管理员，绕过权限码校验 |
| `last_login` | DATETIME | YES | NULL | 登录成功时更新 |

#### 4.3.2 `roles`（角色表）

| 字段 | MySQL 类型 | 可空 | 默认值 | 约束/说明 |
|------|------------|------|--------|-----------|
| `id` | BIGINT | NO | AUTO_INCREMENT | PK |
| `code` | VARCHAR(100) | NO | — | UNIQUE；内置 `admin`、`operator` 不可修改/删除 |
| `name` | VARCHAR(100) | NO | — | 角色名称 |
| `description` | VARCHAR(200) | YES | NULL | 角色描述 |

#### 4.3.3 `permissions`（权限点表）

| 字段 | MySQL 类型 | 可空 | 默认值 | 约束/说明 |
|------|------------|------|--------|-----------|
| `id` | BIGINT | NO | AUTO_INCREMENT | PK |
| `code` | VARCHAR(100) | NO | — | UNIQUE；`模块:动作` 格式，精确匹配 |
| `name` | VARCHAR(100) | NO | — | 权限名称 |
| `description` | VARCHAR(200) | YES | NULL | 权限说明 |

#### 4.3.4 `user_roles`（用户-角色关联表）

| 字段 | MySQL 类型 | 可空 | 约束/说明 |
|------|------------|------|-----------|
| `user_id` | BIGINT | NO | 复合 PK，FK → `users.id` ON DELETE CASCADE |
| `role_id` | BIGINT | NO | 复合 PK，FK → `roles.id` ON DELETE CASCADE；`idx_user_roles_role_id` |

约束：`PRIMARY KEY (user_id, role_id)` 天然防重；应用 Service 删除用户/角色时仍显式清理本表。

#### 4.3.5 `role_permissions`（角色-权限关联表）

| 字段 | MySQL 类型 | 可空 | 约束/说明 |
|------|------------|------|-----------|
| `role_id` | BIGINT | NO | 复合 PK，FK → `roles.id` ON DELETE CASCADE |
| `permission_id` | BIGINT | NO | 复合 PK，FK → `permissions.id` ON DELETE CASCADE；`idx_role_permissions_permission_id` |

约束：`PRIMARY KEY (role_id, permission_id)` 天然防重；应用 Service 删除角色/权限时显式清理本表。

#### 4.3.6 `model_providers`（模型供应商表）

| 字段 | MySQL 类型 | 可空 | 默认值 | 约束/说明 |
|------|------------|------|--------|-----------|
| `id` | BIGINT | NO | AUTO_INCREMENT | PK |
| `name` | VARCHAR(100) | NO | — | 供应商名称 |
| `type` | VARCHAR(50) | NO | — | `openai/anthropic/aliyun/azure/local/custom` |
| `status` | VARCHAR(50) | NO | `disconnected` | `connected/disconnected/error` |
| `endpoint` | VARCHAR(500) | NO | — | API 端点地址 |
| `api_key` | TEXT | YES | NULL | API 密钥（建议后续加密存储） |
| `description` | VARCHAR(500) | YES | NULL | 描述 |

#### 4.3.7 `models`（大语言模型表）

| 字段 | MySQL 类型 | 可空 | 默认值 | 约束/说明 |
|------|------------|------|--------|-----------|
| `id` | BIGINT | NO | AUTO_INCREMENT | PK |
| `name` | VARCHAR(100) | NO | — | 模型显示名称 |
| `model_id` | VARCHAR(100) | NO | — | UNIQUE；模型标识符，如 `gpt-4o` |
| `provider_id` | BIGINT | NO | — | FK → `model_providers.id` ON DELETE CASCADE；`idx_models_provider_id` |
| `capabilities` | VARCHAR(500) | YES | NULL | 能力标签，逗号分隔 |
| `context_length` | INT | NO | 4096 | 上下文窗口大小 |
| `status` | VARCHAR(50) | NO | `available` | `available/unavailable/rate_limited` |
| `input_price` | DECIMAL(10,6) | NO | 0.000000 | 输入价格/1K tokens |
| `output_price` | DECIMAL(10,6) | NO | 0.000000 | 输出价格/1K tokens |
| `currency` | VARCHAR(10) | NO | `USD` | 货币单位 |
| `is_default` | TINYINT(1) | NO | 0 | 默认模型标记 |
| `description` | TEXT | YES | NULL | 模型描述 |

#### 4.3.8 `prompts`（Prompt 模板表）

| 字段 | MySQL 类型 | 可空 | 默认值 | 约束/说明 |
|------|------------|------|--------|-----------|
| `id` | BIGINT | NO | AUTO_INCREMENT | PK |
| `name` | VARCHAR(200) | NO | — | Prompt 名称 |
| `description` | VARCHAR(500) | YES | NULL | 描述 |
| `category` | VARCHAR(50) | NO | `general` | 分类 |
| `tags` | JSON | YES | NULL | 标签数组 |
| `content` | TEXT | NO | — | Prompt 正文 |
| `variables` | JSON | YES | NULL | 变量定义数组 |
| `version` | VARCHAR(50) | NO | `v0.1` | 当前版本号 |
| `status` | VARCHAR(50) | NO | `draft` | `draft/published` |
| `created_by` | VARCHAR(100) | YES | NULL | 创建者 |

#### 4.3.9 `prompt_versions`（Prompt 版本表）

| 字段 | MySQL 类型 | 可空 | 默认值 | 约束/说明 |
|------|------------|------|--------|-----------|
| `id` | BIGINT | NO | AUTO_INCREMENT | PK |
| `prompt_id` | BIGINT | NO | — | FK → `prompts.id` ON DELETE CASCADE；`idx_prompt_versions_prompt_id` |
| `version` | VARCHAR(50) | NO | — | 版本号 |
| `content` | TEXT | NO | — | 该版本内容快照 |
| `changelog` | VARCHAR(500) | YES | NULL | 变更说明 |
| `is_current` | TINYINT(1) | NO | 0 | 当前版本标记 |
| `published_by` | VARCHAR(100) | YES | NULL | 发布者 |
| `published_at` | DATETIME | YES | NULL | 发布时间 |

#### 4.3.10 `knowledge_bases`（知识库表）

| 字段 | MySQL 类型 | 可空 | 默认值 | 约束/说明 |
|------|------------|------|--------|-----------|
| `id` | BIGINT | NO | AUTO_INCREMENT | PK |
| `name` | VARCHAR(200) | NO | — | 知识库名称 |
| `description` | VARCHAR(500) | YES | NULL | 描述 |
| `status` | VARCHAR(50) | NO | `empty` | `ready/indexing/error/empty` |
| `document_count` | INT | NO | 0 | 文档数量（冗余统计） |
| `segment_count` | INT | NO | 0 | 分段数量（冗余统计） |
| `embedding_model` | VARCHAR(100) | NO | `text-embedding-ada-002` | 向量化模型 |
| `chunk_method` | VARCHAR(20) | NO | `fixed` | `fixed/sentence/paragraph` |
| `chunk_size` | INT | NO | 500 | 分段大小（tokens） |
| `chunk_overlap` | INT | NO | 50 | 重叠大小（tokens） |
| `retrieval_strategy` | VARCHAR(20) | NO | `hybrid` | `vector/fulltext/hybrid` |
| `top_k` | INT | NO | 5 | 返回结果数 |
| `similarity_threshold` | FLOAT | NO | 0.7 | 相似度阈值 |
| `created_by` | VARCHAR(100) | YES | NULL | 创建者 |

#### 4.3.11 `documents`（知识库文档表）

| 字段 | MySQL 类型 | 可空 | 默认值 | 约束/说明 |
|------|------------|------|--------|-----------|
| `id` | BIGINT | NO | AUTO_INCREMENT | PK |
| `knowledge_base_id` | BIGINT | NO | — | FK → `knowledge_bases.id` ON DELETE CASCADE；`idx_documents_knowledge_base_id` |
| `file_name` | VARCHAR(500) | NO | — | 文件名 |
| `file_type` | VARCHAR(50) | NO | — | `pdf/docx/md/txt/html/csv` |
| `file_size` | VARCHAR(50) | YES | NULL | 文件大小（展示值） |
| `minio_path` | VARCHAR(1000) | YES | NULL | MinIO 存储路径 |
| `status` | VARCHAR(50) | NO | `pending` | `pending/processing/completed/failed` |
| `segment_count` | INT | NO | 0 | 分段数量 |
| `word_count` | INT | NO | 0 | 字数 |
| `error_message` | TEXT | YES | NULL | 处理错误信息 |
| `uploaded_by` | VARCHAR(100) | YES | NULL | 上传者 |
| `processed_at` | DATETIME | YES | NULL | 处理完成时间 |

#### 4.3.12 `segments`（文档分段表）

| 字段 | MySQL 类型 | 可空 | 默认值 | 约束/说明 |
|------|------------|------|--------|-----------|
| `id` | BIGINT | NO | AUTO_INCREMENT | PK |
| `knowledge_base_id` | BIGINT | NO | — | FK → `knowledge_bases.id` ON DELETE CASCADE；`idx_segments_knowledge_base_id` |
| `document_id` | BIGINT | NO | — | FK → `documents.id` ON DELETE CASCADE；复合索引 `idx_segments_document_position` |
| `position` | INT | NO | — | 文档内位置序号（与 `document_id` 组成查询索引） |
| `content` | TEXT | NO | — | 分段内容 |
| `word_count` | INT | NO | 0 | 字数 |
| `token_count` | INT | NO | 0 | Token 数 |
| `hit_count` | INT | NO | 0 | 检索命中次数 |

#### 4.3.13 `tools`（工具表）

| 字段 | MySQL 类型 | 可空 | 默认值 | 约束/说明 |
|------|------------|------|--------|-----------|
| `id` | BIGINT | NO | AUTO_INCREMENT | PK |
| `name` | VARCHAR(200) | NO | — | UNIQUE |
| `description` | TEXT | YES | NULL | 工具描述 |
| `type` | VARCHAR(50) | NO | — | `builtin/http_api/custom_function` |
| `status` | VARCHAR(50) | NO | `disabled` | `enabled/disabled/error` |
| `config` | JSON | YES | NULL | 工具配置 |
| `function_definition` | JSON | YES | NULL | Function Calling 定义（OpenAI 格式） |
| `call_count_7d` | INT | NO | 0 | 近 7 天调用次数 |
| `success_rate` | DECIMAL(5,2) | NO | 0.00 | 成功率 % |
| `avg_latency` | INT | NO | 0 | 平均延迟 ms |
| `created_by` | VARCHAR(100) | YES | NULL | 创建者 |

#### 4.3.14 `agents`（Agent 表）

| 字段 | MySQL 类型 | 可空 | 默认值 | 约束/说明 |
|------|------------|------|--------|-----------|
| `id` | BIGINT | NO | AUTO_INCREMENT | PK |
| `name` | VARCHAR(200) | NO | — | Agent 名称 |
| `description` | TEXT | YES | NULL | 描述 |
| `type` | VARCHAR(50) | NO | — | `conversation/tool/analysis/creative/workflow` |
| `status` | VARCHAR(50) | NO | `draft` | `active/inactive/error/draft` |
| `model_id` | BIGINT | YES | NULL | FK → `models.id` ON DELETE SET NULL；`idx_agents_model_id` |
| `config` | JSON | YES | NULL | Agent 完整配置 |
| `success_rate` | DECIMAL(5,2) | NO | 0.00 | 成功率 % |
| `call_count_7d` | INT | NO | 0 | 近 7 天调用次数 |
| `version` | VARCHAR(50) | NO | `v0.1` | 当前版本号 |
| `created_by` | VARCHAR(100) | YES | NULL | 创建者 |

#### 4.3.15 `agent_versions`（Agent 版本表）

| 字段 | MySQL 类型 | 可空 | 默认值 | 约束/说明 |
|------|------------|------|--------|-----------|
| `id` | BIGINT | NO | AUTO_INCREMENT | PK |
| `agent_id` | BIGINT | NO | — | FK → `agents.id` ON DELETE CASCADE；`idx_agent_versions_agent_id` |
| `version` | VARCHAR(50) | NO | — | 版本号 |
| `config` | JSON | YES | NULL | 该版本配置快照 |
| `changelog` | VARCHAR(500) | YES | NULL | 变更说明 |
| `is_current` | TINYINT(1) | NO | 0 | 当前版本标记 |
| `published_by` | VARCHAR(100) | YES | NULL | 发布者 |
| `published_at` | DATETIME | YES | NULL | 发布时间 |

### 4.4 外键删除策略与业务层配合

| 关系 | 数据库 `ondelete` | ORM 级联 | 业务 Service 必须配合 |
|------|-------------------|----------|------------------------|
| `models.provider_id → model_providers.id` | CASCADE | — | 删除供应商时同步删除其下模型，并将关联 `agents.model_id` 置空（保证 SQLite 行为一致） |
| `agents.model_id → models.id` | SET NULL | — | 删除模型前/后清理 `agents.model_id`，不删除 Agent |
| `agent_versions.agent_id → agents.id` | CASCADE | `Agent.versions` `cascade="all, delete-orphan"` | 保证版本随 Agent 删除 |
| `prompt_versions.prompt_id → prompts.id` | CASCADE | 当前 `Prompt.versions` 未声明 ORM cascade（计划要求补齐或 Service 显式删除） | 删除 Prompt 时清理版本记录，SQLite 不依赖数据库级联 |
| `documents.knowledge_base_id → knowledge_bases.id` | CASCADE | `KnowledgeBase.documents` `cascade="all, delete-orphan"` | 删除知识库时清理文档与分段 |
| `segments.document_id → documents.id` | CASCADE | `Document.segments` `cascade="all, delete-orphan"` | 删除文档时清理分段 |
| `segments.knowledge_base_id → knowledge_bases.id` | CASCADE | 关系未声明 ORM cascade | 删除知识库时显式清理 `segments` 或通过文档级联 |
| `user_roles` 两个外键 | CASCADE（兜底） | — | Service 删除用户/角色时显式 DELETE 关联记录 |
| `role_permissions` 两个外键 | CASCADE（兜底） | — | Service 删除角色/权限时显式 DELETE 关联记录 |

### 4.5 索引设计说明

- 唯一字段均建立唯一索引（`uk_*`），既保证约束又支持等值查询。
- 关联表除复合主键外，为反向查询字段补充普通索引（`idx_user_roles_role_id`、`idx_role_permissions_permission_id`）。
- 高频外键查询建立索引：`models.provider_id`、`agents.model_id`、`prompt_versions.prompt_id`、`agent_versions.agent_id`、`documents.knowledge_base_id`、`segments.knowledge_base_id`。
- `segments` 采用复合索引 `(document_id, position)`，同时满足按文档查询及按位置排序；主键 `id` 的顺序在业务层通过 `position` 保证。
- 列表页关键字模糊搜索当前通过 `LIKE` 实现，暂不增加前缀索引；如后续数据量增长，可评估全文索引或搜索引擎。

---

## 五、Redis（NoSQL）设计

### 5.1 键空间总览

| Key 模式 | 数据类型 | Value 示例 | TTL | 写入方 | 读取/消费方 | 说明 |
|----------|----------|------------|-----|--------|-------------|------|
| `captcha:{captcha_id}` | STRING | 4 位大写字母/数字验证码 | 300 秒（5 分钟） | `CaptchaService.create_captcha`（`SET ... EX 300`） | `CaptchaService.verify_captcha`（`GET`） | 校验成功后 `DEL`，一次性使用；不存在/过期返回业务码 10001，错误返回 10002 |
| `auth:blacklist:{jti}` | STRING | `1` | 令牌剩余有效期（秒，≤ 1800） | `AuthService.logout`（`SET ... EX remaining`） | `get_current_user`（检查存在性） | 令牌登出后立即失效；重复登出幂等，不修改原 TTL；剩余时间 ≤0 或旧令牌无 `jti` 时不写入 |

### 5.2 访问流程

**验证码流程：**

1. `POST /api/v1/captcha` 生成 `captcha_id`（UUID）与 4 位验证码；
2. 写入 `captcha:{captcha_id}`，`EX=300`；
3. 登录时 `POST /api/v1/auth/login` 读取并比较，成功后 `DEL`；
4. 键不存在或已过期返回业务码 10001；当前 `CaptchaService.verify_captcha` 未捕获 Redis 连接/命令异常，异常将向上冒泡按服务异常处理（可在后续认证加固中补充兜底）。

**登出黑名单流程：**

1. 登录签发 JWT 增加 `jti`（UUID）、`iat`、`exp`（30 分钟）；
2. `POST /api/v1/auth/logout` 解析当前令牌得到 `jti` 与 `exp`；
3. 计算剩余秒数 `remaining = exp - now`；若 `remaining > 0` 且 `jti` 存在，则 `SET auth:blacklist:{jti} 1 EX remaining`；若键已存在则直接返回成功（不延长 TTL）；
4. 后续请求在 `get_current_user` 中先校验 JWT，再检查 `EXISTS auth:blacklist:{jti}`，命中返回 HTTP 401。

### 5.3 键命名、容量与持久化约定

- 命名格式：`{业务域}:{用途}:{标识}`，全小写使用冒号分层；`captcha:*` 与 `auth:blacklist:*` 为当前唯一两类 Key。
- 所有键必须设置 TTL，避免无限增长；黑名单 TTL 不超过 JWT 有效期（1800 秒）。
- Redis 仅承载瞬时状态，不作为业务数据源；权限不缓存于 Redis，保证权限变更即时生效。
- 本地开发使用 fakeredis（内存实现，进程重启后黑名单与验证码清空，属预期行为）；生产环境使用真实 Redis 并开启持久化（docker-compose 配置 `--appendonly yes`）。
- 后续可选扩展（本期不实现、不预创建）：登录失败计数/锁定（`login:fail:*`）、限流（`rate_limit:*`）、会话列表等，归属方案 B（完整认证加固）。

---

## 六、脚本与初始化数据说明

### 6.1 `script.sql`（MySQL 8.4 建库建表）

- 创建数据库 `chenguang`（`utf8mb4` / `utf8mb4_unicode_ci`），切换至该库。
- 按外键依赖逆序 `DROP TABLE IF EXISTS` 清理 15 张表，再按依赖顺序创建，适合初始化/开发重建环境。
- 所有表使用 InnoDB，字段含中文注释；不使用数据库 ENUM、触发器、存储过程。
- 执行方式（本地有 MySQL 客户端时）：

```bash
mysql -u root -p < docs/design/db/script.sql
mysql -u root -p chenguang < docs/design/db/init_data.sql
```

> 注意：`script.sql` 含 `DROP TABLE` 语句，仅用于初始化/开发环境重建；生产环境首次建库可执行，后续变更应通过 Alembic/迁移流程。

### 6.2 `init_data.sql`（幂等初始化数据）

**执行顺序与主要内容：**

1. **清理废弃权限**：从 `role_permissions` 解除关联后删除 7 个废弃权限码：`agent:*`、`model:*`、`prompt:*`、`knowledge:*`、`tool:*`、`user:update`、`role:assign`。
2. **同步 69 个内置权限点**：按 `PROJECT_SPEC_V2` §4.3.2 顺序 upsert；`code` 已存在时更新 `name`、`description`，不重复插入。
3. **同步内置角色**：
   - `admin`（管理员）：绑定全部 69 个内置权限点；
   - `operator`（运营人员）：绑定 18 个只读权限点（`agent:list/read`、`model:list/read`、`provider:list/read`、`prompt:list/read`、`knowledge:list/read`、`tool:list/read`、`user:list/read`、`role:list/read`、`permission:list/read`）；
   - 每次执行先清理内置角色原有关联再重建，保持确定性基线；**不触碰自定义角色及其权限关联**。
4. **默认管理员**：仅当 `admin` 用户不存在时创建（`admin / 123456`，bcrypt 哈希，`is_superuser=1`），并关联 `admin` 角色。
5. **演示业务数据**（生产可按需跳过本节）：
   - 5 个模型供应商、10 个模型；
   - 4 个 Prompt 及 4 条 `v1.0` 初始版本；
   - 3 个知识库、4 个文档、8 个分段；
   - 4 个工具；
   - 4 个 Agent 及 4 条初始版本。

**幂等策略：**

| 数据 | 幂等键/策略 |
|------|-------------|
| 内置权限 | `code` 唯一键，`INSERT ... ON DUPLICATE KEY UPDATE` |
| 内置角色 | `code` 唯一键 + upsert；角色权限按目录重建 |
| 管理员用户 | `username`/`email` 唯一键，`INSERT IGNORE` |
| 供应商 | `name` 自然键，`LEFT JOIN ... WHERE p.id IS NULL` |
| 模型 | `model_id` 唯一键，`INSERT IGNORE` |
| Prompt / 知识库 / Agent | `name` 自然键，`LEFT JOIN ... WHERE id IS NULL` |
| PromptVersion / AgentVersion | `(prompt_id/agent_id, version)` 自然键，`LEFT JOIN ... WHERE pv.id IS NULL`（顶层连接，避免 MySQL 1093 子查询引用目标表） |
| Document / Segment | `(knowledge_base_id, file_name)`、`(document_id, position)` 自然键，`LEFT JOIN ... WHERE id IS NULL` |
| 工具 | `name` 唯一键，`INSERT IGNORE` |

**执行后校验（示例查询）：**

```sql
SELECT COUNT(*) AS permission_count FROM permissions;  -- 干净库：69
SELECT r.code, COUNT(rp.permission_id) AS perm_count
FROM roles r LEFT JOIN role_permissions rp ON rp.role_id = r.id
WHERE r.code IN ('admin', 'operator') GROUP BY r.code;  -- admin=69, operator=18
SELECT COUNT(*) AS model_count FROM models;             -- 10
SELECT COUNT(*) AS agent_count FROM agents;             -- 4
```

### 6.3 新环境与升级流程

| 场景 | 步骤 |
|------|------|
| 本地开发（SQLite） | `python bootstrap_db.py`（或 `python init_data.py` 自动建表 + 灌入数据） |
| 生产/测试首次部署（MySQL） | 执行 `script.sql` → 执行 `init_data.sql` → 核验权限数量 → 修改默认管理员密码 |
| 已有环境升级（MySQL） | 直接重新执行 `init_data.sql`，幂等同步 69 权限点、内置角色与管理员；清理废弃通配权限；演示数据按自然键跳过已存在项 |
| 代码侧权限目录升级 | 更新 `src/core/permission_catalog.py`（单一数据源）→ 更新 `init_data.py`/`init_data.sql` → 重新同步 |

> 说明：本期代码实现阶段需按 `数据库设计-plan.md` Task 1 在 `src/infra/database.py` 开启 SQLite `PRAGMA foreign_keys=ON`，并按 Task 4 让供应商/模型删除 Service 显式维护 `agents.model_id` 与关联模型；SQL 脚本的数据库级联作为 MySQL 环境的兜底，不替代业务层清理逻辑。

---

## 七、安全、性能与可维护性

### 7.1 安全

1. 密码仅存 bcrypt 哈希（`hashed_password`），`init_data.sql` 中管理员哈希对应默认密码 `123456`，首次登录后应修改/上线前重置。
2. 令牌不固化权限清单；权限变更通过数据库实时读取，降低权限变更延迟与令牌泄露影响面。
3. JWT 登出使用 Redis 黑名单并设置 TTL，避免令牌在有效期内被继续使用。
4. RBAC 关联表采用复合主键防重；内置角色/权限受业务层保护；SQL 脚本不授予应用账号 DDL/超级权限（生产需单独配置最小权限账号）。
5. `api_key` 字段当前按模型注释为「加密存储」，建议上线前由应用层加密后写入；脚本仅定义字段，不写入真实密钥。
6. `init_data.sql` 中的演示密钥（`sk-demo-*`）仅用于本地演示，生产环境应跳过演示数据节并替换为真实密钥管理方案。

### 7.2 性能与可维护性

- 鉴权依赖按请求读取 `users → roles → permissions`，ORM 使用 `lazy="selectin"`，避免 N+1；不引入跨请求权限缓存，保证即时生效。
- 列表查询通过 `PageParams` 限制 `page_size ≤ 100`，避免无条件全表拉取；复合索引 `segments(document_id, position)` 支持分段顺序读取。
- JSON 字段只保存结构化配置对象/数组，不存二进制大对象；文档原文件存放于 MinIO，数据库只保存 `minio_path`。
- 状态枚举值集中在应用 Schema/Service 校验，数据库不使用 ENUM，便于后续扩展状态。
- 时间字段统一 `DATETIME`，当前 ORM 使用本地时间；建议上线后统一 UTC 存储、前端按本地时区展示。

### 7.3 已知实现配合项（设计层提醒）

| 事项 | 要求 |
|------|------|
| SQLite 外键 | `src/infra/database.py` 连接事件执行 `PRAGMA foreign_keys=ON`（兜底） |
| 显式关联清理 | 删除供应商/模型/Prompt/知识库/文档，以及删除用户/角色/权限时，Service 层显式处理关联与子表记录 |
| 内置数据保护 | 删除 `admin`/`operator` 角色、删除内置 69 权限点、删除当前登录用户自身均须在 Service 层拒绝 |
| 旧令牌兼容 | 升级前不含 `jti` 的令牌在 30 分钟有效期内仍可校验；登出时无法写入黑名单，自然过期 |

---

## 八、风险与待确认事项

| 编号 | 事项 | 影响 | 处理建议 |
|------|------|------|----------|
| R-01 | 升级前 JWT 不含 `jti` | 旧令牌登出后无法立即撤销，最长 30 分钟后自然过期 | 可接受；上线后重新登录即签发新令牌 |
| R-02 | 本地 fakeredis 重启丢黑名单 | 本地开发环境重启后旧令牌可能恢复可用 | 仅开发环境；生产使用真实 Redis |
| R-03 | SQLite 默认未启用外键动作 | 仅依赖 ORM cascade/Service 清理；漏清理会产生孤立关联 | 按计划开启 `PRAGMA foreign_keys=ON`，Service 显式清理并加回归测试 |
| R-04 | 对话日志/数据统计/API 密钥/审计/告警/系统配置无后端表 | 这些页面仅前端占位，无法持久化 | 后续实现模块时按本报告规范补充表与接口并登记权限目录 |
| R-05 | `api_key` 明文/演示密钥 | 存在泄露风险 | 上线前应用层加密；演示数据仅限本地 |
| R-06 | 默认管理员密码 `123456` | 弱口令风险 | 首次部署强制修改；生产初始化后重置哈希 |
| R-07 | `init_data.sql` 含演示业务数据 | 生产导入时可能带入示例供应商/Agent | 生产环境仅执行第 1~4 节，或按注释跳过第 5 节 |
| R-08 | 时间字段本地时区与 UTC 约定 | 跨时区部署可能产生歧义 | 应用层统一 UTC 或明确时区配置，前端负责本地化展示 |

---

## 九、交付物与文件清单

| 文件 | 说明 |
|------|------|
| `docs/design/db/script.sql` | MySQL 8.4 建库、15 张表 DDL（含注释、索引、外键、默认值） |
| `docs/design/db/init_data.sql` | 幂等初始化数据脚本（69 权限、内置角色、管理员、演示数据） |
| `docs/design/db/conceptual-er.png` / `.html` | 概念设计模型 ER 图（1760×1240 SVG，3× PNG 5280×3720） |
| `docs/design/db/physical-er.png` / `.html` | 物理设计模型 ER 图（2040×1560 SVG，2× PNG 4080×3120） |
| `docs/design/db/DATABASE_DESIGN_REPORT.md` | 本报告 |

**参考文档：**

- `docs/prd/PROJECT_SPEC_V2.md`
- `docs/design/plans/数据库设计-plan.md`
- `docs/design/plans/RBAC核心模块-plan.md`
- `docs/design/plans/认证模块-plan.md`
- 各业务模块计划书（Agent、模型、Prompt、知识库、工具、用户/角色/权限等）
