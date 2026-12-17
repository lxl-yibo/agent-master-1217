# 用户管理模块实施计划（User）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 完成用户管理模块的接口鉴权、用户增删查、分配角色与删除保护，确保 `/users/**` 全部接口纳入 RBAC 体系。

**Architecture:** 复用现有 `src/modules/user` 五件套（`User` ORM、`UserCreate/UserRead/UserWithRolesRead/UserAssignRoles`、`UserService`、`UserRepository`）；API 层按 PRD §4.3.3 声明权限码；服务层实现禁止删除自身与 `user_roles` 显式清理；`/users/me` 保持仅登录。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、pytest/pytest-asyncio、React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §4.3.3（用户）、§4.3.7、§7.1

---

## Global Constraints

- 接口权限：`POST /users` → `user:create`；`GET /users/search` → `user:list`；`GET /users/me` → 仅登录；`GET /users/{user_id}` → `user:read`；`GET /users` → `user:list`；`PUT /users/{user_id}/roles` → `user:assign_role`；`GET /users/{user_id}/roles` → `user:read`；`DELETE /users/{user_id}` → `user:delete`。
- 请求/成功响应结构与既有业务错误码不变。
- 禁止删除当前登录用户自身；删除用户时 Service 显式清理 `user_roles`。
- 分配角色传入不存在的角色 ID 返回「不存在」业务错误，不做部分成功。
- 用户名、邮箱唯一；密码使用 bcrypt 哈希，不返回哈希字段。
- 前端按钮权限：创建 `user:create`、删除 `user:delete`、分配角色 `user:assign_role`（弹窗另需 `role:list`、`user:read`）。
- 不新增依赖；遵守统一响应信封与 401/403 规则。

## Review Focus

- 删除自己账号的请求 → 明确业务错误，账号与关联数据不变。
- 删除用户后 `user_roles` 无残留记录（SQLite 环境）。
- 没有 `user:list` 权限但拥有 `user:read` 的用户直接调用 `GET /users/{id}` → 200（接口独立校验），而 `GET /users` → 403。
- 分配角色时混入一个不存在的角色 ID → 整体失败，原角色不变。
- 创建用户传入重复用户名或邮箱 → 明确业务错误而非 500。

---

## 一、模块边界

| 类型 | 内容 |
|------|------|
| 上游依赖 | RBAC 核心模块（`require_permission`、`get_current_user`、`BizException`）、角色模块（角色查询） |
| 下游依赖 | 角色管理模块（用户-角色关系）、认证模块（登录读取用户）、前端 `pages/system/Users.tsx`、`services/api/system.ts` |
| 不负责 | 登录/登出、密码修改与找回、用户资料编辑（PRD 未要求 `user:update`） |

## 二、架构设计

### 2.1 接口清单

| 方法 | 路径 | 权限码 | 说明 |
|------|------|--------|------|
| POST | `/api/v1/users` | `user:create` | 创建用户 |
| GET | `/api/v1/users/search` | `user:list` | 分页搜索（`page/page_size/keyword`） |
| GET | `/api/v1/users/me` | 仅登录 | 当前登录用户 |
| GET | `/api/v1/users/{user_id}` | `user:read` | 用户详情（含角色） |
| GET | `/api/v1/users` | `user:list` | 全量列表 |
| PUT | `/api/v1/users/{user_id}/roles` | `user:assign_role` | 分配角色 |
| GET | `/api/v1/users/{user_id}/roles` | `user:read` | 用户角色列表 |
| DELETE | `/api/v1/users/{user_id}` | `user:delete` | 删除用户 |

### 2.2 关键流程

```mermaid
flowchart TD
    D[DELETE /users/{id} user:delete] --> CHK{id == 当前用户 id?}
    CHK -->|是| ERR[BizException 禁止删除自身]
    CHK -->|否| DELR[DELETE user_roles WHERE user_id=id]
    DELR --> DELU[DELETE users WHERE id=id]
    DELU --> OK[统一成功响应]
    A[PUT /users/{id}/roles user:assign_role] --> V[校验所有 role_id 存在]
    V -->|缺失| NF[BizException 角色不存在]
    V -->|通过| SET[重建 user_roles 关联]
```

### 2.3 权限与数据可见性

- 用户自身的 `/users/me` 仅需登录，不泄露其他用户信息。
- 列表/搜索/详情/删除均需对应权限码；超级管理员绕过。
- 权限变更（分配角色）在下一次请求即时生效（鉴权读 DB）。

## 三、UI 设计

页面：`app/src/pages/system/Users.tsx`（原型 `docs/design/prototypes/system-users.html`）。

