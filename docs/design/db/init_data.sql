-- =====================================================================
-- 辰光 Agent 平台 · 初始化数据脚本（init_data.sql）
-- ---------------------------------------------------------------------
-- 目标数据库 : MySQL 8.4（依赖 script.sql 已创建 15 张表）
-- 幂等性     : 可重复执行；内置权限按 code upsert；内置角色权限每次重建；
--              admin 用户、演示业务数据均按唯一键/自然键跳过已存在记录
-- 范围       :
--   1) 清理已废弃通配权限 7 项（先删关联，再删权限）
--   2) 同步 69 个内置权限点（upsert name / description）
--   3) 同步内置角色 admin（69 项）与 operator（18 项只读）
--   4) 创建默认管理员用户 admin / 123456（仅不存在时）
--   5) 演示业务数据（生产环境可仅执行第 1~4 节）
-- 注意       : 自定义角色及其权限关联、用户与自定义角色的关联不会被覆盖
-- =====================================================================

USE `chenguang`;
SET NAMES utf8mb4;

START TRANSACTION;

-- ---------------------------------------------------------------------
-- 1. 清理已废弃权限（先解除角色关联，再删除权限记录）
--    agent:* / model:* / prompt:* / knowledge:* / tool:* / user:update / role:assign
-- ---------------------------------------------------------------------
DELETE rp
FROM `role_permissions` rp
JOIN `permissions` p ON p.id = rp.permission_id
WHERE p.code IN (
    'agent:*', 'model:*', 'prompt:*', 'knowledge:*', 'tool:*', 'user:update', 'role:assign'
);

DELETE FROM `permissions`
WHERE code IN (
    'agent:*', 'model:*', 'prompt:*', 'knowledge:*', 'tool:*', 'user:update', 'role:assign'
);

