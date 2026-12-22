# 智能助手模块实施计划（Assistant Chatbot MVP）

**Goal:** 新增「智能助手」模块（`/api/v1/assistant/**` + `/assistant` 页面），提供一次非流式的大模型问答能力，接入 RBAC 权限点 `assistant:chat`；不做记忆、RAG、Tool、MCP，不建数据表。

**Architecture:** 后端新增 `src/modules/assistant`（无表，故不含 `model.py` / `repository.py`），复用 `ModelRepository` 读取平台已有模型；由 `openai.AsyncOpenAI` 调用 OpenAI 兼容的 `chat.completions`。凭证优先级：平台供应商真实密钥 > 环境变量 `OPENAI_*` > 未配置报错。前端 `services/` 层按 `VITE_USE_MOCK` 分发 Mock/真实实现，页面通过 `PermissionGuard` 与菜单权限控制。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、OpenAI Python SDK、pytest/pytest-asyncio、React 19 + TypeScript + Vite。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §5（智能助手为后续规划，须接入 RBAC，预留 `assistant:*` 命名空间）、§4.3.2/§4.3.3（权限目录与接口映射约定）。

---

## Global Constraints

- 只实现 MVP：**一次非流式调用**，`POST /assistant/chat` 直接返回完整回复；不做流式、记忆持久化、RAG、Tool/MCP。
- 不新增数据表、不新增/修改既有表字段、不引入 Alembic 迁移。
- 系统提示词由服务端固定注入，客户端 `ChatMessage` 仅允许 `user` / `assistant`，避免提示词越权。
- 权限单一数据源：`src/core/permission_catalog.py` 新增 `assistant:chat`，目录 69 → 70；`operator` 只读基线保持 18 项不变。
- 统一信封 `ResponseSchema{code,message,data}`；业务错误 `BizException(code, message)` 走 HTTP 200 + 业务码，401/403 走统一异常处理器。
- 前端消息不落库，刷新即清空；请求携带完整历史（前端仅 `user` / `assistant`）。

## Review Focus

- 无 `assistant:chat` 的用户（含 operator）访问 `/api/v1/assistant/models`、`/assistant/chat` → 403，前端菜单隐藏、直达路由显示 403。
- 仅配置 `sk-demo-*` 供应商且未设置 `OPENAI_API_KEY` → 业务码 52001 中文提示，不泄露密钥。
- 供应商凭证缺失时回落环境变量：忽略页面所选模型，响应 `source="env"` 并在前端提示实际模型。
- 指定不可用/不存在的 `model_id` → 52002；模型调用异常 → 52003；超时 → 52004；空回复 → 52005。
- `messages` 为空、超过 20 条、单条超过 4000 字 → 422（Pydantic 校验层拦截）。
- 权限点新增会牵动数量断言与文档计数，需一次性同步，避免回归变红。

---

## 一、模块边界

| 类型 | 内容 |
|------|------|
| 上游依赖 | RBAC 核心模块（`require_permission("assistant:chat")`）、模型管理模块（`models` / `model_providers` 数据） |
| 下游依赖 | 前端 `pages/assistant/Chat.tsx`、`layouts/DashboardLayout.tsx` 菜单、`App.tsx` 路由 |
| 不负责 | 模型/供应商维护（模型管理模块）、对话日志落库（对话日志模块）、流式通道（后续演进） |

## 二、架构设计

### 2.1 接口清单

| 方法 | 路径 | 权限码 | 说明 |
|------|------|--------|------|
| GET | `/api/v1/assistant/models` | `assistant:chat` | 可选模型列表（仅 `status=available`，默认模型置前） |
| POST | `/api/v1/assistant/chat` | `assistant:chat` | 单次非流式问答 |

### 2.2 请求/响应契约

`GET /assistant/models` 的 `data`：

```json
[
  {"id": 1, "name": "GPT-4o", "model_id": "gpt-4o", "provider_name": "OpenAI", "is_default": true}
]
```

`POST /assistant/chat` 请求：

```json
{
  "model_id": 1,
  "messages": [
    {"role": "user", "content": "你好，介绍一下你自己"},
    {"role": "assistant", "content": "我是辰光 Agent 平台的智能助手。"},
    {"role": "user", "content": "你能做什么？"}
  ]
}
```

`POST /assistant/chat` 成功响应 `data`：

```json
{
  "reply": "我可以进行简单的多轮问答。",
  "model_name": "GPT-4o",
  "model_code": "gpt-4o",
  "source": "provider",
  "usage": {"prompt_tokens": 32, "completion_tokens": 48, "total_tokens": 80}
}
```

业务错误（HTTP 200 + 业务码）：

| 业务码 | 含义 |
|--------|------|
| 52001 | 未配置可用模型 API Key（供应商为占位密钥且未设置 `OPENAI_API_KEY`） |
| 52002 | 模型不存在或不可用 |
| 52003 | 模型调用失败 |
| 52004 | 模型响应超时 |
| 52005 | 模型未返回内容 |

### 2.3 凭证与调用策略

| 优先级 | 条件 | 客户端配置 | 实际模型 | 响应 `source` |
|--------|------|-----------|----------|---------------|
| 1 | 平台模型所属供应商 `api_key` 非空且不以 `sk-demo-` 开头、`endpoint` 非空 | `api_key=provider.api_key`、`base_url=provider.endpoint` | `model.model_id` | `provider` |
| 2 | `settings.OPENAI_API_KEY` 非空 | `api_key=settings.OPENAI_API_KEY`、`base_url=settings.OPENAI_BASE_URL` | `settings.OPENAI_MODEL`（忽略页面所选模型） | `env` |
| 3 | 均不满足 | — | — | 抛 52001 |

