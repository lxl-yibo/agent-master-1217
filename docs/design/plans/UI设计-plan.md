# UI 设计计划书（UI Design）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 以静态页面原型（HTML + CSS + JavaScript）沉淀辰光 Agent 平台的视觉系统、页面结构、组件规范、交互与权限态表现，覆盖全部 PC 端业务页面。

**Architecture:** 原型文件为独立可打开的静态 HTML（内联 CSS/JS，不依赖构建工具），设计令牌与通用布局抽为 `docs/design/prototypes/assets/` 下的共享样式/脚本；页面按模块一页一文件，与 `app/src/pages/**` 路由一一对应；原型仅用于评审与前端实现参照，不承载真实接口逻辑。

**Tech Stack:** HTML5、CSS3（CSS 变量 + Grid/Flex，无框架依赖）、原生 JavaScript（交互与 Mock 数据）；视觉基线沿用 `docs/ui/v1~v9_*.html`（配色/排版权威），`docs/design/ui/ChenguangAgentDesign.md` 仅作历史参考。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §4.5、§7.2、§8.2；视觉基线 `docs/ui/v1~v9_*.html`（配色/排版权威），`docs/design/ui/ChenguangAgentDesign.md` 仅作历史参考

---

## Global Constraints

- 仅 PC 端浏览器，不做移动端/小程序适配；最小设计宽度 1280px，主区最小宽度 1024px。
- 原型文件只写静态 HTML/CSS/JS，**不写 React/TypeScript 业务代码**；实现代码由后续开发阶段按本计划执行。
- 配色与令牌沿用现有原型：深色侧边栏 `#0F172A`、主背景 `#F1F5F9`、卡片 `#FFFFFF`、主色 `#2563EB`、成功 `#10B981`、警告 `#F59E0B`、危险 `#EF4444`；字号基准 16px、行高 1.5。
- 视觉基线以 `docs/ui/v1~v9_*.html` 的配色与排版为准（深色侧边栏、主色蓝等令牌以第一章为准）；`docs/design/ui/ChenguangAgentDesign.md` 仅作为历史设计说明参考，其早期配色（`#2C3E50/#EFA47F` 等）不作为实现依据。
- 所有受保护页面必须呈现 4 种状态：加载中、空数据、加载失败、无权限（403）。
- 操作按钮按权限**隐藏**而非禁用；删除按钮红色文本且需二次确认弹窗。
- 表单校验在失焦（blur）与提交时触发，错误文案就近展示；搜索输入 500ms 防抖或回车触发。
- 可访问性：正文对比度 ≥ 4.5:1；语义化标签；支持 `prefers-reduced-motion`；可键盘操作。
- 原型页面中的权限演示使用 URL 参数或页面顶部开关切换「管理员 / 只读用户 / 未登录」三种视角（仅原型内演示，不进入生产实现）。

## Review Focus

- 只读用户直接输入受限路由 → 展示 403 页面而非空白或跳转登录。
- 列表为空 / 请求失败 / 加载中 → 有明确占位、重试按钮或骨架屏。
- 长文本（Agent 描述、Prompt 内容、文档名）→ 不撑破表格/卡片，使用截断 + title 提示。
- 键盘导航与弹窗焦点捕获 → Tab 顺序合理、Esc 关闭弹窗。
- 401 与 403 的视觉区分 → 401 跳登录页，403 停留当前页并提示无权限。

---

## 一、设计系统（Design Tokens）