-- ---------------------------------------------------------------------
-- 2. 同步 69 个内置权限点（单一数据源：PROJECT_SPEC_V2 §4.3.2）
--    MySQL 8.0.19+ 行别名语法；存在则更新名称与描述
-- ---------------------------------------------------------------------
INSERT INTO `permissions` (`code`, `name`, `description`) VALUES
-- Agent（9）
('agent:list',                '查看Agent列表',      'Agent 分页列表'),
('agent:read',                '查看Agent详情',      '详情、版本列表、测试/监控页查看'),
('agent:create',              '创建Agent',          '新建 Agent'),
('agent:update',              '编辑Agent',          '更新 Agent 配置'),
('agent:delete',              '删除Agent',          '删除 Agent'),
('agent:start',               '启动Agent',          '启动 Agent'),
('agent:stop',                '停止Agent',          '停止 Agent'),
('agent:publish',             '发布Agent版本',      '发布版本快照'),
('agent:rollback',            '回滚Agent版本',      '回滚到历史版本'),
-- 模型供应商 Provider（6）
('provider:list',             '查看供应商列表',     '供应商分页列表'),
('provider:read',             '查看供应商详情',     '供应商详情'),
('provider:create',           '创建供应商',         '新建供应商'),
('provider:update',           '编辑供应商',         '更新供应商'),
('provider:delete',           '删除供应商',         '删除供应商'),
('provider:test',             '测试供应商连接',     '连接测试'),
-- 模型 Model（5）
('model:list',                '查看模型列表',       '模型分页列表'),
('model:read',                '查看模型详情',       '模型详情、测试页查看'),
('model:create',              '添加模型',           '新增模型'),
('model:update',              '编辑模型',           '更新模型'),
('model:delete',              '删除模型',           '删除模型'),
-- Prompt（7）
('prompt:list',               '查看Prompt列表',     'Prompt 分页列表'),
('prompt:read',               '查看Prompt详情',     '详情、版本列表查看'),
('prompt:create',             '创建Prompt',         '新建 Prompt'),
('prompt:update',             '编辑Prompt',         '更新 Prompt'),
('prompt:delete',             '删除Prompt',         '删除 Prompt'),
('prompt:publish',            '发布Prompt版本',     '发布新版本'),
('prompt:rollback',           '回滚Prompt版本',     '回滚到历史版本'),
-- 知识库 Knowledge（12）
('knowledge:list',            '查看知识库列表',     '知识库分页列表'),
('knowledge:read',            '查看知识库详情',     '详情、文档列表/分段列表查看'),
('knowledge:create',          '创建知识库',         '新建知识库'),
('knowledge:update',          '编辑知识库',         '更新基本信息'),
('knowledge:config',          '修改知识库配置',     '更新分段策略/检索策略配置'),
('knowledge:delete',          '删除知识库',         '删除知识库'),
('knowledge:doc_upload',      '上传文档',           '上传知识库文档'),
('knowledge:doc_delete',      '删除文档',           '删除知识库文档'),
('knowledge:doc_retry',       '重试文档处理',       '重试失败文档'),
('knowledge:segment_update',  '编辑分段',           '修改分段内容'),
('knowledge:segment_delete',  '删除分段',           '删除分段'),
('knowledge:retrieval_test',  '检索测试',           '知识库检索测试'),
-- 工具 Tool（8）
('tool:list',                 '查看工具列表',       '工具分页列表'),
('tool:read',                 '查看工具详情',       '工具详情'),
('tool:create',               '注册工具',           '新建工具'),
('tool:update',               '编辑工具',           '更新工具'),
('tool:delete',               '删除工具',           '删除工具'),
('tool:enable',               '启用工具',           '启用工具'),
('tool:disable',              '禁用工具',           '禁用工具'),
('tool:test',                 '测试工具',           '调用工具测试'),
-- 用户管理 User（5）
('user:list',                 '查看用户列表',       '用户分页列表'),
('user:read',                 '查看用户详情',       '用户详情、用户角色列表'),
('user:create',               '创建用户',           '新建用户'),
('user:delete',               '删除用户',           '删除用户'),
('user:assign_role',          '分配用户角色',       '给用户分配角色'),
-- 角色管理 Role（6）
('role:list',                 '查看角色列表',       '角色分页列表'),
('role:read',                 '查看角色详情',       '角色详情'),
('role:create',               '创建角色',           '新建角色'),
('role:update',               '编辑角色',           '更新角色名称/描述'),
('role:delete',               '删除角色',           '删除角色'),
('role:assign_permission',    '分配角色权限',       '设置角色拥有的权限点'),
-- 权限管理 Permission（5）
('permission:list',           '查看权限列表',       '权限分页列表、全量列表'),
('permission:read',           '查看权限详情',       '权限详情'),
('permission:create',         '创建权限',           '新建权限点'),
('permission:update',         '编辑权限',           '更新权限名称/描述'),
('permission:delete',         '删除权限',           '删除权限点'),
-- 前端页面级权限（6）
('conversation:list',         '查看对话日志',       '控制对话日志菜单与页面'),
('analytics:view',            '查看数据统计',       '控制数据统计菜单与页面'),
('api_key:list',              '查看API密钥',        '控制 API 密钥菜单与页面'),
('audit:list',                '查看审计日志',       '控制审计日志菜单与页面'),
('alert:list',                '查看告警规则',       '控制告警规则菜单与页面'),
('system_setting:read',       '查看系统配置',       '控制系统配置菜单与页面')
AS new
ON DUPLICATE KEY UPDATE
    `name` = new.`name`,
    `description` = new.`description`;

-- ---------------------------------------------------------------------
-- 3. 同步内置角色（admin / operator）
--    名称与描述由权限目录脚本统一维护；自定义角色不受影响
-- ---------------------------------------------------------------------
INSERT INTO `roles` (`code`, `name`, `description`) VALUES
('admin',    '管理员',   '系统管理员,拥有全部权限'),
('operator', '运营人员', '日常业务操作人员')
AS new
ON DUPLICATE KEY UPDATE
    `name` = new.`name`,
    `description` = new.`description`;

