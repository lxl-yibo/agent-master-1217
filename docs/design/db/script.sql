-- =====================================================================
-- 辰光 Agent 平台 · 数据库建库 / 建表脚本（script.sql）
-- ---------------------------------------------------------------------
-- 目标数据库 : MySQL 8.4（InnoDB / utf8mb4 / utf8mb4_unicode_ci）
-- 开发环境   : SQLite（aiosqlite），由 SQLAlchemy Base.metadata / Alembic 建表；
--              类型映射见 docs/design/db/DATABASE_DESIGN_REPORT.md §2.2
-- 表数量     : 15（13 张业务表 + 2 张 RBAC 关联表）
-- 设计依据   : docs/prd/PROJECT_SPEC_V2.md、docs/design/plans/数据库设计-plan.md
-- 幂等性     : 重复执行会删除并重建全部表（仅用于初始化/重建，勿在有数据环境随意执行）
-- 说明       : 不使用数据库 ENUM / 触发器 / 存储过程；状态枚举由应用层校验
-- =====================================================================

SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS `chenguang`
    DEFAULT CHARACTER SET utf8mb4
    DEFAULT COLLATE utf8mb4_unicode_ci;

USE `chenguang`;

-- ---------------------------------------------------------------------
-- 0. 按外键依赖逆序清理旧表（幂等重建）
-- ---------------------------------------------------------------------
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS `agent_versions`;
DROP TABLE IF EXISTS `agents`;
DROP TABLE IF EXISTS `segments`;
DROP TABLE IF EXISTS `documents`;
DROP TABLE IF EXISTS `knowledge_bases`;
DROP TABLE IF EXISTS `prompt_versions`;
DROP TABLE IF EXISTS `prompts`;
DROP TABLE IF EXISTS `tools`;
DROP TABLE IF EXISTS `models`;
DROP TABLE IF EXISTS `model_providers`;
DROP TABLE IF EXISTS `role_permissions`;
DROP TABLE IF EXISTS `user_roles`;
DROP TABLE IF EXISTS `permissions`;
DROP TABLE IF EXISTS `roles`;
DROP TABLE IF EXISTS `users`;

SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- 1. RBAC：用户 / 角色 / 权限及关联表
-- ---------------------------------------------------------------------