| 维度 | 决策 |
|------|------|
| 颜色 | 侧边栏 `#0F172A`；主背景 `#F1F5F9`；卡片 `#FFFFFF`；边框 `#E2E8F0`；正文 `#1E293B`；次要文字 `#64748B`；主色 `#2563EB`；强调浅色 `#DBEAFE`；成功 `#10B981`；警告 `#F59E0B`；危险 `#EF4444` |
| 字体 | 系统无衬线栈：`-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`；数字使用等宽可选 |
| 排版 | 页面标题 30~32px/1.2 加粗；区块标题 18~20px；正文 14~16px；辅助文字 12~14px；表格行高 44~52px |
| 间距 | 基础单位 4px；页面内边距 24px；卡片内边距 16px；表单控件间距 16px；区块间距 24px |
| 圆角/阴影 | 卡片圆角 8px、阴影 `0 1px 3px rgba(15,23,42,.08)`；按钮/输入框圆角 6px；徽标圆角 999px |
| 布局 | 侧边栏固定宽 240px；顶栏高 56px；主内容区自适应；列表页采用「页头 + 统计卡 + 过滤栏 + 表格 + 分页」 |
| 图标 | 使用线性图标（开发实现用 lucide-react），原型用内联 SVG |

### 1.1 通用组件规范

| 组件 | 规范 |
|------|------|
| 侧边栏 | 品牌区 + 分组菜单；选中项主色高亮 + 左侧 3px 指示条；系统管理为可折叠父级分组（任一子项可见即显示） |
| 面包屑 | 灰色文字，层级用 `>` 分隔；最后一级为当前页 |
| 统计卡 | 标题 + 主数值 + 变化趋势/说明 + 图标；4 列栅格（≥1280px） |
| 数据表格 | 固定表头；行悬浮高亮；行点击进入详情（除操作列）；操作列按钮在行 hover 时显示；删除为红色文字无背景 |
| 分页器 | 显示总数、页码、每页条数（10/20/50）；上一页/下一页禁用态 |
| 表单 | 标签在上、控件在下；必填星号；错误红色文案；保存按钮 loading 态防重复提交 |
| 弹窗 | 居中模态、遮罩、Esc 关闭、焦点捕获；危险操作确认弹窗确认按钮为红色 |
| 徽标（Badge） | 状态色：绿色=正常/启用/已发布，灰色=草稿/禁用，黄色=处理中/警告，红色=失败/错误，蓝色=默认/信息 |
| 提示（Toast） | 右上角，成功/错误/信息三类，3~5 秒自动消失；403 提示「无权限执行该操作」 |
| 空状态 | 插画/图标 + 说明 + 主操作按钮（若用户有创建权限） |
| 加载态 | 列表骨架屏或居中 Spinner；按钮内联 loading |
| 无权限页（403） | 大号 403、说明「无权访问该页面」、返回工作台按钮；不跳转登录 |

## 二、页面清单与原型映射

| 模块 | 页面/路由 | 现有参考原型 | 计划原型文件（docs/design/prototypes/） |
|------|-----------|--------------|------------------------------------------|
| 认证 | `/login` 登录 | — | `login.html` |
| 工作台 | `/` 工作台 | `docs/ui/v1_dashboard.html` | `dashboard.html` |
| 个人 | `/profile`、`/settings` | — | `profile.html`、`settings.html` |
| Agent | `/agents`、`/agents/create`、`/agents/:id`、`/agents/:id/edit`、`/agents/:id/test`、`/agents/:id/versions`、`/agents/:id/monitor` | `docs/ui/v2_agents.html` | `agents.html`、`agent-form.html`、`agent-detail.html`、`agent-test.html`、`agent-versions.html`、`agent-monitor.html` |
| 模型 | `/models`、`/models/create`、`/models/:id/edit`、`/models/:id/test`、`/models/providers` | `docs/ui/v3_models.html` | `models.html`、`model-form.html`、`model-test.html`、`providers.html` |
| Prompt | `/prompts`、`/prompts/create`、`/prompts/:id/edit`、`/prompts/:id/versions` | `docs/ui/v4_prompts.html` | `prompts.html`、`prompt-form.html`、`prompt-versions.html` |
| 知识库 | `/knowledge`、`/knowledge/create`、`/knowledge/:id`、`/knowledge/:id/documents`、`/knowledge/:id/segments`、`/knowledge/:id/test` | `docs/ui/v5_kb.html` | `knowledge.html`、`knowledge-create.html`、`knowledge-detail.html`、`knowledge-documents.html`、`knowledge-segments.html`、`knowledge-test.html` |
| 工具 | `/tools`、`/tools/create`、`/tools/:id` | `docs/ui/v6_tools.html` | `tools.html`、`tool-form.html`、`tool-detail.html` |
| 对话日志 | `/conversations`、`/conversations/:id` | `docs/ui/v7_conversations.html` | `conversations.html`、`conversation-detail.html` |
| 数据统计 | `/analytics`、`/analytics/costs`、`/analytics/evaluation` | `docs/ui/v8_analytics.html` | `analytics-usage.html`、`analytics-costs.html`、`analytics-evaluation.html` |
| 系统管理 | `/system/users`、`/system/roles`、`/system/permissions`、`/system/api-keys`、`/system/audit`、`/system/alerts`、`/system/settings` | `docs/ui/v9_system.html` | `system-users.html`、`system-roles.html`、`system-permissions.html`、`system-api-keys.html`、`system-audit.html`、`system-alerts.html`、`system-settings.html` |
| 异常 | `/403`（组件态） | — | `forbidden.html` |
| 共享资源 | 设计令牌、布局、组件样式、Mock 数据、原型交互脚本 | — | `assets/tokens.css`、`assets/layout.css`、`assets/components.css`、`assets/prototype.js`、`assets/mock-data.js` |