-- 内置角色权限为确定性基线：先清空内置角色原有关联，再按目录重建
-- （自定义角色的 role_permissions 不会被触碰；用户与角色的关联不会被触碰）
DELETE rp
FROM `role_permissions` rp
JOIN `roles` r ON r.id = rp.role_id
WHERE r.code IN ('admin', 'operator');

-- admin：绑定全部 69 个内置权限点
INSERT INTO `role_permissions` (`role_id`, `permission_id`)
SELECT r.id, p.id
FROM `roles` r
JOIN `permissions` p ON p.code IN (
    'agent:list', 'agent:read', 'agent:create', 'agent:update', 'agent:delete',
    'agent:start', 'agent:stop', 'agent:publish', 'agent:rollback',
    'provider:list', 'provider:read', 'provider:create', 'provider:update', 'provider:delete', 'provider:test',
    'model:list', 'model:read', 'model:create', 'model:update', 'model:delete',
    'prompt:list', 'prompt:read', 'prompt:create', 'prompt:update', 'prompt:delete', 'prompt:publish', 'prompt:rollback',
    'knowledge:list', 'knowledge:read', 'knowledge:create', 'knowledge:update', 'knowledge:config', 'knowledge:delete',
    'knowledge:doc_upload', 'knowledge:doc_delete', 'knowledge:doc_retry',
    'knowledge:segment_update', 'knowledge:segment_delete', 'knowledge:retrieval_test',
    'tool:list', 'tool:read', 'tool:create', 'tool:update', 'tool:delete', 'tool:enable', 'tool:disable', 'tool:test',
    'user:list', 'user:read', 'user:create', 'user:delete', 'user:assign_role',
    'role:list', 'role:read', 'role:create', 'role:update', 'role:delete', 'role:assign_permission',
    'permission:list', 'permission:read', 'permission:create', 'permission:update', 'permission:delete',
    'conversation:list', 'analytics:view', 'api_key:list', 'audit:list', 'alert:list', 'system_setting:read'
)
WHERE r.code = 'admin';

-- operator：绑定 18 个只读权限点
INSERT INTO `role_permissions` (`role_id`, `permission_id`)
SELECT r.id, p.id
FROM `roles` r
JOIN `permissions` p ON p.code IN (
    'agent:list', 'agent:read',
    'model:list', 'model:read',
    'provider:list', 'provider:read',
    'prompt:list', 'prompt:read',
    'knowledge:list', 'knowledge:read',
    'tool:list', 'tool:read',
    'user:list', 'user:read',
    'role:list', 'role:read',
    'permission:list', 'permission:read'
)
WHERE r.code = 'operator';

-- ---------------------------------------------------------------------
-- 4. 默认管理员用户 admin / 123456（bcrypt 哈希；已存在则跳过）
-- ---------------------------------------------------------------------
INSERT IGNORE INTO `users` (`username`, `email`, `hashed_password`, `is_active`, `is_superuser`)
VALUES (
    'admin',
    'admin@example.com',
    '$2b$12$9LLPBy17.aEwXQYqRUtwCuUKQekhevmTutH45.UTB6bOpSRQAMKB6',
    1,
    1
);

INSERT IGNORE INTO `user_roles` (`user_id`, `role_id`)
SELECT u.id, r.id
FROM `users` u
JOIN `roles` r ON r.code = 'admin'
WHERE u.username = 'admin';

-- ---------------------------------------------------------------------
-- 5. 演示业务数据（生产环境可按需跳过本节）
-- ---------------------------------------------------------------------