调用参数：`temperature=0.7`、`max_tokens=1024`、`timeout=ASSISTANT_TIMEOUT_SECONDS`。

## 三、权限与菜单设计

| 项 | 变更 |
|----|------|
| 权限点 | 新增 `assistant:chat`（名称「使用智能助手」，说明「进入智能助手并发送对话」），插入位置：权限管理组之后、前端页面级权限之前；目录 69 → 70 |
| 内置角色 | `admin` 自动获得全部 70 项；`operator` 只读集合保持 18 项，不含 `assistant:chat` |
| 菜单目录 | `MENU_CATALOG` 在 `dashboard` 之后新增 `assistant` → `/assistant`（`platform` 分组，权限 `assistant:chat`），菜单 15 → 16 |
| 前端常量 | `app/src/constants/permissions.ts` 新增 `assistant` 分组（1 项），`page` 组保持 6 项 |
| 前端路由 | `/assistant` 由 `PermissionGuard permissions={['assistant:chat']}` 包裹 |

## 四、UI 设计

页面 `app/src/pages/assistant/Chat.tsx`：

| 区域 | 内容 | 交互 |
|------|------|------|
| 顶部栏 | 标题「智能助手」、模型 `Select`（默认选中 `is_default`）、「清空对话」 | 模型加载失败提示；清空后回到空态欢迎语 |
| 消息区 | `user` / `assistant` 气泡；空态欢迎语；发送中「正在思考...」 | 发送中禁用发送按钮；错误在消息区上方展示 |
| 底部输入 | `Textarea` + 发送按钮 | Enter 发送、Shift+Enter 换行；空内容禁用发送 |

- 请求携带完整 `messages`（仅 `user` / `assistant`）；成功后追加助手回复。
- 响应 `source === "env"` 时提示「当前由环境变量模型 xxx 生成」。
- 不做任何持久化，刷新后消息清空（符合 MVP）。

## 五、实施任务

- [ ] **T0** 落地本计划文档。
- [ ] **T1** 依赖与配置：`requirements.txt` 登记 `openai`；`Settings` 新增 `OPENAI_API_KEY/OPENAI_BASE_URL/OPENAI_MODEL/ASSISTANT_TIMEOUT_SECONDS`；`.env.example` 同步。
- [ ] **T2** 后端模块：`src/modules/assistant/{__init__,schema,service,api}.py`，`src/main.py` 注册路由。
- [ ] **T3** 权限点与菜单目录：`permission_catalog.py`（70 项）、`rbac/model.py:MENU_CATALOG`（16 项）。
- [ ] **T4** 后端测试：新增 `test/test_assistant_api.py`；同步 `test_permission_catalog.py`、`test_init_sync.py`、`test_api_permission_map.py`、`test_rbac_service.py` 的数量断言。
- [ ] **T5** 前端服务层：`services/types/assistant.ts`、`services/api/assistant.ts`、`services/mock/assistant.ts`、`services/assistant.ts`。
- [ ] **T6** 前端页面与权限接入：`pages/assistant/{Chat.tsx,index.ts}`、`App.tsx`、`DashboardLayout.tsx`、`constants/permissions.ts`。
- [ ] **T7** 前端测试：新增 `docs/test/frontend/assistant.test.tsx`，更新 `permissions.test.ts` 计数。
- [ ] **T8** 文档计数同步：`PERMISSION_CATALOG.md`、`API_PERMISSION_MAP.md`、`README.md`、`CONSTRAINTS_AND_INIT_SYNC.md`。
- [ ] **T9** 全量验证（见第六节）。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| ASST-01 | 接口鉴权 | 无 token → 401；有登录缺 `assistant:chat` → 403 |
| ASST-02 | 模型列表 | 仅返回 `available` 模型，默认模型置前，字段精简 |
| ASST-03 | 对话成功 | 返回 `reply` 与 `usage`；发送给模型的首条消息为 `system` |
| ASST-04 | 凭证兜底 | 占位密钥 + 未配置 env → 52001；配置 env → `source="env"` |
| ASST-05 | 参数校验 | 空/超 20 条/单条超 4000 字 → 422；模型不存在 → 52002 |
| ASST-06 | 异常映射 | `OpenAIError` → 52003；超时 → 52004；空回复 → 52005 |
| ASST-07 | 权限同步 | 目录 70 项；`admin` 70 项、`operator` 18 项；菜单 16 项 |
| ASST-08 | 前端页面 | 菜单受 `assistant:chat` 控制；可切换模型、收发消息、清空对话、错误提示 |
| ASST-09 | 回归 | `pytest -q` 全绿；`npm test`/`npm run lint`/`npm run build` 通过 |

## 七、后续演进（本期不做）

| 方向 | 说明 |
|------|------|
| 流式输出 | 新增 `POST /assistant/chat/stream`（SSE），前端逐字渲染 |
| 会话记忆 | 新增 `assistant_conversations` / `assistant_messages` 表，落库与历史会话列表 |
| RAG | 关联知识库模块，检索分段后拼装上下文 |
| Tool / MCP | 通过 Agent 模块的工具编排与 MCP 客户端扩展函数调用 |
| Prompt 管理 | 支持选择 `prompts` 表中的系统提示词与版本 |
| Token 计费 | 基于 `usage` 与模型价格统计到「数据统计」模块 |