> 现有 `docs/ui/v1~v9_*.html` 作为视觉基线保留；新原型统一放在 `docs/design/prototypes/`，不覆盖历史文件。

## 三、全局布局规范

```text
+--------------+--------------------------------------------------------------+
| 侧边栏 240px  | 顶栏 56px：面包屑 + 右侧用户/退出                              |
| 品牌 Logo     +--------------------------------------------------------------+
| 工作台        | 页面标题区（标题 + 描述 + 主操作按钮）                            |
| Agent管理     | 统计卡区（4 列，可选）                                          |
| 模型管理      | 过滤栏（搜索框 + 状态筛选 + 重置）                                |
| Prompt管理    | 内容区（表格 / 表单 / 详情 / 标签页）                             |
| 知识库        | 分页区                                                         |
| 工具管理      |                                                              |
| 对话日志      |                                                              |
| 数据统计      |                                                              |
| 系统管理 ▾    |                                                              |
| 个人中心      |                                                              |
+--------------+--------------------------------------------------------------+
```

菜单可见条件（与 `前端权限控制模块-plan.md` 一致）：

| 菜单项 | 路径 | 权限 |
|--------|------|------|
| 工作台 | `/` | 登录即可 |
| Agent管理 | `/agents` | `agent:list` |
| 模型管理 | `/models` | `model:list` |
| Prompt管理 | `/prompts` | `prompt:list` |
| 知识库 | `/knowledge` | `knowledge:list` |
| 工具管理 | `/tools` | `tool:list` |
| 对话日志 | `/conversations` | `conversation:list` |
| 数据统计 | `/analytics` | `analytics:view` |
| 系统管理（父级） | — | 任一子项可见即显示 |
| └ 用户管理 | `/system/users` | `user:list` |
| └ 角色管理 | `/system/roles` | `role:list` |
| └ 权限管理 | `/system/permissions` | `permission:list` |
| └ API密钥 | `/system/api-keys` | `api_key:list` |
| └ 审计日志 | `/system/audit` | `audit:list` |
| └ 告警规则 | `/system/alerts` | `alert:list` |
| └ 系统配置 | `/system/settings` | `system_setting:read` |

## 四、各模块页面设计

### 4.1 登录页 `/login`

- 布局：左品牌区（渐变/深色背景、产品名、Slogan）+ 右登录表单卡片；或居中卡片 + 背景装饰。
- 表单：用户名、密码（可见性切换）、验证码输入 + 验证码图片（点击刷新）；登录按钮 loading；错误文案展示后端 `message`（验证码错误/账号不存在/密码错误/账号禁用）。
- 交互：验证码加载失败时可点击重试；回车提交；登录成功调用 `/auth/me` 后跳转原目标路由或 `/`。
- 状态：登录失败（业务码 10001~10004，HTTP 200）在表单顶部红色提示；网络/500 展示通用错误；401 时清理并停留登录页。