-- 5.1 模型供应商（按 name 自然键幂等）
INSERT INTO `model_providers` (`name`, `type`, `status`, `endpoint`, `api_key`, `description`)
SELECT v.name, v.type, v.status, v.endpoint, v.api_key, v.description
FROM (
    SELECT 'OpenAI' AS name, 'openai' AS type, 'connected' AS status,
           'https://api.openai.com/v1' AS endpoint, 'sk-demo-openai-key' AS api_key,
           'OpenAI 官方 API，支持 GPT-4o 等模型' AS description
    UNION ALL
    SELECT 'Anthropic', 'anthropic', 'connected',
           'https://api.anthropic.com', 'sk-ant-demo-key',
           'Anthropic Claude 系列模型'
    UNION ALL
    SELECT '阿里云通义千问', 'aliyun', 'connected',
           'https://dashscope.aliyuncs.com/compatible-mode/v1', 'sk-demo-aliyun-key',
           '阿里云通义千问大模型服务'
    UNION ALL
    SELECT '智谱AI', 'custom', 'connected',
           'https://open.bigmodel.cn/api/paas/v4', 'sk-demo-zhipu-key',
           '智谱 AI GLM 系列模型'
    UNION ALL
    SELECT 'DeepSeek', 'custom', 'connected',
           'https://api.deepseek.com', 'sk-demo-deepseek-key',
           '深度求索 DeepSeek 大模型'
) AS v
LEFT JOIN `model_providers` p ON p.name = v.name
WHERE p.id IS NULL;

-- 5.2 模型（按 model_id 唯一键幂等）
INSERT IGNORE INTO `models`
    (`name`, `model_id`, `provider_id`, `capabilities`, `context_length`,
     `input_price`, `output_price`, `currency`, `is_default`, `description`)
SELECT v.name, v.model_id, p.id, v.capabilities, v.context_length,
       v.input_price, v.output_price, 'USD', v.is_default, v.description
FROM (
    SELECT 'GPT-4o' AS name, 'gpt-4o' AS model_id, 'OpenAI' AS provider_name,
           'function_call,vision,streaming' AS capabilities, 128000 AS context_length,
           5.000000 AS input_price, 15.000000 AS output_price, 1 AS is_default,
           'OpenAI 旗舰多模态模型，支持视觉与工具调用' AS description
    UNION ALL
    SELECT 'GPT-4o Mini', 'gpt-4o-mini', 'OpenAI',
           'function_call,streaming', 128000, 0.150000, 0.600000, 0,
           '轻量高效，适合日常对话与简单任务'
    UNION ALL
    SELECT 'Claude 3.5 Sonnet', 'claude-3-5-sonnet-20241022', 'Anthropic',
           'function_call,streaming', 200000, 3.000000, 15.000000, 0,
           'Anthropic 新一代主力模型，长上下文表现优秀'
    UNION ALL
    SELECT 'Claude 3.5 Haiku', 'claude-3-5-haiku-20241022', 'Anthropic',
           'streaming', 200000, 0.800000, 4.000000, 0,
           'Anthropic 轻量快速模型'
    UNION ALL
    SELECT '通义千问 Qwen-Max', 'qwen-max', '阿里云通义千问',
           'function_call,streaming', 32000, 0.800000, 2.000000, 0,
           '阿里云旗舰推理模型'
    UNION ALL
    SELECT '通义千问 Qwen-Plus', 'qwen-plus', '阿里云通义千问',
           'function_call,streaming', 128000, 0.280000, 0.920000, 0,
           '通义千问高性价比模型'
    UNION ALL
    SELECT '智谱 GLM-4', 'glm-4', '智谱AI',
           'function_call,streaming', 128000, 1.000000, 1.000000, 0,
           '智谱 AI 通用大模型'
    UNION ALL
    SELECT '智谱 GLM-4-Flash', 'glm-4-flash', '智谱AI',
           'streaming', 128000, 0.050000, 0.050000, 0,
           '智谱免费轻量模型'
    UNION ALL
    SELECT 'DeepSeek Chat', 'deepseek-chat', 'DeepSeek',
           'function_call,streaming', 64000, 0.050000, 0.280000, 0,
           'DeepSeek 通用对话模型'
    UNION ALL
    SELECT 'DeepSeek Coder', 'deepseek-coder', 'DeepSeek',
           'function_call,streaming', 128000, 0.140000, 0.280000, 0,
           'DeepSeek 代码生成专用模型'
) AS v
JOIN `model_providers` p ON p.name = v.provider_name;

