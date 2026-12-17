# 角色管理模块实施计划（Role）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 完成角色管理模块的接口鉴权、角色增删改查、分配权限与内置角色保护，确保 `/roles/**` 全部接口纳入 RBAC 体系。

**Architecture:** 复用 `src/modules/role` 五件套；`Role.permissions` 通过 `role_permissions` 关联表 `lazy="selectin"` 加载；API 层按 PRD §4.3.3 声明权限码；Service 层保护内置角色 `admin`/`operator` 禁止删除，删除角色时显式清理 `user_roles` 与 `role_permissions`。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、pytest/pytest-asyncio、React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §4.3.3（角色）、§4.3.7、§4.4、§7.1

---

## Global Constraints

- 接口权限：`GET /roles/search` → `role:list`；`POST /roles` → `role:create`；`GET /roles/{role_id}` → `role:read`；`GET /roles/` → `role:list`；`PUT /roles/{role_id}` → `role:update`；`DELETE /roles/{role_id}` → `role:delete`；`PUT /roles/{role_id}/permissions` → `role:assign_permission`。
- 内置角色 `admin`、`operator`：`code` 不可修改，禁止删除；名称/描述允许编辑；`admin` 权限由同步逻辑维护全量，`operator` 维护只读基线。
- 删除角色必须显式清理 `user_roles` 与 `role_permissions`（SQLite 未开外键级联）。
- 分配权限传入不存在的权限 ID 返回「不存在」错误，不做部分成功；`code` 唯一性保持。
- 请求/成功响应结构不变；统一响应信封与 401/403 规则。
- 前端按钮权限：创建 `role:create`、编辑 `role:update`、删除 `role:delete`、分配权限 `role:assign_permission`（弹窗另需 `permission:list`）。
- 不新增依赖；不新增表/字段。

## Review Focus

- 删除 `admin` 或 `operator` 角色 → 明确业务错误，角色与关联记录不变。
- 删除自定义角色后 `user_roles`、`role_permissions` 无残留（SQLite 环境）。
- 分配权限弹窗缺少 `permission:list` 时 → 入口隐藏或不打开（接口层各自独立校验）。
- 角色 `code` 重复创建 → 明确业务错误。
- 超管以外的普通用户即使被分配 `admin` 角色也不绕过校验（仅 `is_superuser` 绕过）。

---

## 一、模块边界

| 类型 | 内容 |
|------|------|
| 上游依赖 | RBAC 核心模块（`require_permission`、`permission_catalog`、`BizException`）、权限模块（权限查询） |
| 下游依赖 | 用户管理模块（用户-角色关联）、前端 `pages/system/Roles.tsx`、`services/api/system.ts` |
| 不负责 | 权限点定义/同步（RBAC 核心 Task 1/8）、用户分配角色（用户模块） |

## 二、架构设计

### 2.1 接口清单

| 方法 | 路径 | 权限码 | 说明 |
|------|------|--------|------|
| GET | `/api/v1/roles/search` | `role:list` | 分页搜索 |
| POST | `/api/v1/roles` | `role:create` | 创建角色 |
| GET | `/api/v1/roles/{role_id}` | `role:read` | 角色详情 |
| GET | `/api/v1/roles/` | `role:list` | 全量列表（供分配角色弹窗） |
| PUT | `/api/v1/roles/{role_id}` | `role:update` | 编辑名称/描述 |
| DELETE | `/api/v1/roles/{role_id}` | `role:delete` | 删除角色 |
| PUT | `/api/v1/roles/{role_id}/permissions` | `role:assign_permission` | 设置角色权限 |

### 2.2 关键流程

```mermaid
flowchart TD
    DEL[DELETE /roles/{id} role:delete] --> Q[查询角色 code]
    Q -->|code in admin/operator| E1[BizException 内置角色不可删除]
    Q -->|自定义| C1[DELETE user_roles WHERE role_id=id]
    C1 --> C2[DELETE role_permissions WHERE role_id=id]
    C2 --> C3[DELETE roles WHERE id=id]
    A[PUT /roles/{id}/permissions role:assign_permission] --> V[校验全部 permission_id 存在]
    V -->|缺失| E2[BizException 权限不存在]
    V -->|通过| SET[替换 role_permissions 关联并返回 RoleRead]
```

### 2.3 内置角色与同步

- 内置角色编码集合由 `permission_catalog.BUILTIN_ROLE_CODES` 提供。
- `init_data.py` 的 `admin` 同步为全部 69 项权限，`operator` 同步为 18 项只读权限；自定义角色不覆盖。

## 三、UI 设计

