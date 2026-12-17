# 知识库模块实施计划（Knowledge）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为知识库模块（`/api/v1/knowledge-bases/**`）接入细粒度权限码（12 个），并在前端知识库列表/详情/文档/分段/测试页实现按钮级权限显隐与路由守卫。

**Architecture:** 复用现有 `src/modules/knowledge` 五件套与 `knowledge_bases`、`documents`、`segments` 三张表；API 层通过 `require_permission` 声明权限点；上传文档使用 MinIO（现有 `minio_client`），处理状态与分段逻辑保持不变；前端测试页需同时具备 `knowledge:read` 与 `knowledge:retrieval_test`。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、MinIO、pytest/pytest-asyncio、React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §4.3.2（知识库）、§4.3.3（知识库）、§4.3.3（前端联动说明）、§4.5.3、§4.5.4

---

## Global Constraints

- 接口权限：`POST /knowledge-bases` → `knowledge:create`；`GET /knowledge-bases` → `knowledge:list`；`GET /knowledge-bases/{kb_id}` → `knowledge:read`；`PUT /knowledge-bases/{kb_id}` → `knowledge:update`；`PUT /knowledge-bases/{kb_id}/config` → `knowledge:config`；`DELETE /knowledge-bases/{kb_id}` → `knowledge:delete`；`POST /knowledge-bases/{kb_id}/documents` → `knowledge:doc_upload`；`GET /knowledge-bases/{kb_id}/documents` → `knowledge:read`；`DELETE /knowledge-bases/{kb_id}/documents/{doc_id}` → `knowledge:doc_delete`；`POST /knowledge-bases/{kb_id}/documents/{doc_id}/retry` → `knowledge:doc_retry`；`GET /knowledge-bases/{kb_id}/documents/{doc_id}/segments` → `knowledge:read`；`GET /knowledge-bases/{kb_id}/segments` → `knowledge:read`；`PUT /knowledge-bases/{kb_id}/segments/{seg_id}` → `knowledge:segment_update`；`DELETE /knowledge-bases/{kb_id}/segments/{seg_id}` → `knowledge:segment_delete`；`POST /knowledge-bases/{kb_id}/retrieval-test` → `knowledge:retrieval_test`。
- 请求/成功响应结构、上传与分段字段保持不变；参数范围（`chunk_size` 100~2000、`chunk_overlap` 0~500、`top_k` 1~20、`similarity_threshold` 0~1）保持不变。
- 前端路由：`/knowledge` → `knowledge:list`；`/knowledge/create` → `knowledge:create`；`/knowledge/:id`、`/knowledge/:id/documents`、`/knowledge/:id/segments` → `knowledge:read`；`/knowledge/:id/test` → `knowledge:read` + `knowledge:retrieval_test`。
- 前端按钮：新建 `knowledge:create`、删除 `knowledge:delete`、上传文档 `knowledge:doc_upload`、删除文档 `knowledge:doc_delete`、重试文档 `knowledge:doc_retry`、保存配置 `knowledge:config`、编辑分段 `knowledge:segment_update`、删除分段 `knowledge:segment_delete`、执行检索测试 `knowledge:retrieval_test`。
- 无权限按钮不渲染；403 不登出；401 跳登录。
- 不新增依赖；不新增/修改表字段。

## Review Focus

- 拥有 `knowledge:read` 但无 `knowledge:retrieval_test` 的用户访问 `/knowledge/:id/test` → 403 页面。
- 知识库文档路径（`doc_id` 不属于 `kb_id`）删除/重试 → 既有校验返回错误，不越权操作其他知识库文档。
- 删除知识库后其文档与分段无残留；删除文档后其分段无残留（SQLite 环境）。
- 上传不支持的文件类型 → 既有校验错误，不写入 MinIO 或数据库。
- 检索测试 `top_k`/阈值越界 → 参数校验错误，不返回 500。

---

## 一、模块边界