-- 5.3 Prompt（按 name 自然键幂等）
INSERT INTO `prompts`
    (`name`, `description`, `category`, `tags`, `content`, `variables`, `version`, `status`, `created_by`)
SELECT v.name, v.description, v.category, v.tags, v.content, v.variables, 'v1.0', v.status, 'admin'
FROM (
    SELECT '智能客服助手' AS name,
           '通用智能客服系统提示词' AS description,
           'customer_service' AS category,
           '["客服", "问答", "通用"]' AS tags,
           '你是一位专业、耐心的智能客服助手。\n请遵循以下原则：\n1. 始终使用礼貌、友好的语气回复用户。\n2. 当不确定答案时，诚实告知并建议联系人工客服。\n3. 优先使用知识库中的信息回答，不要编造事实。\n4. 回复简洁明了，避免长篇大论。\n\n用户问题：{{question}}' AS content,
           '[{"name": "question", "description": "用户提出的问题", "type": "string"}]' AS variables,
           'published' AS status
    UNION ALL
    SELECT '代码审查专家',
           '对代码进行专业审查并给出改进建议',
           'development',
           '["代码", "审查", "开发"]',
           '你是一位资深代码审查专家。请对以下代码进行审查：\n\n代码：\n```{{language}}\n{{code}}\n```\n\n请从以下维度分析：\n1. 正确性：是否存在逻辑错误或边界问题\n2. 性能：是否有可优化的空间\n3. 安全性：是否存在潜在安全隐患\n4. 可读性：命名、结构是否清晰\n5. 给出具体改进建议',
           '[{"name": "language", "description": "编程语言", "type": "string"}, {"name": "code", "description": "待审查的代码", "type": "text"}]',
           'published'
    UNION ALL
    SELECT '文案润色助手',
           '润色和优化中文文案',
           'writing',
           '["文案", "润色", "中文"]',
           '你是一位资深中文文案编辑。请对以下文案进行润色优化：\n\n原文：\n{{text}}\n\n要求：\n- 保持原意不变\n- 语言更流畅、专业\n- 突出核心卖点\n- 控制在 {{max_length}} 字以内',
           '[{"name": "text", "description": "原始文案", "type": "text"}, {"name": "max_length", "description": "最大字数", "type": "number"}]',
           'published'
    UNION ALL
    SELECT '多语言翻译',
           '将文本翻译为指定语言',
           'translation',
           '["翻译", "多语言"]',
           '你是一位专业翻译。请将以下文本翻译为 {{target_language}}。\n要求：\n- 准确传达原意\n- 符合目标语言表达习惯\n- 保留专业术语\n\n原文：\n{{text}}',
           '[{"name": "target_language", "description": "目标语言", "type": "string"}, {"name": "text", "description": "待翻译文本", "type": "text"}]',
           'draft'
) AS v
LEFT JOIN `prompts` p ON p.name = v.name
WHERE p.id IS NULL;

-- 5.4 Prompt 初始版本 v1.0（按 prompt_id + version 自然键幂等；顶层 LEFT JOIN 避免 MySQL 1093）
INSERT INTO `prompt_versions`
    (`prompt_id`, `version`, `content`, `changelog`, `is_current`, `published_by`, `published_at`)
SELECT p.id, 'v1.0', p.content, '初始版本', 1, 'admin', NOW()
FROM `prompts` p
LEFT JOIN `prompt_versions` pv ON pv.prompt_id = p.id AND pv.version = 'v1.0'
WHERE p.name IN ('智能客服助手', '代码审查专家', '文案润色助手', '多语言翻译')
  AND pv.id IS NULL;