### 4.2 工作台 `/`

- 模块：欢迎语 + 快捷新建入口（新建 Agent、新建 Prompt、创建知识库、注册工具，按对应创建权限显隐）；统计卡（Agent 总数、今日调用、成功率、模型数）；最近 Agent 表格（名称、类型、状态、成功率、调用次数、更新时间）；快捷入口卡片。
- 权限：快捷入口按 `agent:create`、`prompt:create`、`knowledge:create`、`tool:create` 分别显隐；无权限则隐藏对应卡片。
- 原型：`dashboard.html`。

### 4.3 Agent 管理

| 页面 | 布局与关键字段 | 操作与权限 |
|------|----------------|------------|
| 列表 `/agents` | 统计卡；搜索/状态筛选；表格：名称、类型、状态、关联模型、成功率、近7天调用、当前版本、更新时间 | 新建 `agent:create`；启动/停止 `agent:start`/`agent:stop`；删除 `agent:delete`；行点击进详情 |
| 创建/编辑 `/agents/create`、`/:id/edit` | 分步/分区表单：基本信息（名称、描述、类型）、模型配置（模型选择、temperature、maxTokens、topP）、Prompt 配置、知识库 RAG（开关、知识库多选、检索策略、topK、阈值）、工具（开关、工具多选）、高级设置（欢迎语、推荐问题、最大轮次、超时） | 保存：创建 `agent:create` / 编辑 `agent:update`；编辑页加载详情 `agent:read` |
| 详情 `/agents/:id` | 基本信息、配置摘要、运行统计、版本信息 | 启动/停止、编辑、查看版本；查看 `agent:read` |
| 测试 `/agents/:id/test` | 左侧对话区、右侧配置/调试信息；流式输出占位 | 发送测试消息（依赖后端能力）；查看 `agent:read` |
| 版本 `/agents/:id/versions` | 版本列表（版本号、变更说明、发布人、发布时间、当前版本标记） | 回滚 `agent:rollback`；查看 `agent:read` |
| 监控 `/agents/:id/monitor` | 指标卡（调用次数、成功率、平均延迟、Token 用量）+ 趋势图占位 | 查看 `agent:read` |

- 原型：`agents.html`、`agent-form.html`、`agent-detail.html`、`agent-versions.html`、`agent-test.html`、`agent-monitor.html`。

### 4.4 模型管理

| 页面 | 布局与字段 | 操作与权限 |
|------|-----------|------------|
| 模型列表 `/models` | 统计卡；搜索/供应商筛选；表格：名称、模型标识、供应商、能力标签、上下文长度、价格（输入/输出）、状态、默认标记 | 新建 `model:create`；删除 `model:delete`；行点击编辑需 `model:read` + `model:update` |
| 新建/编辑 `/models/create`、`/:id/edit` | 表单：显示名称、模型标识、供应商下拉（需 `provider:list`）、能力标签、上下文长度、输入/输出价格、货币、是否默认、描述 | 保存 `model:create` / `model:update` |
| 测试 `/models/:id/test` | 参数输入区 + 对话结果区（本期为占位/演示） | 查看 `model:read` |
| 供应商 `/models/providers` | 列表：名称、类型、状态、端点、模型数；新增/编辑弹窗：名称、类型、端点、API Key（密码态）、描述 | 新增 `provider:create`；编辑 `provider:update`；删除 `provider:delete`；测试连接 `provider:test` |

- 原型：`models.html`、`model-form.html`、`model-test.html`、`providers.html`。

### 4.5 Prompt 管理

