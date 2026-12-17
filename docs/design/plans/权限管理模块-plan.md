# 权限管理模块实施计划（Permission）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 完成权限管理模块的接口鉴权、权限增删改查与内置权限保护，确保 `/permissions/**` 全部接口纳入 RBAC 体系。

**Architecture:** 复用 `src/modules/permission` 五件套；权限目录（69 个内置权限点）由 `src/core/permission_catalog.py` 单一数据源提供；API 层按 PRD §4.3.3 声明权限码；Service 层禁止删除内置权限点并显式清理 `role_permissions`；自定义权限点可创建/编辑/删除，但不自动保护任何接口。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、pytest/pytest-asyncio、React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §4.3.2、§4.3.3（权限）、§4.3.7、§4.4、§7.1

---

## Global Constraints

- 接口权限：`GET /permissions/search` → `permission:list`；`GET /permissions/{permission_id}` → `permission:read`；`GET /permissions/` → `permission:list`；`POST /permissions` → `permission:create`；`PUT /permissions/{permission_id}` → `permission:update`；`DELETE /permissions/{permission_id}` → `permission:delete`。
- 69 个内置权限点禁止删除，`code` 不可修改；`name`/`description` 允许编辑（再次同步以目录定义为准）；删除内置权限须在 Service 层拒绝并返回明确业务错误。
- 界面创建的自定义权限点可删除；删除权限时显式清理 `role_permissions`（SQLite 未开外键级联）。
- `Permission.code` 全局唯一（数据库唯一约束），重复返回明确业务错误。
- 请求/成功响应结构不变；统一响应信封与 401/403 规则。
- 前端按钮权限：创建 `permission:create`、编辑 `permission:update`、删除 `permission:delete`；内置权限隐藏/禁用删除并提示。
- 不新增依赖；不新增表/字段。

## Review Focus

- 删除内置权限点（如 `agent:list`）→ 明确业务错误，`role_permissions` 关联不变。
- 删除自定义权限点后 `role_permissions` 无残留孤立记录（SQLite 环境）。
- 通过界面创建自定义权限码 `custom:foo` → 可创建/编辑/删除，但不影响任何接口鉴权。
- 重复 `code`（与内置或自定义重复）创建 → 明确业务错误。
- 自定义权限点存在时执行 `init_data.py` 同步 → 自定义项保留、内置 69 项保持。

---

## 一、模块边界

| 类型 | 内容 |
|------|------|
| 上游依赖 | RBAC 核心模块（`require_permission`、`get_builtin_permission_codes`、`BizException`） |
| 下游依赖 | 角色管理模块（角色权限分配）、前端 `pages/system/Permissions.tsx`、`services/api/system.ts` |
| 不负责 | 权限目录同步实现（RBAC 核心 Task 8）、权限码与接口绑定（各业务 API 模块） |

## 二、架构设计

### 2.1 接口清单

| 方法 | 路径 | 权限码 | 说明 |
|------|------|--------|------|
| GET | `/api/v1/permissions/search` | `permission:list` | 分页搜索 |
| GET | `/api/v1/permissions/{permission_id}` | `permission:read` | 权限详情 |
| GET | `/api/v1/permissions/` | `permission:list` | 全量列表 |
| POST | `/api/v1/permissions` | `permission:create` | 创建权限点 |
| PUT | `/api/v1/permissions/{permission_id}` | `permission:update` | 更新名称/描述 |
| DELETE | `/api/v1/permissions/{permission_id}` | `permission:delete` | 删除权限点 |

### 2.2 关键流程

```mermaid
flowchart TD
    DEL[DELETE /permissions/{id} permission:delete] --> Q[查询权限 code]
    Q -->|code in 内置目录| E1[BizException 内置权限不可删除]
    Q -->|自定义| C1[DELETE role_permissions WHERE permission_id=id]
    C1 --> C2[DELETE permissions WHERE id=id]
    CREATE[POST /permissions permission:create] --> U{code 已存在?}
    U -->|是| E2[BizException 权限编码已存在]
    U -->|否| OK[创建成功]
```

### 2.3 内置标记与展示