-- 5.5 知识库（按 name 自然键幂等）
INSERT INTO `knowledge_bases`
    (`name`, `description`, `status`, `document_count`, `segment_count`, `embedding_model`,
     `chunk_method`, `chunk_size`, `chunk_overlap`, `retrieval_strategy`, `top_k`,
     `similarity_threshold`, `created_by`)
SELECT v.name, v.description, v.status, v.document_count, v.segment_count, v.embedding_model,
       v.chunk_method, v.chunk_size, v.chunk_overlap, v.retrieval_strategy, v.top_k,
       v.similarity_threshold, 'admin'
FROM (
    SELECT '产品帮助中心' AS name, '产品使用文档、常见问题与操作指南' AS description,
           'ready' AS status, 2 AS document_count, 4 AS segment_count,
           'text-embedding-ada-002' AS embedding_model, 'paragraph' AS chunk_method,
           500 AS chunk_size, 50 AS chunk_overlap, 'hybrid' AS retrieval_strategy,
           5 AS top_k, 0.7 AS similarity_threshold
    UNION ALL
    SELECT '公司规章制度', '公司内部制度、考勤、报销等规范文档',
           'ready', 1, 2,
           'text-embedding-ada-002', 'fixed',
           500, 50, 'vector',
           3, 0.75
    UNION ALL
    SELECT '技术知识库', '研发团队技术文档、架构设计与最佳实践',
           'indexing', 1, 2,
           'text-embedding-ada-002', 'sentence',
           300, 30, 'hybrid',
           5, 0.7
) AS v
LEFT JOIN `knowledge_bases` kb ON kb.name = v.name
WHERE kb.id IS NULL;

-- 5.6 知识库文档（按 knowledge_base_id + file_name 幂等）
INSERT INTO `documents`
    (`knowledge_base_id`, `file_name`, `file_type`, `file_size`, `minio_path`, `status`,
     `segment_count`, `word_count`, `uploaded_by`, `processed_at`)
SELECT kb.id, v.file_name, v.file_type, v.file_size, CONCAT(kb.id, '/', v.file_name), 'completed',
       v.segment_count, v.word_count, 'admin', NOW()
FROM (
    SELECT '产品帮助中心' AS kb_name, '快速入门指南.md' AS file_name, 'md' AS file_type,
           '4.2 KB' AS file_size, 2 AS segment_count, 320 AS word_count
    UNION ALL
    SELECT '产品帮助中心', '常见问题FAQ.md', 'md', '2.8 KB', 2, 280
    UNION ALL
    SELECT '公司规章制度', '员工考勤制度.pdf', 'pdf', '156 KB', 2, 410
    UNION ALL
    SELECT '技术知识库', '后端架构设计.md', 'md', '6.5 KB', 2, 580
) AS v
JOIN `knowledge_bases` kb ON kb.name = v.kb_name
LEFT JOIN `documents` d ON d.knowledge_base_id = kb.id AND d.file_name = v.file_name
WHERE d.id IS NULL;

-- 5.7 文档分段（按 document_id + position 幂等）
INSERT INTO `segments`
    (`knowledge_base_id`, `document_id`, `position`, `content`, `word_count`, `token_count`, `hit_count`)
SELECT d.knowledge_base_id, d.id, v.position, v.content,
       CHAR_LENGTH(v.content), FLOOR(CHAR_LENGTH(v.content) / 2), GREATEST(0, 10 - v.position * 3)