| 页面 | 布局与字段 | 操作与权限 |
|------|-----------|------------|
| 列表 `/prompts` | 搜索/分类筛选；表格：名称、分类、标签、版本、状态（草稿/已发布）、创建者、更新时间 | 新建 `prompt:create`；发布 `prompt:publish`；删除 `prompt:delete` |
| 创建/编辑 `/prompts/create`、`/:id/edit` | 左/上：名称、描述、分类、标签；正文编辑器（等宽字体、变量高亮）；变量定义表格（名称、类型、描述、默认值、必填）；右侧预览/帮助 | 保存：创建 `prompt:create` / 编辑 `prompt:update`；「保存并发布」另需 `prompt:publish` |
| 版本 `/prompts/:id/versions` | 版本时间线/列表：版本号、内容快照查看、变更说明、发布人、发布时间、当前标记 | 回滚 `prompt:rollback`；查看 `prompt:read` |

- 原型：`prompts.html`、`prompt-form.html`、`prompt-versions.html`。

### 4.6 知识库

| 页面 | 布局与字段 | 操作与权限 |
|------|-----------|------------|
| 列表 `/knowledge` | 统计卡；搜索；卡片/表格：名称、描述、状态、文档数、分段数、向量模型、创建者、更新时间 | 新建 `knowledge:create`；删除 `knowledge:delete` |
| 创建 `/knowledge/create` | 两步或分区表单：基本信息（名称、描述、向量模型）；分段策略（方式、大小、重叠）；检索策略（策略、topK、阈值） | 保存 `knowledge:create` |
| 详情 `/knowledge/:id` | 概览卡；Tabs：基本信息、配置（分段/检索策略，保存 `knowledge:config`）、文档入口 | 查看 `knowledge:read` |
| 文档 `/knowledge/:id/documents` | 上传区（拖拽/选择，支持 pdf/docx/md/txt/html/csv）；表格：文件名、类型、大小、状态、分段数、字数、上传者、处理时间、操作 | 上传 `knowledge:doc_upload`；删除 `knowledge:doc_delete`；重试 `knowledge:doc_retry`；查看 `knowledge:read` |
| 分段 `/knowledge/:id/segments`（含按文档过滤） | 分段列表：序号、内容摘要、字数、Token 数、命中次数；编辑弹窗/抽屉修改内容 | 编辑 `knowledge:segment_update`；删除 `knowledge:segment_delete`；查看 `knowledge:read` |
| 检索测试 `/knowledge/:id/test` | 查询输入、检索策略/topK/阈值参数、结果列表（内容、得分、来源文档/分段） | 可访问条件：`knowledge:read` + `knowledge:retrieval_test`（路由守卫）；执行检索：`knowledge:retrieval_test` |

- 原型：`knowledge.html`、`knowledge-create.html`、`knowledge-detail.html`、`knowledge-documents.html`、`knowledge-segments.html`、`knowledge-test.html`。

### 4.7 工具管理

| 页面 | 布局与字段 | 操作与权限 |
|------|-----------|------------|
| 列表 `/tools` | 统计卡；搜索/类型筛选；表格：名称、类型、状态、近7天调用、成功率、平均延迟、创建者 | 注册 `tool:create`；启用 `tool:enable`；禁用 `tool:disable`；删除 `tool:delete` |
| 注册 `/tools/create` | 表单：名称、描述、类型（builtin/http_api/custom_function）、配置（JSON 编辑器按类型）、Function Calling 定义（JSON）、测试参数 | 保存 `tool:create` |
| 详情 `/tools/:id` | 基本信息、配置只读视图、Function 定义、调用统计；测试面板（输入 JSON + 输出/延迟/错误） | 测试工具 `tool:test`；查看 `tool:read` |

- 原型：`tools.html`、`tool-form.html`、`tool-detail.html`。
- 工具编辑不新增独立路由：PRD §4.5.3 仅定义 `/tools`、`/tools/create`、`/tools/:id`；`PUT /tools/{id}` 接口按 `tool:update` 鉴权，前端编辑入口沿用现有页面或后续迭代。

### 4.8 对话日志（前端占位）

