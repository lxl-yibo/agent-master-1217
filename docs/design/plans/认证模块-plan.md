# 认证模块实施计划（Auth）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 打通「登录 → 携带令牌访问 → 登出令牌失效」完整链路，并新增当前用户与权限查询接口 `/auth/me`。

**Architecture:** 复用现有 `auth` 模块（`api.py`/`schema.py`/`service.py`）与 `captcha` 模块；登录流程保持现有验证码 + bcrypt + JWT 契约，仅签发载荷增加 `jti`；登出将 `jti` 写入 Redis 黑名单（TTL=剩余有效期）；`/auth/me` 读取当前用户并合并角色权限码。黑名单校验位于 `get_current_user`（RBAC 核心模块）。

**Tech Stack:** FastAPI、PyJWT（HS256）、bcrypt、Redis/fakeredis、Pydantic v2。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md` §4.2、§4.6、§7.1（B-01~B-04、B-10~B-12、B-18）

---

## Global Constraints

- 公开接口：`GET /health`、`GET /api/v1/captcha`、`POST /api/v1/captcha`、`POST /api/v1/auth/login`。
- 自服务接口：`POST /api/v1/auth/logout`、`GET /api/v1/auth/me`、`GET /api/v1/users/me`（仅需登录，无需权限码）。
- 登录响应结构保持 `{access_token, token_type: "bearer"}`。
- 登录失败业务码保持不变：`10001` 验证码不存在/过期、`10002` 验证码错误或用户不存在、`10003` 密码错误、`10004` 用户禁用（HTTP 200）。
- JWT：HS256，30 分钟；载荷含 `sub`（用户 ID 字符串）、`username`、`email`、`jti`（UUID）、`iat`、`exp`；不写权限码。
- 黑名单 key：`auth:blacklist:{jti}`，TTL = 令牌剩余有效期（秒）；已过期或剩余 ≤0 不写；登出接口幂等：重复登出（含令牌已在黑名单中）仍返回成功且不延长原 TTL。
- 幂等实现说明：为同时满足 PRD §4.2.3「需要登录」与「重复登出仍成功」，`POST /auth/logout` 使用专用依赖 `get_logout_current_user`（校验签名/过期/用户存在与启用，但**不因 jti 已在黑名单而拒绝**）；其余受保护接口仍使用 `get_current_user`，命中黑名单返回 401。
- 认证失败：HTTP 401，`{code: 401, message, data: null}`；缺 Authorization 头也必须是统一信封。
- 兼容旧令牌：无 `jti` 的旧令牌仍可通过校验，登出时无法加入黑名单。
- 不新增第三方依赖；不引入 refresh token/会话管理/登录审计/锁定。

## Review Focus

- 验证码过期或已使用后再次登录 → `10001`，HTTP 200。
- 被禁用用户凭旧 token 访问 `/auth/me` → HTTP 401「账号已被禁用」。
- 同一 token 连续调用 `POST /auth/logout` 两次 → 两次都返回成功（`data=true`），黑名单 TTL 不被延长或重置。
- 请求缺失 `Authorization` 头访问 `/auth/me` → HTTP 401 统一信封而非 `{"detail": "Not authenticated"}`。
- 超管调用 `/auth/me` → `permissions` 返回数据库中全部权限码（含自定义权限点）。

---

## 一、模块边界

| 类型 | 内容 |
|------|------|
| 上游依赖 | RBAC 核心模块（`get_current_user`、`require_permission`、`BizException`、`permission_catalog`、`jti_blacklist_key`、`get_token_remaining_seconds`）、`captcha` 模块、`user` 模块 |
| 下游依赖 | 前端 `services/api/auth.ts`、`AuthContext`、登录页 `Login.tsx` |
| 不负责 | 刷新令牌、会话列表/踢下线、登录审计、密码策略、失败锁定（后续方案 B） |

## 二、架构设计

### 2.1 现有文件与变更

| 文件 | 现状 | 变更 |
|------|------|------|
| `src/modules/auth/api.py` | 仅 `POST /login` | 新增 `POST /logout`、`GET /me`；`login` 路由保持公开 |
| `src/modules/auth/schema.py` | `LoginRequest`、`TokenResponse` | 新增 `MeResponse`、`UserMeRead`、`RoleBrief`、`LogoutResponse`（`data: bool`） |
| `src/modules/auth/service.py` | 登录（验证码、账号、密码、更新 `last_login`、签发 token） | 新增 `logout(payload, redis)`、`get_me(user, db)`；登录签发自动带 `jti`（由 `jwt_utils` 写入） |
| `src/utils/jwt_utils.py` | `encode_jwt`、`verify_jwt`、`oauth2_scheme` | 见 RBAC 核心模块 Task 3/4 |
| `src/core/deps.py` | `get_current_user` | 见 RBAC 核心模块 Task 4；新增 `get_current_token_payload` 与 `get_logout_current_user`（登出专用：校验令牌/用户但不拒绝黑名单 jti） |
| `src/modules/captcha/*` | 已有生成/校验 | 不修改（公开接口） |

### 2.2 登录流程时序

```mermaid
sequenceDiagram
    participant FE as 前端 Login.tsx
    participant CAP as captcha 模块
    participant AUTH as auth 模块
    participant DB as users 表
    participant R as Redis
    FE->>CAP: GET /api/v1/captcha
    CAP->>R: 写入 captcha:{key}（5 分钟）
    CAP-->>FE: {key, image}
    FE->>AUTH: POST /api/v1/auth/login {username,password,captcha_key,captcha_code}
    AUTH->>R: 校验并删除验证码（失败 10001/10002）
    AUTH->>DB: 查询用户（不存在 10002；禁用 10004）
    AUTH->>AUTH: bcrypt 校验密码（失败 10003）
    AUTH->>DB: 更新 last_login
    AUTH->>AUTH: 签发 JWT（sub/username/email/jti/iat/exp）
    AUTH-->>FE: {access_token, token_type:"bearer"}
    FE->>AUTH: GET /api/v1/auth/me（Bearer）
    AUTH->>DB: 加载用户 + roles + permissions
    AUTH-->>FE: {user, roles, permissions}
```

### 2.3 登出与黑名单

1. `POST /api/v1/auth/logout` 依赖 `get_logout_current_user` 与 `get_current_token_payload`（前者校验令牌签名/过期及用户存在且启用，但跳过黑名单拒绝，以满足重复登出幂等）。
2. 从 payload 取 `jti` 与 `exp`；无 `jti`（旧令牌）或剩余秒数 ≤ 0 → 直接返回成功。
3. 若 `auth:blacklist:{jti}` 已存在 → 直接返回成功（不修改原 TTL）；否则写入 Redis：`SET auth:blacklist:{jti} 1 EX remaining_seconds`。
4. 返回 `{code: 200, message: "success", data: true}`。
5. 其他受保护接口（不含 `/auth/logout`）在 `get_current_user` 中命中黑名单 → HTTP 401。

### 2.4 `/auth/me` 响应

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "id": 1,
    "username": "admin",
    "email": "admin@example.com",
    "is_active": true,
    "is_superuser": true,
    "roles": [{"id": 1, "code": "admin", "name": "管理员"}],
    "permissions": ["agent:list", "agent:read"]
  }
}
```

- 普通用户：`permissions` 为所有角色权限码去重排序数组。
- `is_superuser = true`：`permissions` 为数据库中全部权限码（`SELECT DISTINCT code FROM permissions ORDER BY code`），包含内置与自定义权限点。
- 保留 `GET /api/v1/users/me` 不变。

## 三、UI 设计

- 登录页 `Login.tsx`（详见 `UI设计-plan.md` §4.1）：
  - 用户名、密码（显示/隐藏）、验证码输入 + 验证码图片（点击刷新）。
  - 错误提示：验证码/账号/密码/禁用分别展示后端 `message`；登录按钮 loading 防重复提交。
  - 登录成功：保存 token → 调 `/auth/me` → 跳转登录前目标路径或工作台。
- 顶部用户菜单展示当前用户名、角色标签；退出登录调用 `POST /api/v1/auth/logout`（失败也继续本地清理）→ 跳 `/login`。
- 前端处理：401 清理登录态；403 不登出并提示「无权限执行该操作」。

## 四、数据库设计（模块视角）

| 表 | 使用方式 | 变更 |
|----|----------|------|
| `users` | 登录读取（`username`、`hashed_password`、`is_active`、`last_login`）；`/auth/me` 读取并预加载 `roles`、`role.permissions` | 无 |
| `roles`、`permissions`、`user_roles`、`role_permissions` | `/auth/me` 通过 `User.roles → Role.permissions` 关系读取 | 无 |
| Redis（非关系表） | `captcha:{key}`（验证码 5 分钟）；`auth:blacklist:{jti}`（TTL=剩余有效期） | 新增黑名单 key |

## 五、实施任务

### Task 1: 登录签发 `jti` 与载荷核对

**Files:** Modify `src/utils/jwt_utils.py`; Test `test/test_auth_login.py`

**Interfaces:** `encode_jwt` 自动写入 `jti`；`auth/service.py:login` 返回 token 不变。

- [ ] 测试：登录成功返回 `access_token`、`token_type="bearer"`；解码后含 `jti/sub/username/email/iat/exp`；两个令牌 `jti` 不同。
- [ ] 运行测试确认失败（若已实现则继续）。
- [ ] 确认 `login` 调用 `encode_jwt` 时携带 `sub=str(user.id)`、`username`、`email`。
- [ ] 运行测试至通过。
- [ ] 提交：`git add src/modules/auth src/utils/jwt_utils.py test/test_auth_login.py`。

### Task 2: 登录失败业务码回归

**Files:** Modify（如必要）`src/modules/auth/service.py`、`src/modules/captcha/service.py`; Test `test/test_auth_login_codes.py`

- [ ] 测试：验证码不存在/过期 → `code=10001`；验证码错误 → `10002`；用户不存在 → `10002`；密码错误 → `10003`；用户禁用 → `10004`；均 HTTP 200 且响应体结构不变。
- [ ] 运行测试，确认既有实现通过；若有不一致，仅调整以符合上表，不改编码约定。
- [ ] 提交：`git add ... test/test_auth_login_codes.py`。

### Task 3: 令牌载荷依赖与登出接口

**Files:** Modify `src/core/deps.py`、`src/modules/auth/{api.py,schema.py,service.py}`; Test `test/test_auth_logout.py`

**Interfaces:**
- `get_logout_current_user(token=Depends(oauth2_scheme), db=Depends(get_db)) -> User`：解码校验签名/过期、查询用户存在且启用，不检查黑名单
- `get_current_token_payload(token=Depends(oauth2_scheme)) -> dict`（返回解码后的 payload）
- `auth_service.logout(payload: dict, redis: Redis) -> bool`：jti 已存在时直接返回 True 且不改 TTL
- `POST /api/v1/auth/logout`：依赖 `get_logout_current_user` + `get_current_token_payload`，返回 `{code:200, data:true}`
- 黑名单写入使用 `jti_blacklist_key` 与 `get_token_remaining_seconds`

- [ ] 测试：登录 → 调 `/logout` 返回 `data=true`，Redis 存在 `auth:blacklist:{jti}` 且 TTL > 0 且 ≤ 1800；用旧 token 调 `/users/me` → HTTP 401；用同一旧 token 再次调 `/logout` → 仍返回 200 且 `data=true`，黑名单 TTL 不被延长；无 `jti` 旧令牌登出返回成功且不写黑名单。
- [ ] 运行测试确认失败。
- [ ] 实现依赖、schema、service、api。
- [ ] 运行测试至通过。
- [ ] 提交：`git add src/core/deps.py src/modules/auth test/test_auth_logout.py`。

### Task 4: `/auth/me` 接口

**Files:** Modify `src/modules/auth/{api.py,schema.py,service.py}`; Test `test/test_auth_me.py`

**Interfaces:**
- `MeResponse`：`id: int`、`username: str`、`email: str`、`is_active: bool`、`is_superuser: bool`、`roles: list[RoleBrief]`（`id/code/name`）、`permissions: list[str]`
- `GET /api/v1/auth/me`：依赖 `get_current_user`，无需权限码
- 普通用户：合并角色权限码并排序；超管：查询 `permissions.code` 全量排序

- [ ] 测试：超管 `/auth/me` 返回 `is_superuser=true` 且 `permissions` 等于数据库中全部权限码（含自定义新增项）；多角色用户权限为并集去重排序；无角色用户 `permissions=[]`；无 token → HTTP 401 信封；保留 `/users/me` 仍可访问。
- [ ] 运行测试确认失败。
- [ ] 实现。
- [ ] 运行测试至通过；运行 `pytest` 全量回归。
- [ ] 提交：`git add src/modules/auth test/test_auth_me.py`。

### Task 5: 认证接口契约与前端联调说明

**Files:** Modify `app/src/services/api/auth.ts`、`app/src/services/mock/auth.ts`、`app/src/services/types/auth.ts`（或 `system.ts`）; Test 前端无自动化测试，以 lint/build + 手工验证

- [ ] 定义 `AuthMe` 类型（snake_case，字段与后端 `MeResponse` 一致）。
- [ ] `apiAuthService` 新增 `getMe()`（带 Bearer 调 `/auth/me`）、`logout()`（调 `POST /auth/logout`），登录/验证码保持原逻辑；真实响应拦截由 `client.ts` 统一处理。
- [ ] `mockAuthService` 提供同名契约：`getMe()` 返回 Mock 管理员（`is_superuser: true` 或全部权限码），`logout()` 仅清理本地。
- [ ] 手工验证：登录→`/auth/me`→退出→旧 token 调接口 401。
- [ ] 提交：`git add app/src/services`。

## 六、验收标准

| 编号 | 验收项 | 预期 |
|------|--------|------|
| AUTH-01 | 登录成功 | 返回 token，解码含 `jti/sub/username/email/iat/exp` |
| AUTH-02 | 公开接口 | `/health`、`/captcha`、`/auth/login` 无 token 可访问 |
| AUTH-03 | 自服务接口 | `/auth/me`、`/auth/logout`、`/users/me` 登录即可访问 |
| AUTH-04 | 登出 | 旧 token 调用其他接口 HTTP 401；黑名单 key 存在且带 TTL；重复登出仍返回成功且不延长 TTL |
| AUTH-05 | 登录业务码 | 10001~10004 保持，HTTP 200 |
| AUTH-06 | 禁用用户 | 已登录用户下一次请求 401；登录返回 10004 |
| AUTH-07 | `/auth/me` | 返回用户+角色+权限码；超管返回全部权限码 |