FROM (
    SELECT '产品帮助中心' AS kb_name, '快速入门指南.md' AS file_name, 1 AS position,
           '辰光Agent平台是一个一站式 AI Agent 管理平台，支持模型管理、Prompt 编排、知识库 RAG、工具调用和 Agent 版本发布。登录后，管理员可在左侧导航栏进入各模块。' AS content
    UNION ALL
    SELECT '产品帮助中心', '快速入门指南.md', 2,
           '快速创建第一个 Agent：进入「Agent 管理」点击「新建」，填写名称、选择绑定模型和知识库，配置系统提示词后保存即可。发布版本后可在对话测试中体验效果。'
    UNION ALL
    SELECT '产品帮助中心', '常见问题FAQ.md', 1,
           '如何重置密码？管理员可在「用户管理」中对指定用户执行重置密码操作，重置后密码为 123456，建议用户首次登录后修改。'
    UNION ALL
    SELECT '产品帮助中心', '常见问题FAQ.md', 2,
           '知识库支持哪些文件格式？目前支持 TXT、Markdown、PDF、DOCX、HTML、CSV 六种格式，单个文件建议不超过 10MB。'
    UNION ALL
    SELECT '公司规章制度', '员工考勤制度.pdf', 1,
           '公司实行标准工时制，工作日为周一至周五，上午 9:00 至下午 18:00，午休 12:00-13:30。迟到 30 分钟以内扣半天年假，超过 30 分钟计旷工半天。'
    UNION ALL
    SELECT '公司规章制度', '员工考勤制度.pdf', 2,
           '报销流程：员工在 OA 系统提交报销单，附发票原件照片，经部门主管审批后转交财务复核，一般 5 个工作日内到账。单次报销超过 5000 元需总监加签。'
    UNION ALL
    SELECT '技术知识库', '后端架构设计.md', 1,
           '后端采用 FastAPI + SQLAlchemy 2.0 异步架构，按模块划分 model/schema/repository/service/api 五层结构。数据库支持 MySQL 8.4，缓存使用 Redis，对象存储使用 MinIO。'
    UNION ALL
    SELECT '技术知识库', '后端架构设计.md', 2,
           '认证采用 JWT Bearer Token，登录态与验证码存储于 Redis。接口统一返回 ResponseSchema 结构 {code, message, data}，业务异常通过 BizException 抛出。'
) AS v
JOIN `knowledge_bases` kb ON kb.name = v.kb_name
JOIN `documents` d ON d.knowledge_base_id = kb.id AND d.file_name = v.file_name
LEFT JOIN `segments` s ON s.document_id = d.id AND s.position = v.position
WHERE s.id IS NULL;

-- 5.8 工具（按 name 唯一键幂等）
INSERT IGNORE INTO `tools`
    (`name`, `description`, `type`, `status`, `config`, `function_definition`,
     `call_count_7d`, `success_rate`, `avg_latency`, `created_by`)
VALUES
('天气查询', '查询指定城市的实时天气信息', 'http_api', 'enabled',
 '{"method": "GET", "url": "https://api.weather.example.com/current", "headers": {"X-API-Key": "demo-key"}}',
 '{"name": "get_weather", "description": "查询指定城市的天气", "parameters": {"type": "object", "properties": {"city": {"type": "string", "description": "城市名称，如 北京"}}, "required": ["city"]}}',
 128, 98.50, 230, 'admin'),
('网络搜索', '调用搜索引擎获取最新信息', 'http_api', 'enabled',
 '{"method": "POST", "url": "https://api.search.example.com/v1/search"}',
 '{"name": "web_search", "description": "搜索互联网信息", "parameters": {"type": "object", "properties": {"query": {"type": "string", "description": "搜索关键词"}, "num": {"type": "integer", "description": "返回结果数", "default": 5}}, "required": ["query"]}}',
 356, 95.20, 480, 'admin'),
('计算器', '执行数学表达式计算', 'builtin', 'enabled',
 '{"precision": 10}',
 '{"name": "calculator", "description": "计算数学表达式", "parameters": {"type": "object", "properties": {"expression": {"type": "string", "description": "数学表达式，如 2+3*4"}}, "required": ["expression"]}}',
 89, 99.80, 12, 'admin'),