- 列表 `/conversations`：统计卡（会话总数、今日会话、平均轮次、满意率）；搜索/时间范围/Agent 筛选；表格：会话 ID、用户、Agent、轮次、耗时、状态、开始时间。
- 详情 `/conversations/:id`：会话基本信息 + 消息时间线（用户/助手消息、Token、延迟）+ 工具调用/元数据侧栏。
- 权限：页面/菜单 `conversation:list`；后端接口本期不实现，数据来自 Mock/占位。
- 原型：`conversations.html`、`conversation-detail.html`。

### 4.9 数据统计（前端占位）

- 用量 `/analytics`：统计卡；按 Agent 统计表；按模型统计表；趋势图占位。
- 费用 `/analytics/costs`：总费用、按供应商/模型费用表、成本趋势。
- 效果评估 `/analytics/evaluation`：评估任务列表、指标卡、对比表。
- 权限：`analytics:view`；后端接口本期不实现。
- 原型：`analytics-usage.html`、`analytics-costs.html`、`analytics-evaluation.html`。

### 4.10 系统管理

| 页面 | 布局与字段 | 操作与权限 |
|------|-----------|------------|
| 用户 `/system/users` | 搜索；表格：用户名、邮箱、状态、角色标签、上次登录、创建时间 | 创建 `user:create`；删除 `user:delete`（自身隐藏/禁用并提示）；分配角色 `user:assign_role`（弹窗需角色全量列表 `role:list` + 用户详情 `user:read`） |
| 角色 `/system/roles` | 搜索；表格：角色编码、名称、描述、权限数、创建时间；内置角色显示「内置」徽标 | 创建 `role:create`；编辑 `role:update`；删除 `role:delete`（内置角色隐藏/禁用）；分配权限 `role:assign_permission`（弹窗需 `permission:list`，权限按模块分组+全选+搜索） |
| 权限 `/system/permissions` | 搜索/模块筛选；表格：权限编码、名称、描述、模块、内置标记 | 创建 `permission:create`；编辑 `permission:update`；删除 `permission:delete`（内置权限隐藏/禁用并提示不可删除） |
| API 密钥 `/system/api-keys` | 列表：名称、密钥前缀（打码）、权限范围、状态、创建时间；创建弹窗 | 页面级 `api_key:list`；本期占位 |
| 审计日志 `/system/audit` | 过滤栏（时间范围、操作人、动作）；表格：时间、操作人、动作、资源、结果、IP | 页面级 `audit:list`；本期占位 |
| 告警规则 `/system/alerts` | 规则列表：名称、指标、阈值、级别、启用状态、通知方式；活跃告警列表 | 页面级 `alert:list`；本期占位 |
| 系统配置 `/system/settings` | 分区表单/只读卡片：基础设置、安全策略、通知设置 | 页面级 `system_setting:read`；本期占位 |

- 原型：`system-users.html`、`system-roles.html`、`system-permissions.html`、`system-api-keys.html`、`system-audit.html`、`system-alerts.html`、`system-settings.html`。

### 4.11 个人中心、个人设置与 403

- `/profile`：头像/首字母、用户名、邮箱、角色标签、最后登录时间；仅登录可访问。
- `/settings`：个人偏好设置（主题/通知等占位），独立原型 `settings.html`；仅登录可访问。
- `/403` 或 `Forbidden` 组件：图标 + 「无权访问该页面」+ 说明 + 「返回工作台」按钮；不调用登出。

## 五、权限态原型演示规范

- 原型顶部工具条（仅原型可见）：切换视角「超管 / 只读用户 / 未登录」；切换后：
  - 超管：全部菜单、按钮、路由可用。
  - 只读用户：仅保留 `*:list`/`*:read` 对应菜单，写操作按钮隐藏，访问受限页面打开时展示 403 区块。
  - 未登录：直接显示登录页。