- 内置判断：`permission.code in get_builtin_permission_codes()`。
- 前端列表返回 `PermissionRead` 不变；是否内置由前端根据权限目录常量判定或后端保持不新增字段（不改响应结构）。
- 可选的扩展：若需后端显式标记，只能在 Service 层计算且不改变既有字段含义（建议前端按目录判断，避免修改响应结构）。

## 三、UI 设计

页面：`app/src/pages/system/Permissions.tsx`（原型 `docs/design/prototypes/system-permissions.html`）。

| 区域 | 内容 | 权限/交互 |
|------|------|-----------|
| 页头 | 标题「权限管理」、说明、创建按钮 | `permission:create` |
| 搜索栏 | 搜索编码/名称、模块筛选 | `permission:list` |
| 表格 | 权限编码、名称、描述、模块、操作 | 行内编辑/删除 |
| 创建/编辑弹窗 | 编码（编辑时禁用，格式 `模块:动作` 提示）、名称、描述 | `permission:create` / `permission:update` |
| 删除确认 | 内置权限隐藏删除按钮并展示「内置权限不可删除」提示 | `permission:delete` |
| 状态 | 加载、空、失败重试、403 | 401 跳登录 |

## 四、数据库设计（模块视角）

```mermaid
erDiagram
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : granted
    ROLES ||--o{ ROLE_PERMISSIONS : contains
    PERMISSIONS {
        bigint id PK
        varchar(100) code UK
        varchar(100) name
        varchar(200) description
        datetime created_at
        datetime updated_at
    }
    ROLE_PERMISSIONS {
        bigint role_id PK, FK
        bigint permission_id PK, FK
    }
```

- `permissions.code` 唯一。
- 删除权限显式删除 `role_permissions` 中对应记录后再删除权限。
- 初始数据 69 项由 `init_data.py` 同步。
- 不新增表/字段。

## 五、实施任务

### Task 1: 接口接入权限码

**Files:** Modify `src/modules/permission/api.py`; Test `test/test_permission_api_permissions.py`

- [ ] 按 §2.1 为 6 个接口添加 `require_permission`。
- [ ] 测试：无 token 全部 401；仅 `permission:list` 用户调用 `POST /permissions` → 403；`GET /permissions/` → 200。
- [ ] 提交：`git add src/modules/permission/api.py test/test_permission_api_permissions.py`。

### Task 2: 内置权限保护与删除清理

**Files:** Modify `src/modules/permission/service.py`、`src/modules/permission/repository.py`; Test `test/test_permission_constraints.py`

- [ ] `delete_permission(permission_id)`：查询权限，`code in get_builtin_permission_codes()` 抛 `BizException`；否则先删 `role_permissions` 再删权限。
- [ ] `create_permission`/`update_permission`：重复 `code` 返回明确业务错误；`update` 不允许修改 `code`（若现有 schema 未允许则保持）。
- [ ] 测试：删除内置权限被拒且关联不变；删除自定义权限后 `role_permissions` 计数为 0；重复 code 被拒；创建自定义权限不影响接口鉴权（无 token 仍 401）。
- [ ] 提交：`git add src/modules/permission test/test_permission_constraints.py`。

### Task 3: 前端权限页控制

**Files:** Modify `app/src/pages/system/Permissions.tsx`; Test `npm run lint`/`npm run build` + 手工

- [ ] 创建/编辑/删除按钮按 `permission:create/update/delete` 显隐；内置权限隐藏删除按钮并提示。
- [ ] 编码输入提示格式 `模块:动作`；编辑时编码只读。
- [ ] 手工验证只读视角、超管视角。
- [ ] 提交：`git add app/src/pages/system/Permissions.tsx`。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| PERM-01 | 接口鉴权 | 6 个接口按映射表校验；无 token 全部 401 |
| PERM-02 | 内置保护 | 删除内置权限被拒；名称/描述可编辑 |
| PERM-03 | 关联清理 | 删除自定义权限后 `role_permissions` 无残留 |
| PERM-04 | 唯一性 | 重复 code 被拒 |
| PERM-05 | 自定义权限 | 可创建/编辑/删除，不自动保护接口 |
| PERM-06 | 前端 | `Permissions.tsx` 按钮按权限显隐；lint/build 通过 |