('代码执行器', '在沙箱环境中执行 Python 代码并返回结果', 'builtin', 'disabled',
 '{"timeout": 30, "memory_limit": "512M"}',
 '{"name": "run_code", "description": "执行 Python 代码", "parameters": {"type": "object", "properties": {"code": {"type": "string", "description": "Python 代码"}}, "required": ["code"]}}',
 0, 0.00, 0, 'admin');

-- 5.9 Agent（按 name 自然键幂等）
INSERT INTO `agents`
    (`name`, `description`, `type`, `status`, `model_id`, `config`,
     `success_rate`, `call_count_7d`, `version`, `created_by`)
SELECT v.name, v.description, v.type, v.status, m.id, v.config,
       v.success_rate, v.call_count_7d, v.version, 'admin'
FROM (
    SELECT '智能客服助手' AS name, '基于知识库的智能客服，回答产品使用问题' AS description,
           'conversation' AS type, 'active' AS status, 'gpt-4o' AS model_key,
           '{"system_prompt": "你是辰光Agent平台的智能客服助手，请基于知识库回答用户问题。", "temperature": 0.7, "max_tokens": 2048, "knowledge_base": "产品帮助中心"}' AS config,
           96.80 AS success_rate, 1240 AS call_count_7d, 'v1.2' AS version
    UNION ALL
    SELECT '代码审查助手', '自动审查代码质量并给出改进建议',
           'analysis', 'active', 'deepseek-chat',
           '{"system_prompt": "你是资深代码审查专家，从正确性、性能、安全、可读性维度审查代码。", "temperature": 0.3, "max_tokens": 4096}',
           92.30, 568, 'v1.0'
    UNION ALL
    SELECT '营销文案生成器', '根据产品信息生成营销推广文案',
           'creative', 'active', 'qwen-plus',
           '{"system_prompt": "你是资深营销文案编辑，擅长撰写吸引人的产品推广文案。", "temperature": 0.9, "max_tokens": 1500}',
           88.50, 320, 'v1.1'
    UNION ALL
    SELECT '数据分析助手', '帮助分析数据并生成可视化报告建议',
           'analysis', 'draft', 'claude-3-5-sonnet-20241022',
           '{"system_prompt": "你是数据分析专家，能够解读数据并给出业务洞察。", "temperature": 0.5, "max_tokens": 3000}',
           0.00, 0, 'v0.1'
) AS v
LEFT JOIN `models` m ON m.model_id = v.model_key
LEFT JOIN `agents` a ON a.name = v.name
WHERE a.id IS NULL;

-- 5.10 Agent 初始版本（按 agent_id + version 自然键幂等；顶层 LEFT JOIN 避免 MySQL 1093）
INSERT INTO `agent_versions`
    (`agent_id`, `version`, `config`, `changelog`, `is_current`, `published_by`, `published_at`)
SELECT a.id, a.version, a.config, '初始发布版本', 1, 'admin', NOW()
FROM `agents` a
LEFT JOIN `agent_versions` av ON av.agent_id = a.id AND av.version = a.version
WHERE a.name IN ('智能客服助手', '代码审查助手', '营销文案生成器', '数据分析助手')
  AND av.id IS NULL;

COMMIT;

-- ---------------------------------------------------------------------
-- 6. 可选校验查询（按需手工执行）
-- ---------------------------------------------------------------------
-- SELECT COUNT(*) AS permission_count FROM permissions;  -- 干净库应为 69
-- SELECT r.code, COUNT(rp.permission_id) AS perm_count
-- FROM roles r LEFT JOIN role_permissions rp ON rp.role_id = r.id
-- WHERE r.code IN ('admin', 'operator') GROUP BY r.code;  -- admin=69, operator=18
-- SELECT COUNT(*) AS model_count FROM models;             -- 10
-- SELECT COUNT(*) AS agent_count FROM agents;             -- 4