| 区域 | 内容 | 权限/交互 |
|------|------|-----------|
| 页头 | 标题「用户管理」、说明、创建按钮 | 创建按钮仅 `user:create` 可见 |
| 搜索栏 | 关键词（用户名/邮箱）搜索 | `user:list` |
| 表格 | 用户名、邮箱、状态、角色标签、上次登录、操作 | 行内删除、分配角色按钮 |
| 创建用户弹窗 | 用户名、邮箱、密码、确认密码；提交 loading | `user:create` |
| 分配角色弹窗 | 角色多选（需 `role:list`）、预选当前角色（需 `user:read`） | `user:assign_role` 入口按钮 |
| 删除确认弹窗 | 危险确认；当前用户本人行隐藏/禁用删除并提示 | `user:delete` |
| 状态 | 加载骨架、空列表、请求失败重试、403 提示 | 401 跳登录 |

- 表格状态用徽标：启用（绿）/禁用（灰）；角色用标签展示。
- 长邮箱/用户名截断 + title 提示。

## 四、数据库设计（模块视角）

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : has
    ROLES ||--o{ USER_ROLES : assigned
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
    USER_ROLES {
        bigint user_id PK, FK
        bigint role_id PK, FK
    }
```

- `users.username`、`users.email` 唯一索引；`User.roles` 关系 `lazy="selectin"`。
- `user_roles` 复合主键；删除用户显式删除其 `user_roles` 记录（SQLite 未开外键）。
- 不新增表/字段。

## 五、实施任务

### Task 1: 接口接入权限码

**Files:** Modify `src/modules/user/api.py`; Test `test/test_user_api_permissions.py`

- [ ] 按 §2.1 映射表为接口添加 `Depends(require_permission(...))`；`/users/me` 保持 `Depends(get_current_user)`。
- [ ] 测试：无 token 访问全部接口 → 401；仅 `user:list` 用户调用 `POST /users` → 403；仅登录无角色用户访问 `/users/me` → 200、访问 `/users` → 403。
- [ ] 运行 `pytest test/test_user_api_permissions.py -v` 确认通过。
- [ ] 提交：`git add src/modules/user/api.py test/test_user_api_permissions.py`。

### Task 2: 删除用户约束与关联清理

**Files:** Modify `src/modules/user/service.py`、`src/modules/user/api.py`（传入当前用户 ID）; Test `test/test_user_constraints.py`

- [ ] `delete_user(user_id, current_user_id)`：`user_id == current_user_id` 抛 `BizException` 明确业务错误；先删除 `user_roles` 中该用户记录再删除用户。
- [ ] API 层从 `get_current_user` 注入当前用户 ID。
- [ ] 测试：删除自身被拒且用户仍存在；删除他人后 `user_roles` 无该用户记录；不存在的用户删除返回不存在错误。
- [ ] 提交：`git add src/modules/user test/test_user_constraints.py`。

### Task 3: 分配角色与唯一性校验

**Files:** Modify `src/modules/user/service.py`; Test `test/test_user_assign_roles.py`

- [ ] 分配角色前校验所有 `role_ids` 存在，缺失则抛「角色不存在」业务错误且不修改原关联。
- [ ] 创建用户时 `username`/`email` 重复返回明确业务错误（沿用既有错误码约定）。
- [ ] 测试：分配不存在角色 ID → 失败且原角色保持；合法分配 → `GET /users/{id}/roles` 返回新角色；重复用户名/邮箱被拒。
- [ ] 提交：`git add src/modules/user/service.py test/test_user_assign_roles.py`。

### Task 4: 前端用户页权限控制

**Files:** Modify `app/src/pages/system/Users.tsx`; Test `npm run lint`/`npm run build` + 手工

- [ ] 创建按钮 `user:create`、删除按钮 `user:delete`、分配角色按钮 `user:assign_role` 按 `hasPermission` 隐藏。
- [ ] 分配角色弹窗打开前检查 `role:list` 与 `user:read`；无权限则不渲染入口或提示无权限。
- [ ] 当前登录用户行隐藏删除按钮。
- [ ] 手工验证只读视角按钮隐藏、受限路由 403。
- [ ] 提交：`git add app/src/pages/system/Users.tsx`。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| USER-01 | 接口鉴权 | 8 个接口按映射表校验；无 token 全部 401 |
| USER-02 | `/users/me` | 登录即可访问，无权限码可访问 |
| USER-03 | 删除自身 | 被拒，明确业务错误 |
| USER-04 | 关联清理 | 删除用户后 `user_roles` 无残留 |
| USER-05 | 分配角色 | 不存在的角色 ID 整体失败；合法分配即时生效 |
| USER-06 | 唯一性 | 重复用户名/邮箱被拒 |
| USER-07 | 前端 | `Users.tsx` 按钮按权限显隐；lint/build 通过 |