- 按钮显隐以 `data-permission` 属性标注（如 `data-permission="agent:create"`），由 `assets/prototype.js` 读取视角权限集合并隐藏无权限元素；该属性仅用于原型演示，开发实现使用 `useAuth().hasPermission`。
- 403 提示：Toast 文案「无权限执行该操作」；页面级 403 文案「无权访问该页面」。

## 六、原型制作实施任务

### Task 1: 原型基础资源

**Files:** Create `docs/design/prototypes/assets/{tokens.css,layout.css,components.css,prototype.js,mock-data.js}`

- [ ] 在 `tokens.css` 固化颜色/字体/间距/圆角/阴影 CSS 变量（与第一章一致）。
- [ ] 在 `layout.css` 实现侧边栏 + 顶栏 + 主区布局（最小宽 1280px）。
- [ ] 在 `components.css` 实现表格、按钮、表单、弹窗、徽标、Toast、分页、空态、骨架屏、403 页面样式。
- [ ] 在 `prototype.js` 实现侧边栏折叠、搜索防抖演示、弹窗开关、视角切换、`data-permission` 过滤；`mock-data.js` 提供各模块演示数据（管理员视角全量、只读视角列表）。
- [ ] 用浏览器直接打开任一页面，确认布局与交互正常。
- [ ] 提交原型基础资源。

### Task 2: 认证与工作台原型

**Files:** Create `login.html`、`dashboard.html`、`forbidden.html`、`profile.html`、`settings.html`

- [ ] 登录页包含用户名/密码/验证码/错误提示/加载态。
- [ ] 工作台包含欢迎区、快捷入口（按创建权限显隐）、统计卡、Agent 表格。
- [ ] 403 页面、个人中心与个人设置页面完成。
- [ ] 浏览器检查三种视角下的展示差异。
- [ ] 提交。

### Task 3: 业务模块原型

**Files:** Create Agent、模型、Prompt、知识库、工具各页面 HTML（见第二章清单）

- [ ] 逐个模块完成列表、表单、详情/版本/测试页面；表格字段与操作按钮遵循第四章。
- [ ] 每个页面标注 `data-permission`；为只读视角验证写操作按钮隐藏。
- [ ] 检查空态、加载态、错误态与长文本截断。
- [ ] 提交。

### Task 4: 占位模块与系统管理原型

**Files:** Create 对话日志、数据统计、系统管理 7 页面 HTML

- [ ] 完成对话日志与数据统计全部页面（Mock 数据）。
- [ ] 完成用户、角色、权限、API 密钥、审计日志、告警规则、系统配置页面；角色分配权限弹窗与用户分配角色弹窗需可打开并展示复选框/分组。
- [ ] 仅登录视角验证个人中心与 403。
- [ ] 提交。

### Task 5: 原型验收

- [ ] 所有页面在 1280×800 与 1920×1080 下无横向滚动、无遮挡。
- [ ] 键盘 Tab 顺序合理，弹窗 Esc 可关闭。
- [ ] 对比 `docs/ui/v1~v9_*.html`（配色/排版权威基线）与第一章设计令牌，确认一致；`ChenguangAgentDesign.md` 仅作历史参考。
- [ ] 更新 `docs/design/plans/UI设计-plan.md` 中已完成项，提交。

## 七、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| UI-01 | 页面覆盖 | 登录、工作台、6 个业务模块、3 个占位模块、系统管理 7 页、个人中心、403 均有原型 |
| UI-02 | 视觉一致性 | 颜色、字号、间距、组件样式与设计令牌一致 |
| UI-03 | 权限态 | 只读视角下写操作按钮隐藏；受限页面展示 403 |
| UI-04 | 交互 | 搜索防抖、弹窗确认、表单校验、加载/空/错误态可用 |
| UI-05 | 响应式边界 | 1280px 及以上布局正常；不做移动端 |
| UI-06 | 无代码违背 | 原型仅为静态 HTML/CSS/JS，不修改 React 业务代码 |
| UI-07 | 可访问性 | 对比度达标、语义化标签、键盘可用、`prefers-reduced-motion` 生效 |
