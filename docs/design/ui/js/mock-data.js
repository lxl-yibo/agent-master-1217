/* ==========================================================================
   辰光 Agent 控制台 — 模拟数据
   仅用于原型演示，数据无后端来源。交互脚本按需读取本文件。
   ========================================================================== */
window.MOCK = (function () {
  "use strict";

  var agents = [
    { id: "ag_7f31c2", name: "智能客服助手", ver: "v2.4", state: "running", model: "gpt-4o", owner: "张岚", calls: 18420, p95: 1240, updated: "3 分钟前" },
    { id: "ag_2a90de", name: "合同审查专员", ver: "v1.8", state: "running", model: "claude-opus-4", owner: "李昀", calls: 9210, p95: 2180, updated: "18 分钟前" },
    { id: "ag_55be17", name: "工单分类器", ver: "v3.1", state: "running", model: "qwen-max", owner: "王铭", calls: 42680, p95: 340, updated: "1 小时前" },
    { id: "ag_c40f8a", name: "投研摘要生成", ver: "v0.9", state: "draft", model: "gpt-4o-mini", owner: "陈叙", calls: 0, p95: 0, updated: "2 小时前" },
    { id: "ag_1d77b3", name: "代码评审助手", ver: "v2.0", state: "stopped", model: "deepseek-chat", owner: "张岚", calls: 3120, p95: 1640, updated: "昨天" },
    { id: "ag_88e2a1", name: "知识问答门户", ver: "v1.3", state: "running", model: "claude-sonnet-4", owner: "李昀", calls: 15690, p95: 890, updated: "5 分钟前" },
    { id: "ag_3b6c04", name: "营销文案工坊", ver: "v1.1", state: "warning", model: "qwen-max", owner: "王铭", calls: 2410, p95: 3320, updated: "2 天前" },
    { id: "ag_9ea502", name: "数据洞察 Copilot", ver: "v1.0", state: "draft", model: "gpt-4o", owner: "陈叙", calls: 0, p95: 0, updated: "3 天前" },
    { id: "ag_6c1f9d", name: "招聘筛选助手", ver: "v2.2", state: "stopped", model: "gpt-4o-mini", owner: "张岚", calls: 7740, p95: 210, updated: "4 天前" },
    { id: "ag_0f4b8e", name: "运维巡检机器人", ver: "v1.5", state: "running", model: "deepseek-chat", owner: "李昀", calls: 6380, p95: 760, updated: "12 分钟前" }
  ];

  var providers = [
    { id: "pv_openai", name: "OpenAI", type: "OpenAI 兼容", endpoint: "api.openai.com/v1", models: 2, state: "ok", latency: 312, quota: 68 },
    { id: "pv_anthropic", name: "Anthropic", type: "Anthropic 原生", endpoint: "api.anthropic.com", models: 2, state: "ok", latency: 428, quota: 41 },
    { id: "pv_aliyun", name: "阿里云百炼", type: "OpenAI 兼容", endpoint: "dashscope.aliyuncs.com", models: 2, state: "ok", latency: 186, quota: 82 },
    { id: "pv_deepseek", name: "DeepSeek", type: "OpenAI 兼容", endpoint: "api.deepseek.com/v1", models: 1, state: "degraded", latency: 1560, quota: 24 },
    { id: "pv_local", name: "本地推理集群", type: "vLLM", endpoint: "10.20.8.31:8000/v1", models: 1, state: "ok", latency: 92, quota: 12 },
    { id: "pv_azure", name: "Azure OpenAI", type: "Azure", endpoint: "cg-east.openai.azure.com", models: 1, state: "offline", latency: 0, quota: 0 }
  ];

  var models = [
    { id: "md_01", name: "gpt-4o", provider: "OpenAI", kind: "对话", ctx: "128K", inPrice: 18.0, outPrice: 72.0, state: "ok", bound: 2 },
    { id: "md_02", name: "gpt-4o-mini", provider: "OpenAI", kind: "对话", ctx: "128K", inPrice: 1.1, outPrice: 4.4, state: "ok", bound: 2 },
    { id: "md_03", name: "claude-opus-4", provider: "Anthropic", kind: "对话", ctx: "200K", inPrice: 108.0, outPrice: 540.0, state: "ok", bound: 1 },
    { id: "md_04", name: "claude-sonnet-4", provider: "Anthropic", kind: "对话", ctx: "200K", inPrice: 21.6, outPrice: 108.0, state: "ok", bound: 1 },
    { id: "md_05", name: "qwen-max", provider: "阿里云百炼", kind: "对话", ctx: "32K", inPrice: 2.4, outPrice: 9.6, state: "ok", bound: 2 },
    { id: "md_06", name: "deepseek-chat", provider: "DeepSeek", kind: "对话", ctx: "64K", inPrice: 1.0, outPrice: 2.0, state: "degraded", bound: 2 },
    { id: "md_07", name: "bge-large-zh", provider: "本地推理集群", kind: "向量", ctx: "512", inPrice: 0.0, outPrice: 0.0, state: "ok", bound: 0 },
    { id: "md_08", name: "qwen-turbo", provider: "阿里云百炼", kind: "对话", ctx: "128K", inPrice: 0.3, outPrice: 0.6, state: "ok", bound: 0 },
    { id: "md_09", name: "gpt-4o-azure", provider: "Azure OpenAI", kind: "对话", ctx: "128K", inPrice: 18.0, outPrice: 72.0, state: "offline", bound: 0 }
  ];

  var prompts = [
    { id: "pt_101", name: "客服意图识别", ver: "v4", scene: "分类", tokens: 412, state: "published", updated: "10 分钟前", by: "张岚" },
    { id: "pt_102", name: "合同风险条款抽取", ver: "v7", scene: "抽取", tokens: 1860, state: "published", updated: "2 小时前", by: "李昀" },
    { id: "pt_103", name: "工单摘要", ver: "v2", scene: "摘要", tokens: 268, state: "draft", updated: "5 小时前", by: "王铭" },
    { id: "pt_104", name: "投研观点提炼", ver: "v1", scene: "摘要", tokens: 940, state: "draft", updated: "昨天", by: "陈叙" },
    { id: "pt_105", name: "代码缺陷说明生成", ver: "v3", scene: "生成", tokens: 720, state: "published", updated: "昨天", by: "张岚" },
    { id: "pt_106", name: "多轮澄清追问", ver: "v5", scene: "对话", tokens: 528, state: "published", updated: "3 天前", by: "李昀" },
    { id: "pt_107", name: "敏感信息脱敏", ver: "v2", scene: "改写", tokens: 336, state: "archived", updated: "1 周前", by: "王铭" }
  ];

  var promptVersions = [
    { ver: "v7", state: "current", by: "李昀", at: "2026-12-17 14:22", note: "增加违约金上限校验；拆分「不可抗力」与「情势变更」分支", tokens: 1860, score: 94.2 },
    { ver: "v6", state: "history", by: "李昀", at: "2026-12-11 09:40", note: "补充管辖法院条款抽取", tokens: 1742, score: 91.6 },
    { ver: "v5", state: "history", by: "张岚", at: "2026-12-04 17:03", note: "调整输出 JSON schema，合并重复字段", tokens: 1688, score: 89.1 },
    { ver: "v4", state: "history", by: "张岚", at: "2026-11-26 11:15", note: "引入少样本示例 3 组", tokens: 1520, score: 85.4 },
    { ver: "v1", state: "rollback", by: "系统", at: "2026-11-18 10:00", note: "初始版本", tokens: 980, score: 78.3 }
  ];

  var knowledgeBases = [
    { id: "kb_01", name: "产品手册知识库", docs: 128, segments: 8420, size: "412 MB", state: "ready", hits: 28410, updated: "8 分钟前" },
    { id: "kb_02", name: "合同法规库", docs: 396, segments: 31260, size: "1.8 GB", state: "ready", hits: 15920, updated: "1 小时前" },
    { id: "kb_03", name: "研发规范与最佳实践", docs: 74, segments: 4180, size: "186 MB", state: "processing", hits: 6210, updated: "刚刚" },
    { id: "kb_04", name: "历史工单与解决方案", docs: 2140, segments: 96400, size: "6.2 GB", state: "ready", hits: 47280, updated: "昨天" },
    { id: "kb_05", name: "招投标素材库", docs: 58, segments: 2310, size: "94 MB", state: "failed", hits: 1180, updated: "2 天前" },
    { id: "kb_06", name: "内部培训课件", docs: 31, segments: 1640, size: "268 MB", state: "ready", hits: 940, updated: "5 天前" }
  ];

  var documents = [
    { id: "dc_8801", name: "辰光平台使用手册 v4.2.pdf", type: "PDF", size: "18.4 MB", segments: 642, state: "ready", by: "张岚", at: "2026-12-17 10:12" },
    { id: "dc_8802", name: "API 接入指南.md", type: "Markdown", size: "284 KB", segments: 96, state: "ready", by: "李昀", at: "2026-12-17 09:48" },
    { id: "dc_8803", name: "部署架构说明.docx", type: "Word", size: "4.2 MB", segments: 218, state: "ready", by: "王铭", at: "2026-12-16 18:30" },
    { id: "dc_8804", name: "常见问题汇总.xlsx", type: "表格", size: "1.6 MB", segments: 148, state: "processing", by: "张岚", at: "2026-12-16 15:04" },
    { id: "dc_8805", name: "安全合规白皮书.pdf", type: "PDF", size: "22.8 MB", segments: 0, state: "failed", by: "陈叙", at: "2026-12-15 11:26" },
    { id: "dc_8806", name: "客户案例集.zip", type: "压缩包", size: "48.2 MB", segments: 0, state: "pending", by: "李昀", at: "2026-12-15 09:10" }
  ];

  var segments = [
    { id: "sg_901", no: 1, chars: 412, hit: 128, text: "辰光 Agent 平台由编排控制台、知识中枢与运行时引擎三部分构成。控制台负责 Agent 的配置、发布与监控；知识中枢统一管理文档、分段与向量索引；运行时引擎承担模型路由、工具调用与上下文装配。" },
    { id: "sg_902", no: 2, chars: 286, hit: 96, text: "创建知识库时需选择分段策略。固定长度分段适合结构松散的长文档，语义分段适合章节清晰的规范文本；分段长度建议控制在 300 至 600 字符，重叠比例 10% 至 20%，以兼顾召回率与上下文完整性。" },
    { id: "sg_903", no: 3, chars: 508, hit: 214, text: "检索策略提供向量检索、关键词检索与混合检索三种模式。混合检索通过倒数排名融合（RRF）合并两路结果，在专业术语密集的场景下召回表现优于单一模式；重排模型可进一步提升前 5 条结果的准确率。" },
    { id: "sg_904", no: 4, chars: 364, hit: 42, text: "文档上传后进入解析队列，依次执行格式识别、文本抽取、分段与向量化。单文档处理通常在 30 秒内完成，超过 200 页的文档建议拆分上传，避免单次任务超时。" },
    { id: "sg_905", no: 5, chars: 244, hit: 71, text: "处理失败的文档可在列表中执行重试。若连续两次失败，请检查文件是否加密、是否包含扫描图片，必要时先转换为可检索的 PDF 再上传。" }
  ];

  var tools = [
    { id: "tl_01", name: "网页搜索", kind: "内置", method: "GET", endpoint: "/tools/web-search", state: "enabled", calls: 24810, err: 0.4, avg: 820 },
    { id: "tl_02", name: "天气查询", kind: "HTTP", method: "GET", endpoint: "https://api.weather.local/v3/now", state: "enabled", calls: 6180, err: 1.2, avg: 210 },
    { id: "tl_03", name: "订单系统查询", kind: "HTTP", method: "POST", endpoint: "https://oms.internal/api/order/query", state: "enabled", calls: 18420, err: 0.9, avg: 460 },
    { id: "tl_04", name: "Python 沙箱", kind: "内置", method: "POST", endpoint: "/tools/sandbox", state: "enabled", calls: 3290, err: 3.8, avg: 1480 },
    { id: "tl_05", name: "SQL 只读查询", kind: "数据库", method: "POST", endpoint: "mysql://bi-readonly", state: "disabled", calls: 940, err: 0.0, avg: 320 },
    { id: "tl_06", name: "邮件发送", kind: "HTTP", method: "POST", endpoint: "https://mail.internal/send", state: "enabled", calls: 2160, err: 0.2, avg: 640 },
    { id: "tl_07", name: "企业微信通知", kind: "HTTP", method: "POST", endpoint: "https://qyapi.weixin.qq.com/send", state: "enabled", calls: 5740, err: 0.1, avg: 180 },
    { id: "tl_08", name: "OCR 识别", kind: "内置", method: "POST", endpoint: "/tools/ocr", state: "disabled", calls: 410, err: 5.6, avg: 2260 }
  ];

  var conversations = [
    { id: "cv_20261218_0091", q: "客户询问年度企业版是否支持私有化部署，以及最低并发要求是多少？", agent: "智能客服助手", user: "u_1042", turns: 6, tokens: 8420, cost: 0.42, latency: 1180, state: "resolved", at: "10:42" },
    { id: "cv_20261218_0090", q: "请抽取这份采购合同中的违约责任条款，并标注赔付上限金额。", agent: "合同审查专员", user: "u_2081", turns: 3, tokens: 31260, cost: 2.86, latency: 4120, state: "resolved", at: "10:31" },
    { id: "cv_20261218_0089", q: "工单 #88213 描述的问题应该归到哪个分类，优先级建议给多少？", agent: "工单分类器", user: "system", turns: 2, tokens: 1240, cost: 0.03, latency: 320, state: "resolved", at: "10:28" },
    { id: "cv_20261218_0088", q: "帮我对比 2025Q3 与 2026Q3 的收入结构差异，并解释主要驱动因素。", agent: "数据洞察 Copilot", user: "u_3007", turns: 9, tokens: 22680, cost: 1.94, latency: 5640, state: "escalated", at: "10:12" },
    { id: "cv_20261218_0087", q: "这段 Python 代码在并发下会不会出现竞态？请指出并给出修复版本。", agent: "代码评审助手", user: "u_1156", turns: 4, tokens: 9640, cost: 0.71, latency: 2080, state: "resolved", at: "09:58" },
    { id: "cv_20261218_0086", q: "知识库检索没有返回关于「分段重叠比例」的内容，请检查索引是否正常。", agent: "知识问答门户", user: "u_1042", turns: 2, tokens: 2140, cost: 0.06, latency: 620, state: "failed", at: "09:41" },
    { id: "cv_20261218_0085", q: "为新品发布生成三版不同调性的朋友圈文案，面向 25-35 岁人群。", agent: "营销文案工坊", user: "u_2210", turns: 5, tokens: 6280, cost: 0.52, latency: 3260, state: "resolved", at: "09:20" },
    { id: "cv_20261218_0084", q: "根据 SOP 排查生产环境 502 告警，需要依次检查哪些环节？", agent: "运维巡检机器人", user: "system", turns: 7, tokens: 11240, cost: 0.34, latency: 780, state: "resolved", at: "09:04" }
  ];

  var users = [
    { id: "u_1001", name: "周庭安", account: "admin", email: "admin@chenguang.ai", roles: ["管理员"], state: "active", super: true, last: "2026-12-18 10:44", dept: "平台架构组" },
    { id: "u_1042", name: "张岚", account: "zhanglan", email: "zhanglan@chenguang.ai", roles: ["运营人员"], state: "active", super: false, last: "2026-12-18 10:38", dept: "应用运营组" },
    { id: "u_1156", name: "李昀", account: "liyun", email: "liyun@chenguang.ai", roles: ["运营人员", "知识库维护"], state: "active", super: false, last: "2026-12-18 10:22", dept: "知识工程组" },
    { id: "u_2081", name: "王铭", account: "wangming", email: "wangming@chenguang.ai", roles: ["模型管理员"], state: "active", super: false, last: "2026-12-18 09:51", dept: "算法平台组" },
    { id: "u_2210", name: "陈叙", account: "chenxu", email: "chenxu@chenguang.ai", roles: ["只读访客"], state: "active", super: false, last: "2026-12-17 18:30", dept: "数据分析组" },
    { id: "u_3007", name: "柳清和", account: "liuqinghe", email: "liuqinghe@chenguang.ai", roles: ["运营人员"], state: "disabled", super: false, last: "2026-12-10 14:08", dept: "应用运营组" },
    { id: "u_3120", name: "何知遥", account: "hezhiyao", email: "hezhiyao@chenguang.ai", roles: [], state: "pending", super: false, last: "—", dept: "产品设计组" }
  ];

  var roles = [
    { id: "r_01", code: "admin", name: "管理员", desc: "平台全量权限，内置角色不可删除", users: 1, perms: 64, builtin: true },
    { id: "r_02", code: "operator", name: "运营人员", desc: "只读基线权限，用于日常查看与排障", users: 4, perms: 18, builtin: true },
    { id: "r_03", code: "kb_owner", name: "知识库维护", desc: "知识库全生命周期管理与检索测试", users: 2, perms: 14, builtin: false },
    { id: "r_04", code: "model_admin", name: "模型管理员", desc: "供应商与模型的增删改与连接测试", users: 1, perms: 11, builtin: false },
    { id: "r_05", code: "viewer", name: "只读访客", desc: "仅可查看列表与详情，无写操作", users: 1, perms: 14, builtin: false }
  ];

  /* 权限矩阵：模块 → [动作] */
  var permissionMatrix = [
    { module: "Agent", code: "agent", actions: ["list", "read", "create", "update", "delete", "start", "stop", "publish", "rollback"] },
    { module: "模型", code: "model", actions: ["list", "read", "create", "update", "delete"] },
    { module: "供应商", code: "provider", actions: ["list", "read", "create", "update", "delete", "test"] },
    { module: "Prompt", code: "prompt", actions: ["list", "read", "create", "update", "delete", "publish", "rollback"] },
    { module: "知识库", code: "knowledge", actions: ["list", "read", "create", "update", "config", "delete", "doc_upload", "retrieval_test"] },
    { module: "工具", code: "tool", actions: ["list", "read", "create", "update", "delete", "enable", "disable", "test"] },
    { module: "用户", code: "user", actions: ["list", "read", "create", "delete", "assign_role"] },
    { module: "角色", code: "role", actions: ["list", "read", "create", "update", "delete", "assign_permission"] },
    { module: "权限", code: "permission", actions: ["list", "read", "create", "update", "delete"] },
    { module: "系统", code: "system", actions: ["list", "read", "update", "api_key_manage", "alert_manage"] }
  ];

  /* 各角色已勾选的权限（用于矩阵默认态演示） */
  var roleGrants = {
    "r_02": ["agent:list", "agent:read", "model:list", "model:read", "provider:list", "provider:read", "prompt:list", "prompt:read", "knowledge:list", "knowledge:read", "tool:list", "tool:read", "user:list", "user:read", "role:list", "role:read", "system:list", "system:read"],
    "r_03": ["knowledge:list", "knowledge:read", "knowledge:create", "knowledge:update", "knowledge:config", "knowledge:delete", "knowledge:doc_upload", "knowledge:retrieval_test", "model:list", "model:read", "provider:list", "agent:list", "prompt:list", "tool:list"],
    "r_04": ["provider:list", "provider:read", "provider:create", "provider:update", "provider:delete", "provider:test", "model:list", "model:read", "model:create", "model:update", "model:delete"],
    "r_05": ["agent:list", "agent:read", "model:list", "model:read", "provider:list", "provider:read", "prompt:list", "prompt:read", "knowledge:list", "knowledge:read", "tool:list", "tool:read", "role:list", "role:read"]
  };
  var apiKeys = [
    { id: "ak_01", name: "生产环境网关", prefix: "cg_live_7f31", scopes: ["agent:invoke", "knowledge:retrieve"], calls: 128400, state: "active", expires: "2027-06-30", last: "2 分钟前" },
    { id: "ak_02", name: "内部测试脚本", prefix: "cg_test_2a90", scopes: ["agent:invoke"], calls: 8420, state: "active", expires: "2026-12-31", last: "1 小时前" },
    { id: "ak_03", name: "数据同步任务", prefix: "cg_live_55be", scopes: ["knowledge:write"], calls: 2120, state: "active", expires: "2027-03-15", last: "昨天" },
    { id: "ak_04", name: "旧版移动端", prefix: "cg_live_c40f", scopes: ["agent:invoke"], calls: 0, state: "revoked", expires: "2026-11-30", last: "1 个月前" }
  ];

  var auditLogs = [
    { at: "10:44:02", actor: "周庭安", action: "role.assign_permission", target: "角色「知识库维护」", result: "success", ip: "10.20.4.18" },
    { at: "10:38:51", actor: "张岚", action: "agent.stop", target: "Agent「代码评审助手」", result: "success", ip: "10.20.7.22" },
    { at: "10:31:17", actor: "李昀", action: "knowledge.doc_upload", target: "知识库「研发规范与最佳实践」", result: "success", ip: "10.20.7.31" },
    { at: "10:26:04", actor: "王铭", action: "provider.test", target: "供应商「DeepSeek」", result: "failure", ip: "10.20.9.11" },
    { at: "10:12:38", actor: "陈叙", action: "agent.update", target: "Agent「投研摘要生成」", result: "denied", ip: "10.20.5.7" },
    { at: "09:58:20", actor: "周庭安", action: "user.assign_role", target: "用户「何知遥」", result: "success", ip: "10.20.4.18" },
    { at: "09:41:55", actor: "柳清和", action: "auth.login", target: "账号 liuqinghe", result: "failure", ip: "10.20.6.44" },
    { at: "09:20:11", actor: "张岚", action: "prompt.publish", target: "Prompt「客服意图识别」v4", result: "success", ip: "10.20.7.22" }
  ];

  var alerts = [
    { id: "al_01", name: "Agent 错误率突增", cond: "错误率 > 5% 持续 5 分钟", scope: "全部 Agent", channel: "企业微信 + 邮件", state: "triggered", hits: 3, last: "今天 10:36" },
    { id: "al_02", name: "模型响应超时", cond: "P95 延迟 > 3000ms", scope: "DeepSeek 供应商", channel: "企业微信", state: "active", hits: 12, last: "今天 09:58" },
    { id: "al_03", name: "Token 消耗超预算", cond: "日消耗 > 500 万 tokens", scope: "全部模型", channel: "邮件", state: "active", hits: 2, last: "昨天 22:14" },
    { id: "al_04", name: "知识库解析失败", cond: "单日失败文档 > 3", scope: "全部知识库", channel: "企业微信", state: "active", hits: 5, last: "昨天 17:02" },
    { id: "al_05", name: "高权限操作审计", cond: "命中 role:assign_permission", scope: "系统管理", channel: "邮件 + 短信", state: "snoozed", hits: 0, last: "3 天前" }
  ];

  /* 指标与图表数据 */
  var metrics = {
    dashboard: {
      kpi: [
        { label: "运行中的 Agent", value: "5", unit: "个", delta: "+3", trend: "up", note: "较上周" },
        { label: "今日调用量", value: "10.6", unit: "万次", delta: "+12.6%", trend: "up", note: "较昨日" },
        { label: "平均响应延迟", value: "1,080", unit: "ms", delta: "-8.2%", trend: "up", note: "较昨日" },
        { label: "今日 Token 消耗", value: "7.1", unit: "百万", delta: "+6.4%", trend: "down", note: "较昨日" }
      ]
    },
    /* 近 14 天调用量（万次） */
    calls14: [5.1, 5.6, 5.9, 4.9, 6.4, 7.3, 7.8, 6.9, 7.5, 8.6, 9.3, 8.1, 9.4, 10.6],
    /* 近 14 天平均延迟（ms） */
    latency14: [1180, 1120, 1240, 1090, 980, 1020, 940, 1010, 1180, 1260, 1420, 1340, 1180, 1080],
    /* 近 14 天 Token 消耗（百万） */
    tokens14: [3.2, 3.6, 3.9, 3.1, 4.2, 4.8, 5.1, 4.4, 5.0, 5.6, 6.2, 5.4, 6.6, 7.1],
    /* 模型调用占比 */
    modelShare: [
      { name: "qwen-max", value: 43, color: "var(--brand)" },
      { name: "gpt-4o", value: 17, color: "var(--aqua)" },
      { name: "claude-sonnet-4", value: 15, color: "var(--brand-200)" },
      { name: "deepseek-chat", value: 9, color: "var(--mint)" },
      { name: "claude-opus-4", value: 9, color: "var(--amber)" },
      { name: "gpt-4o-mini", value: 7, color: "var(--slate)" }
    ],
    /* 模型调用占比环形图中心显示的总量 */
    modelShareTotal: "10.6",
    /* 成本排行 */
    costRank: [
      { name: "合同审查专员", value: 4820, max: 5000 },
      { name: "智能客服助手", value: 3140, max: 5000 },
      { name: "知识问答门户", value: 2260, max: 5000 },
      { name: "工单分类器", value: 1180, max: 5000 },
      { name: "运维巡检机器人", value: 940, max: 5000 },
      { name: "其他 Agent", value: 720, max: 5000 }
    ],
    /* 成本构成 */
    costShare: [
      { name: "模型调用", value: 68, color: "var(--brand)" },
      { name: "向量检索", value: 14, color: "var(--aqua)" },
      { name: "工具执行", value: 11, color: "var(--brand-200)" },
      { name: "存储与带宽", value: 7, color: "var(--slate)" }
    ],
    /* 评测得分 */
    evalRows: [
      { name: "客服意图识别", score: 94.2, base: 91.0, cases: 420, pass: 97.6 },
      { name: "合同风险条款抽取", score: 89.7, base: 86.4, cases: 260, pass: 92.3 },
      { name: "工单摘要", score: 86.1, base: 88.0, cases: 380, pass: 90.8 },
      { name: "投研观点提炼", score: 78.4, base: 74.2, cases: 150, pass: 81.3 },
      { name: "代码缺陷说明生成", score: 91.5, base: 89.6, cases: 210, pass: 95.2 }
    ]
  };

  return {
    agents: agents,
    providers: providers,
    models: models,
    prompts: prompts,
    promptVersions: promptVersions,
    knowledgeBases: knowledgeBases,
    documents: documents,
    segments: segments,
    tools: tools,
    conversations: conversations,
    users: users,
    roles: roles,
    permissionMatrix: permissionMatrix,
    roleGrants: roleGrants,
    apiKeys: apiKeys,
    auditLogs: auditLogs,
    alerts: alerts,
    metrics: metrics
  };
})();