页面：`app/src/pages/system/Roles.tsx`（原型 `docs/design/prototypes/system-roles.html`）。

| 区域 | 内容 | 权限/交互 |
|------|------|-----------|
| 页头 | 标题、说明、创建角色按钮 | `role:create` |
| 搜索栏 | 角色名称/编码搜索 | `role:list` |
| 表格 | 角色编码、名称、描述、权限数、「内置」徽标、创建时间、操作 | 编辑/删除/分配权限 |
| 创建/编辑弹窗 | 编码（编辑时禁用）、名称、描述；校验必填与格式 | `role:create` / `role:update` |
| 删除确认 | 内置角色隐藏/禁用删除并提示；自定义角色红色确认 | `role:delete` |
| 分配权限弹窗 | 权限按模块分组、组内全选、搜索、已选计数；加载需 `permission:list` | `role:assign_permission` |
| 状态 | 加载、空、失败重试、403 | 401 跳登录 |

## 四、数据库设计（模块视角）

```mermaid
erDiagram
    ROLES ||--o{ ROLE_PERMISSIONS : contains
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : granted
    ROLES ||--o{ USER_ROLES : assigned
    USERS ||--o{ USER_ROLES : has
    ROLES {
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
    USER_ROLES {
        bigint user_id PK, FK
        bigint role_id PK, FK
    }
```

- `roles.code` 唯一；`Role.permissions` 关系 `lazy="selectin"`。
- 删除角色显式清理 `user_roles`、`role_permissions` 两张关联表；不依赖 `ondelete=CASCADE`。
- 不新增表/字段。

## 五、实施任务

### Task 1: 接口接入权限码

**Files:** Modify `src/modules/role/api.py`; Test `test/test_role_api_permissions.py`

- [ ] 按 §2.1 为 7 个接口添加 `require_permission`。
- [ ] 测试：无 token 全部 401；仅 `role:list` 用户调用 `POST /roles` → 403；具备 `role:list` 用户调用 `GET /roles/` 与 `GET /roles/search` → 200。
- [ ] 提交：`git add src/modules/role/api.py test/test_role_api_permissions.py`。

### Task 2: 内置角色保护与删除清理

**Files:** Modify `src/modules/role/service.py`、`src/modules/role/repository.py`; Test `test/test_role_constraints.py`

- [ ] `delete_role(role_id)`：查询角色，`code in BUILTIN_ROLE_CODES` 抛 `BizException`；否则按序显式删除 `user_roles`、`role_permissions`、`roles`。
- [ ] `create_role` 重复 `code` 返回明确业务错误；`update_role` 保持不可修改 `code`。
- [ ] 测试：删除 `admin`/`operator` 被拒且记录存在；删除自定义角色后两张关联表计数为 0；重复 code 被拒。
- [ ] 提交：`git add src/modules/role test/test_role_constraints.py`。

### Task 3: 分配权限校验

**Files:** Modify `src/modules/role/service.py`; Test `test/test_role_assign_permissions.py`

- [ ] 校验所有 `permission_ids` 存在，缺失抛「权限不存在」且不修改原关联。
- [ ] 测试：不存在权限 ID → 失败且原权限保持；合法分配 → `GET /roles/{id}` 返回新权限且用户 `require_permission` 判定即时生效（同一 token 下一次请求）。
- [ ] 提交：`git add src/modules/role/service.py test/test_role_assign_permissions.py`。

### Task 4: 前端角色页权限控制

**Files:** Modify `app/src/pages/system/Roles.tsx`; Test `npm run lint`/`npm run build` + 手工

- [ ] 创建/编辑/删除/分配权限按钮按 `role:create/update/delete/assign_permission` 显隐；内置角色隐藏删除按钮并提示。
- [ ] 分配权限弹窗打开前校验 `permission:list`。
- [ ] 手工验证只读视角与超管视角。
- [ ] 提交：`git add app/src/pages/system/Roles.tsx`。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| ROLE-01 | 接口鉴权 | 7 个接口按映射表校验；无 token 全部 401 |
| ROLE-02 | 内置保护 | 删除 `admin`/`operator` 被拒；名称/描述可编辑 |
| ROLE-03 | 关联清理 | 删除自定义角色后 `user_roles`、`role_permissions` 无残留 |
| ROLE-04 | 分配权限 | 不存在权限 ID 整体失败；合法分配即时生效 |
| ROLE-05 | 唯一性 | 重复 code 被拒 |
| ROLE-06 | 前端 | `Roles.tsx` 按钮按权限显隐、弹窗依赖权限；lint/build 通过 |