CREATE TABLE `users` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `username`        VARCHAR(50)  NOT NULL COMMENT '用户名',
    `email`           VARCHAR(100) NOT NULL COMMENT '邮箱',
    `hashed_password` VARCHAR(255) NOT NULL COMMENT '密码哈希（bcrypt）',
    `is_active`       TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '是否启用：1启用 / 0禁用',
    `is_superuser`    TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '是否为超级管理员：1是 / 0否',
    `last_login`      DATETIME     NULL DEFAULT NULL COMMENT '最后登录时间',
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_users_username` (`username`),
    UNIQUE KEY `uk_users_email` (`email`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '用户表';

CREATE TABLE `roles` (
    `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `code`        VARCHAR(100) NOT NULL COMMENT '角色编码（唯一）',
    `name`        VARCHAR(100) NOT NULL COMMENT '角色名称',
    `description` VARCHAR(200) NULL DEFAULT NULL COMMENT '角色描述',
    `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_roles_code` (`code`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '角色表';

CREATE TABLE `permissions` (
    `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `code`        VARCHAR(100) NOT NULL COMMENT '权限编码（模块:动作，唯一）',
    `name`        VARCHAR(100) NOT NULL COMMENT '权限名称',
    `description` VARCHAR(200) NULL DEFAULT NULL COMMENT '权限描述',
    `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_permissions_code` (`code`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '权限点表';

CREATE TABLE `user_roles` (
    `user_id` BIGINT NOT NULL COMMENT '用户ID',
    `role_id` BIGINT NOT NULL COMMENT '角色ID',
    PRIMARY KEY (`user_id`, `role_id`),
    KEY `idx_user_roles_role_id` (`role_id`),
    CONSTRAINT `fk_user_roles_user`
        FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_user_roles_role`
        FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '用户-角色关联表（复合主键防重）';

CREATE TABLE `role_permissions` (
    `role_id`       BIGINT NOT NULL COMMENT '角色ID',
    `permission_id` BIGINT NOT NULL COMMENT '权限ID',
    PRIMARY KEY (`role_id`, `permission_id`),
    KEY `idx_role_permissions_permission_id` (`permission_id`),
    CONSTRAINT `fk_role_permissions_role`
        FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_role_permissions_permission`
        FOREIGN KEY (`permission_id`) REFERENCES `permissions` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '角色-权限关联表（复合主键防重）';

-- ---------------------------------------------------------------------
-- 2. 模型供应商与模型
-- ---------------------------------------------------------------------

CREATE TABLE `model_providers` (
    `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `name`        VARCHAR(100) NOT NULL COMMENT '供应商名称',
    `type`        VARCHAR(50)  NOT NULL COMMENT '供应商类型: openai/anthropic/aliyun/azure/local/custom',
    `status`      VARCHAR(50)  NOT NULL DEFAULT 'disconnected' COMMENT '连接状态: connected/disconnected/error',
    `endpoint`    VARCHAR(500) NOT NULL COMMENT 'API端点地址',
    `api_key`     TEXT         NULL COMMENT 'API密钥（加密存储）',
    `description` VARCHAR(500) NULL DEFAULT NULL COMMENT '供应商描述',
    `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '模型供应商表';

CREATE TABLE `models` (
    `id`              BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `name`            VARCHAR(100)  NOT NULL COMMENT '模型显示名称',
    `model_id`        VARCHAR(100)  NOT NULL COMMENT '模型标识符，如 gpt-4',
    `provider_id`     BIGINT        NOT NULL COMMENT '所属供应商ID',
    `capabilities`    VARCHAR(500)  NULL DEFAULT NULL COMMENT '能力标签，逗号分隔: function_call,vision,streaming',
    `context_length`  INT           NOT NULL DEFAULT 4096 COMMENT '上下文窗口大小',
    `status`          VARCHAR(50)   NOT NULL DEFAULT 'available' COMMENT '状态: available/unavailable/rate_limited',
    `input_price`     DECIMAL(10,6) NOT NULL DEFAULT 0.000000 COMMENT '输入价格（每1K tokens）',
    `output_price`    DECIMAL(10,6) NOT NULL DEFAULT 0.000000 COMMENT '输出价格（每1K tokens）',
    `currency`        VARCHAR(10)   NOT NULL DEFAULT 'USD' COMMENT '货币单位',
    `is_default`      TINYINT(1)    NOT NULL DEFAULT 0 COMMENT '是否为默认模型：1是 / 0否',
    `description`     TEXT          NULL COMMENT '模型描述',
    `created_at`      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_models_model_id` (`model_id`),
    KEY `idx_models_provider_id` (`provider_id`),
    CONSTRAINT `fk_models_provider`
        FOREIGN KEY (`provider_id`) REFERENCES `model_providers` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '大语言模型表';

-- ---------------------------------------------------------------------
-- 3. Prompt 及版本
-- ---------------------------------------------------------------------

CREATE TABLE `prompts` (
    `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `name`        VARCHAR(200) NOT NULL COMMENT 'Prompt 名称',
    `description` VARCHAR(500) NULL DEFAULT NULL COMMENT '描述',
    `category`    VARCHAR(50)  NOT NULL DEFAULT 'general' COMMENT '分类',
    `tags`        JSON         NULL COMMENT '标签列表，JSON 数组',
    `content`     TEXT         NOT NULL COMMENT 'Prompt 正文内容',
    `variables`   JSON         NULL COMMENT '变量定义，JSON 数组',
    `version`     VARCHAR(50)  NOT NULL DEFAULT 'v0.1' COMMENT '当前版本号',
    `status`      VARCHAR(50)  NOT NULL DEFAULT 'draft' COMMENT '状态: draft/published',
    `created_by`  VARCHAR(100) NULL DEFAULT NULL COMMENT '创建者',
    `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = 'Prompt 模板表';

CREATE TABLE `prompt_versions` (
    `id`           BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `prompt_id`    BIGINT       NOT NULL COMMENT '所属 Prompt ID',
    `version`      VARCHAR(50)  NOT NULL COMMENT '版本号',
    `content`      TEXT         NOT NULL COMMENT '该版本的内容快照',
    `changelog`    VARCHAR(500) NULL DEFAULT NULL COMMENT '变更说明',
    `is_current`   TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '是否为当前版本：1是 / 0否',
    `published_by` VARCHAR(100) NULL DEFAULT NULL COMMENT '发布者',
    `published_at` DATETIME     NULL DEFAULT NULL COMMENT '发布时间',
    `created_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `idx_prompt_versions_prompt_id` (`prompt_id`),
    CONSTRAINT `fk_prompt_versions_prompt`
        FOREIGN KEY (`prompt_id`) REFERENCES `prompts` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = 'Prompt 版本表';

-- ---------------------------------------------------------------------
-- 4. 知识库 / 文档 / 分段
-- ---------------------------------------------------------------------

CREATE TABLE `knowledge_bases` (
    `id`                   BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `name`                 VARCHAR(200) NOT NULL COMMENT '知识库名称',
    `description`          VARCHAR(500) NULL DEFAULT NULL COMMENT '描述',
    `status`               VARCHAR(50)  NOT NULL DEFAULT 'empty' COMMENT '状态: ready/indexing/error/empty',
    `document_count`       INT          NOT NULL DEFAULT 0 COMMENT '文档数量',
    `segment_count`        INT          NOT NULL DEFAULT 0 COMMENT '分段数量',
    `embedding_model`      VARCHAR(100) NOT NULL DEFAULT 'text-embedding-ada-002' COMMENT '向量化模型',
    `chunk_method`         VARCHAR(20)  NOT NULL DEFAULT 'fixed' COMMENT '分段方式: fixed/sentence/paragraph',
    `chunk_size`           INT          NOT NULL DEFAULT 500 COMMENT '分段大小（tokens）',
    `chunk_overlap`        INT          NOT NULL DEFAULT 50 COMMENT '重叠大小（tokens）',
    `retrieval_strategy`   VARCHAR(20)  NOT NULL DEFAULT 'hybrid' COMMENT '检索策略: vector/fulltext/hybrid',
    `top_k`                INT          NOT NULL DEFAULT 5 COMMENT '返回结果数',
    `similarity_threshold` FLOAT        NOT NULL DEFAULT 0.7 COMMENT '相似度阈值',
    `created_by`           VARCHAR(100) NULL DEFAULT NULL COMMENT '创建者',
    `created_at`           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '知识库表';

CREATE TABLE `documents` (
    `id`                BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `knowledge_base_id` BIGINT        NOT NULL COMMENT '所属知识库ID',
    `file_name`         VARCHAR(500)  NOT NULL COMMENT '文件名',
    `file_type`         VARCHAR(50)   NOT NULL COMMENT '文件类型: pdf/docx/md/txt/html/csv',
    `file_size`         VARCHAR(50)   NULL DEFAULT NULL COMMENT '文件大小',
    `minio_path`        VARCHAR(1000) NULL DEFAULT NULL COMMENT 'MinIO 存储路径',
    `status`            VARCHAR(50)   NOT NULL DEFAULT 'pending' COMMENT '处理状态: pending/processing/completed/failed',
    `segment_count`     INT           NOT NULL DEFAULT 0 COMMENT '分段数量',
    `word_count`        INT           NOT NULL DEFAULT 0 COMMENT '字数',
    `error_message`     TEXT          NULL COMMENT '错误信息',
    `uploaded_by`       VARCHAR(100)  NULL DEFAULT NULL COMMENT '上传者',
    `processed_at`      DATETIME      NULL DEFAULT NULL COMMENT '处理完成时间',
    `created_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `idx_documents_knowledge_base_id` (`knowledge_base_id`),
    CONSTRAINT `fk_documents_knowledge_base`
        FOREIGN KEY (`knowledge_base_id`) REFERENCES `knowledge_bases` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '知识库文档表';

CREATE TABLE `segments` (
    `id`                BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `knowledge_base_id` BIGINT NOT NULL COMMENT '所属知识库ID',
    `document_id`       BIGINT NOT NULL COMMENT '所属文档ID',
    `position`          INT    NOT NULL COMMENT '在文档中的位置序号',
    `content`           TEXT   NOT NULL COMMENT '分段内容',
    `word_count`        INT    NOT NULL DEFAULT 0 COMMENT '字数',
    `token_count`       INT    NOT NULL DEFAULT 0 COMMENT 'Token 数',
    `hit_count`         INT    NOT NULL DEFAULT 0 COMMENT '检索命中次数',
    `created_at`        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `idx_segments_knowledge_base_id` (`knowledge_base_id`),
    KEY `idx_segments_document_position` (`document_id`, `position`),
    CONSTRAINT `fk_segments_knowledge_base`
        FOREIGN KEY (`knowledge_base_id`) REFERENCES `knowledge_bases` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_segments_document`
        FOREIGN KEY (`document_id`) REFERENCES `documents` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '文档分段表';

-- ---------------------------------------------------------------------
-- 5. 工具
-- ---------------------------------------------------------------------

CREATE TABLE `tools` (
    `id`                  BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `name`                VARCHAR(200) NOT NULL COMMENT '工具名称',
    `description`         TEXT         NULL COMMENT '工具描述',
    `type`                VARCHAR(50)  NOT NULL COMMENT '工具类型: builtin/http_api/custom_function',
    `status`              VARCHAR(50)  NOT NULL DEFAULT 'disabled' COMMENT '状态: enabled/disabled/error',
    `config`              JSON         NULL COMMENT '工具配置（因类型而异）',
    `function_definition` JSON         NULL COMMENT 'Function Calling 定义（OpenAI 格式）',
    `call_count_7d`       INT          NOT NULL DEFAULT 0 COMMENT '近7天调用次数',
    `success_rate`        DECIMAL(5,2) NOT NULL DEFAULT 0.00 COMMENT '成功率 %',
    `avg_latency`         INT          NOT NULL DEFAULT 0 COMMENT '平均延迟 ms',
    `created_by`          VARCHAR(100) NULL DEFAULT NULL COMMENT '创建者',
    `created_at`          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_tools_name` (`name`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '工具表';

-- ---------------------------------------------------------------------
-- 6. Agent 及版本
-- ---------------------------------------------------------------------

CREATE TABLE `agents` (
    `id`            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `name`          VARCHAR(200) NOT NULL COMMENT 'Agent 名称',
    `description`   TEXT         NULL COMMENT '描述',
    `type`          VARCHAR(50)  NOT NULL COMMENT '类型: conversation/tool/analysis/creative/workflow',
    `status`        VARCHAR(50)  NOT NULL DEFAULT 'draft' COMMENT '状态: active/inactive/error/draft',
    `model_id`      BIGINT       NULL DEFAULT NULL COMMENT '关联的模型ID',
    `config`        JSON         NULL COMMENT 'Agent 完整配置',
    `success_rate`  DECIMAL(5,2) NOT NULL DEFAULT 0.00 COMMENT '成功率 %',
    `call_count_7d` INT          NOT NULL DEFAULT 0 COMMENT '近7天调用次数',
    `version`       VARCHAR(50)  NOT NULL DEFAULT 'v0.1' COMMENT '当前版本号',
    `created_by`    VARCHAR(100) NULL DEFAULT NULL COMMENT '创建者',
    `created_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `idx_agents_model_id` (`model_id`),
    CONSTRAINT `fk_agents_model`
        FOREIGN KEY (`model_id`) REFERENCES `models` (`id`) ON DELETE SET NULL
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = 'Agent 表';

CREATE TABLE `agent_versions` (
    `id`           BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `agent_id`     BIGINT       NOT NULL COMMENT '所属 Agent ID',
    `version`      VARCHAR(50)  NOT NULL COMMENT '版本号',
    `config`       JSON         NULL COMMENT '该版本的配置快照',
    `changelog`    VARCHAR(500) NULL DEFAULT NULL COMMENT '变更说明',
    `is_current`   TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '是否为当前版本：1是 / 0否',
    `published_by` VARCHAR(100) NULL DEFAULT NULL COMMENT '发布者',
    `published_at` DATETIME     NULL DEFAULT NULL COMMENT '发布时间',
    `created_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `idx_agent_versions_agent_id` (`agent_id`),
    CONSTRAINT `fk_agent_versions_agent`
        FOREIGN KEY (`agent_id`) REFERENCES `agents` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = 'Agent 版本表';