| 类型 | 内容 |
|------|------|
| 上游依赖 | RBAC 核心模块（`require_permission`）、MinIO 客户端、Redis（可选缓存，现有方式不变） |
| 下游依赖 | Agent 配置（引用 `knowledgeBaseIds`）、前端 `pages/knowledge/*`、`pages/Dashboard.tsx`（创建入口） |
| 不负责 | 文档解析/向量化实现改造、真实向量检索算法（沿用现有 Service 占位/实现） |

## 二、架构设计

### 2.1 接口-权限映射

| 方法 | 路径 | 权限码 |
|------|------|--------|
| POST | `/api/v1/knowledge-bases` | `knowledge:create` |
| GET | `/api/v1/knowledge-bases` | `knowledge:list` |
| GET | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:read` |
| PUT | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:update` |
| PUT | `/api/v1/knowledge-bases/{kb_id}/config` | `knowledge:config` |
| DELETE | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:delete` |
| POST | `/api/v1/knowledge-bases/{kb_id}/documents` | `knowledge:doc_upload` |
| GET | `/api/v1/knowledge-bases/{kb_id}/documents` | `knowledge:read` |
| DELETE | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}` | `knowledge:doc_delete` |
| POST | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/retry` | `knowledge:doc_retry` |
| GET | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/segments` | `knowledge:read` |
| GET | `/api/v1/knowledge-bases/{kb_id}/segments` | `knowledge:read` |
| PUT | `/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:segment_update` |
| DELETE | `/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:segment_delete` |
| POST | `/api/v1/knowledge-bases/{kb_id}/retrieval-test` | `knowledge:retrieval_test` |

### 2.2 关键配置

- 分段策略：`chunk_method`（`fixed`/`sentence`/`paragraph`）、`chunk_size`（默认 500）、`chunk_overlap`（默认 50）。
- 检索策略：`retrieval_strategy`（`vector`/`fulltext`/`hybrid`）、`top_k`（默认 5）、`similarity_threshold`（默认 0.7）。
- 文档状态：`pending`/`processing`/`completed`/`failed`；知识库状态：`empty`/`indexing`/`ready`/`error`。
- 文件类型：`pdf`/`docx`/`md`/`txt`/`html`/`csv`。

## 三、UI 设计

页面（原型见 `docs/design/prototypes/knowledge*.html`）：

| 页面 | 关键布局/字段 | 操作与权限 |
|------|---------------|------------|
| 列表 `pages/knowledge/List.tsx` | 统计卡；搜索；表格/卡片：名称、描述、状态、文档数、分段数、向量模型、创建者、更新时间 | 新建 `knowledge:create`；删除 `knowledge:delete` |
| 创建 `pages/knowledge/Create.tsx` | 分区表单：基本信息（名称、描述、向量模型）、分段策略（方式、大小、重叠）、检索策略（策略、topK、阈值） | 保存 `knowledge:create` |
| 详情 `pages/knowledge/Detail.tsx` | 概览卡；Tabs：基本信息、配置（分段/检索策略）、文档入口 | 保存配置 `knowledge:config`；查看 `knowledge:read` |
| 文档 `pages/knowledge/Documents.tsx` | 上传区（拖拽/选择）；表格：文件名、类型、大小、状态、分段数、字数、上传者、处理时间、操作 | 上传 `knowledge:doc_upload`；删除 `knowledge:doc_delete`；重试 `knowledge:doc_retry` |
| 分段 `pages/knowledge/Segments.tsx` | 分段列表：序号、内容摘要、字数、Token、命中次数；编辑弹窗/抽屉 | 编辑 `knowledge:segment_update`；删除 `knowledge:segment_delete` |
| 测试 `pages/knowledge/Test.tsx` | 查询输入、策略/topK/阈值参数、结果列表（内容、得分、来源） | 执行检索 `knowledge:retrieval_test`（路由已要求 `read + retrieval_test`） |

- 文档状态徽标：completed 绿、processing/pending 黄、failed 红。
- 上传进度、失败原因展示；长文件名截断。
- 分段内容摘要用 2 行截断，弹窗内显示完整内容并支持编辑。

## 四、数据库设计（模块视角）

```mermaid
erDiagram
    KNOWLEDGE_BASES ||--o{ DOCUMENTS : contains
    DOCUMENTS ||--o{ SEGMENTS : split_into
    KNOWLEDGE_BASES ||--o{ SEGMENTS : owns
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
```

- `documents.knowledge_base_id → knowledge_bases.id`、`segments.document_id → documents.id`（`ondelete=CASCADE`，ORM `cascade="all, delete-orphan"`）；`segments.knowledge_base_id → knowledge_bases.id` 仅数据库外键，ORM 关系未声明，需在 `delete_kb` 中显式清理 `segments`（或依赖 `Document.segments` ORM 级联），SQLite 下不能仅依赖数据库外键。
- `knowledge_bases.document_count`、`segment_count` 为冗余计数，由 Service 维护。
- 文件实体存 MinIO，`documents.minio_path` 记录路径。
- 不新增表/字段。

## 五、实施任务

### Task 1: 接口接入权限码

**Files:** Modify `src/modules/knowledge/api.py`; Test `test/test_knowledge_api_permissions.py`

- [ ] 按 §2.1 为 15 个接口添加 `require_permission`（同一路由多个方法分别声明）。
- [ ] 测试：无 token 全部 401；仅 `knowledge:list` 用户 `GET /knowledge-bases` → 200，`POST /knowledge-bases`、`POST .../documents`、`PUT .../config`、`POST .../retrieval-test` → 403；`knowledge:read` 用户可访问详情/文档/分段列表。
- [ ] 提交：`git add src/modules/knowledge/api.py test/test_knowledge_api_permissions.py`。

### Task 2: 业务回归测试

**Files:** Test `test/test_knowledge_regression.py`

- [ ] 测试：创建知识库 → 更新配置 → 上传文档（mock MinIO/文件）→ 文档/分段列表 → 编辑/删除分段 → 删除文档后分段清理 → 删除知识库后文档/分段无残留；`top_k` 越界返回参数校验错误；文档不属于该知识库返回既有错误。
- [ ] 运行 `pytest test/test_knowledge_regression.py -v`；若 MinIO 不可用则用 mock/跳过并记录。
- [ ] 提交：`git add test/test_knowledge_regression.py`。

### Task 3: 前端知识库页面权限控制

**Files:** Modify `app/src/pages/knowledge/{List,Create,Detail,Documents,Segments,Test}.tsx`、`app/src/pages/Dashboard.tsx`（创建入口）; Test `npm run lint`/`npm run build` + 手工

- [ ] `List.tsx`：新建 `knowledge:create`、删除 `knowledge:delete`。
- [ ] `Create.tsx`：保存 `knowledge:create`。
- [ ] `Detail.tsx`：保存配置 `knowledge:config`。
- [ ] `Documents.tsx`：上传 `knowledge:doc_upload`、删除 `knowledge:doc_delete`、重试 `knowledge:doc_retry`。
- [ ] `Segments.tsx`：编辑 `knowledge:segment_update`、删除 `knowledge:segment_delete`。
- [ ] `Test.tsx`：执行检索按钮 `knowledge:retrieval_test`（路由已要求 `read + retrieval_test`）。
- [ ] `Dashboard.tsx`：创建知识库快捷入口 `knowledge:create`。
- [ ] 路由守卫按 §Global Constraints（`App.tsx` 统一配置）。
- [ ] 手工验证只读视角与超管视角；lint/build 通过。
- [ ] 提交：`git add app/src/pages/knowledge app/src/pages/Dashboard.tsx`。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| KB-01 | 接口鉴权 | 15 个接口按映射表校验；无 token 全部 401 |
| KB-02 | 无权限操作 | 只读用户写操作/检索测试 403 |
| KB-03 | 业务回归 | 知识库/文档/分段/检索测试行为不变 |
| KB-04 | 级联 | 删除文档/知识库后分段/文档无残留 |
| KB-05 | 前端路由与按钮 | 多权限路由（test 页）守卫正确；按钮按权限显隐 |
| KB-06 | 质量 | lint/build 通过 |
