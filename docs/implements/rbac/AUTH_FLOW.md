# 鉴权执行流

> 对应代码：`src/core/deps.py`、`src/core/permissions.py`、`src/modules/rbac/service.py`、`src/modules/rbac/repository.py`、`src/utils/jwt_utils.py`、`src/core/exceptions.py`
> 相关测试：`test/test_auth_deps.py`、`test/test_require_permission.py`、`test/test_jwt_rbac.py`、`test/test_auth_logout.py`

## 一、依赖一览

| 依赖 / 工具 | 位置 | 说明 |
|-------------|------|------|
| `oauth2_scheme` | `src/utils/jwt_utils.py` | `OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)`；缺失 Authorization 头时不抛 FastAPI 原生 401，而是返回 `None`，交由依赖抛出统一信封 |
| `get_current_user` | `src/core/deps.py` | 受保护接口的认证依赖；校验顺序：缺 token/解码失败 → jti 黑名单 → 用户存在 → 账号启用；返回预加载角色权限的 `User` |
| `get_logout_current_user` | `src/core/deps.py` | 登出专用认证依赖；校验签名/过期、用户存在与启用，但**不检查 jti 黑名单**，用于满足重复登出幂等 |
| `get_current_token_payload` | `src/core/deps.py` | 仅解码并校验 JWT（签名/过期），返回 payload；供登出读取 `jti`、`exp` |
| `require_permission(code)` | `src/core/permissions.py` | 权限校验依赖工厂；内部依赖 `get_current_user`，返回权限检查函数 |
| `collect_user_permission_codes(user)` | `src/modules/rbac/service.py`（`src/core/permissions.py` 重导出） | 合并 `user.roles → role.permissions` 的权限码并集去重 |

## 二、受保护接口鉴权总流程

```mermaid
flowchart TD
    A["请求进入受保护路由"] --> B["require_permission(code) 依赖<br/>内部依赖 get_current_user"]
    B --> C{"Authorization 头存在<br/>且为 Bearer token?"}
    C -- 否 --> E401["HTTP 401<br/>code=401<br/>未登录或 token 已过期"]
    C -- 是 --> D["verify_jwt HS256 解码<br/>校验签名与 exp"]
    D -- 非法/过期/异常 --> E401
    D -- 成功 --> F{"payload 含 jti<br/>且 Redis 存在<br/>auth:blacklist:jti?"}
    F -- 是 --> E401
    F -- 否/无 jti --> G["提取 sub 并转 int<br/>失败返回 401"]
    G --> H["查询 users<br/>selectinload roles → permissions"]
    H --> I{"用户存在?"}
    I -- 否 --> E401B["HTTP 401<br/>code=401<br/>用户不存在"]
    I -- 是 --> J{"is_active = true?"}
    J -- 否 --> E401C["HTTP 401<br/>code=401<br/>账号已被禁用"]
    J -- 是 --> K{"is_superuser = true?"}
    K -- 是 --> PASS["放行，返回 current_user"]
    K -- 否 --> L["收集所有角色权限码并集<br/>精确匹配 code"]
    L -- 命中 --> PASS
    L -- 未命中 --> E403["HTTP 403<br/>code=403<br/>无权限执行该操作"]
    PASS --> H2["执行接口处理函数 api"]
```

### 2.1 逐步说明（`get_current_user`）

1. **提取 token**：`token: str | None = Depends(oauth2_scheme)`。由于 `auto_error=False`，无 `Authorization` 头或格式不为 Bearer 时 `token=None`。
2. **解码校验**（`_decode_token`）：
   - `token` 为空 → `_raise_unauthorized()`；
   - 调用 `verify_jwt(token)`（PyJWT `jwt.decode`，算法 `HS256`）；任何异常（过期、非法、其他校验失败）→ `_raise_unauthorized()`；
   - 均返回默认 401：`HTTP 401`，`{"code": 401, "message": "未登录或 token 已过期", "data": null}`。
3. **jti 黑名单检查**：
   - 读取 `payload.get("jti")`；
   - 仅当 `jti` 为非空真值时，检查 Redis key `auth:blacklist:{jti}` 是否存在；
   - 存在 → 抛默认 401 信封；
   - **无 `jti` 的旧令牌跳过黑名单检查**（兼容升级前签发的令牌）。
4. **提取用户 ID**（`_extract_user_id`）：
   - `int(payload.get("sub"))`；`sub` 缺失、为 `None` 或非数字字符串（`TypeError`/`ValueError`）→ 默认 401 信封。
5. **查询用户并预加载权限**（`_load_user_with_permissions`）：
   - 委托 `RbacRepository.get_user_with_access(user_id)` 执行 `select(User).options(selectinload(User.roles).selectinload(Role.permissions)).where(User.id == user_id)`；
   - 显式 `selectinload` 避免异步会话下访问 `roles` / `permissions` 触发懒加载错误；
   - 查询不到 → HTTP 401，`code=401`，`message="用户不存在"`。
6. **账号启用校验**（`_validate_user`）：
   - `is_active` 为假 → HTTP 401，`code=401`，`message="账号已被禁用"`。
7. **返回用户对象**：将已预加载角色与权限的 `User` 注入后续依赖或接口参数。

### 2.2 授权判定（`require_permission`）

```python
def require_permission(code: str) -> Callable[..., Awaitable[User]]:
    async def permission_checker(
        current_user: User = Depends(get_current_user),
    ) -> User:
        if has_permission(current_user, code):
            return current_user
        raise BizException(
            code=ERROR_CODE_403,
            message=ERROR_MSG_403,
            http_status=ERROR_CODE_403,
        )

    setattr(permission_checker, "required_permission", code)
    return permission_checker
```

> `has_permission(user, code)` 定义在 `src/modules/rbac/service.py`：`user.is_superuser` 为真直接返回 `True`，否则判断 `code` 是否属于 `collect_user_permission_codes(user)` 收集的角色权限并集。

判定顺序与语义：

1. **认证先行**：`get_current_user` 的任何失败直接以 HTTP 401 终止，不进入权限判断。
2. **超管放行**：`current_user.is_superuser` 为真立即返回，不要求任何角色或权限点。
3. **多角色并集精确匹配**：`collect_user_permission_codes` 遍历 `user.roles`，收集每个角色 `role.permissions` 中非空 `permission.code` 到 `set`，再判断所需 `code` 是否在集合中。
   - 用户无角色 → 集合为空 → 403（**不是 401，也不是 500**）；
   - 匹配为字符串精确匹配，不支持通配；
   - 重复权限码自动去重；权限变更在下一次请求立即生效。
4. **拒绝**：抛出 `BizException(code=403, message="无权限执行该操作", http_status=403)`，处理器输出：
   ```json
   {"code": 403, "message": "无权限执行该操作", "data": null}
   ```
   HTTP 状态码为 `403`。

### 2.3 401 消息场景对照

| 触发条件 | HTTP 状态 | 响应体 `code` | 响应体 `message` |
|----------|-----------|---------------|------------------|
| 缺少 Authorization 头 / 非 Bearer / token 为空 | 401 | 401 | `未登录或 token 已过期` |
| token 非法（签名错误、格式错误） | 401 | 401 | `未登录或 token 已过期` |
| token 已过期 | 401 | 401 | `未登录或 token 已过期` |
| `jti` 命中 Redis 黑名单 | 401 | 401 | `未登录或 token 已过期` |
| `sub` 缺失或无法转为整数 | 401 | 401 | `未登录或 token 已过期` |
| token 对应用户不存在 | 401 | 401 | `用户不存在` |
| 用户 `is_active=false` | 401 | 401 | `账号已被禁用` |

> 黑名单检查发生在用户查询之前：即使令牌对应用户已不存在，只要 `jti` 在黑名单中，也返回默认的「未登录或 token 已过期」。

### 2.4 403 场景对照

| 触发条件 | HTTP 状态 | 响应体 `code` | 响应体 `message` |
|----------|-----------|---------------|------------------|
| 已登录用户（非超管）不具备接口所需权限码 | 403 | 403 | `无权限执行该操作` |
| 已登录用户没有任何角色，访问受保护接口 | 403 | 403 | `无权限执行该操作` |
| 多角色均不含所需权限码 | 403 | 403 | `无权限执行该操作` |

### 2.5 即时生效（无跨请求缓存）

- `get_current_user` 每次请求都通过当前数据库会话重新查询用户及 `roles → permissions`；
- JWT payload 仅包含 `sub`、`username`、`email`、`jti`、`iat`、`exp`，**不写入权限码**；
- 修改用户角色、角色权限、删除角色/权限、禁用用户后，目标用户下一次请求即按最新数据判定，已签发令牌无需重新登录（除非被禁用或登出）。

## 三、登出专用鉴权路径

`POST /api/v1/auth/logout` 同时依赖 `get_logout_current_user` 与 `get_current_token_payload`（详见 [认证接口契约](./AUTH_API_CONTRACT.md)）：

```mermaid
flowchart TD
    A["POST /api/v1/auth/logout"] --> U["get_logout_current_user"]
    A --> P["get_current_token_payload"]
    U --> D1["_decode_token 校验签名与 exp<br/>缺失/非法/过期 → 401"]
    D1 --> D2["提取 sub 查询用户<br/>不存在 → 401 用户不存在<br/>禁用 → 401 账号已被禁用"]
    D2 --> OK1["返回 user"]
    P --> D3["_decode_token<br/>返回 payload"]
    D3 --> OK2["payload 含 jti 与 exp"]
    OK1 --> S["AuthService.logout(payload, redis)"]
    OK2 --> S
    S --> R["SET auth:blacklist:jti 1 EX remaining NX<br/>返回 True"]
```

关键差异：

- `get_logout_current_user` **不检查** Redis 黑名单，因此持有已登出令牌再次调用 `/logout` 仍能通过认证，并由 `SET ... NX` 保证不重写已有 key，从而实现「重复登出幂等且不延长 TTL」。
- `get_logout_current_user` 同样校验用户存在且启用；禁用用户调用登出返回 HTTP 401「账号已被禁用」；无 token / 非法 / 过期返回默认 401。
- 除 `/auth/logout` 外的所有受保护接口均使用 `get_current_user`，命中黑名单即返回 401。
- `get_current_token_payload` 只做解码校验，不访问数据库或 Redis。
- 登出接口没有声明权限码；`test/test_api_permission_map.py` 将其记录为无权限码路由之一。

## 四、JWT 与黑名单工具

### 4.1 令牌参数与载荷

| 项目 | 实现 |
|------|------|
| 算法 | `HS256`（`src/utils/jwt_utils.py:ALGORITHM`） |
| 密钥 | 模块内固定 `SECRET_KEY`（当前实现未迁移到配置项） |
| 有效期 | `TOKEN_EXPIRE_MINUTES = 30`（30 分钟） |
| 签发 `sub` | 用户 ID 的**字符串**（`str(user.id)`） |
| 签发 `username` | 用户名 |
| 签发 `email` | 邮箱 |
| 签发 `jti` | `encode_jwt` 自动生成 UUID4 字符串；调用方显式传入且非空时保留调用方值 |
| 签发 `iat` / `exp` | 当前 UTC 时间、当前 UTC + 30 分钟；`encode_jwt` 总是覆盖这两个字段 |
| 不包含 | 权限码、角色列表等授权数据 |

登录签发的 token 示例载荷（解码后）：

```json
{
  "sub": "1",
  "username": "admin",
  "email": "admin@example.com",
  "jti": "550e8400-e29b-41d4-a716-446655440000",
  "iat": 1798000000,
  "exp": 1798001800
}
```

### 4.2 工具函数

| 函数 | 行为 |
|------|------|
| `encode_jwt(payload)` | 复制调用方 payload，未提供 `jti` 时写入 UUID4 字符串，写入 `exp`（+30 分钟）与 `iat`，返回 HS256 token |
| `verify_jwt(token)` | `jwt.decode(token, key, algorithms=["HS256"])`；过期抛 `Exception("token已经过期")`；非法抛 `Exception("非法token")`；其他异常抛 `Exception("token校验失败: ...")`。`get_current_user` 捕获所有异常后统一返回 401 |
| `get_token_remaining_seconds(payload)` | 读取 `payload["exp"]`：缺失返回 0；`datetime` 取 `.timestamp()`；数值/字符串转 `float`（失败返回 0）；返回 `max(int(exp_ts - time.time()), 0)` |
| `jti_blacklist_key(jti)` | 返回 `f"auth:blacklist:{jti}"` |
| `oauth2_scheme` | `OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)` |

### 4.3 黑名单存储规则

- Redis key：`auth:blacklist:{jti}`
- value：`"1"`
- TTL：写入时的令牌剩余有效秒数（`get_token_remaining_seconds(payload)`）
- 写入命令：`SET key "1" EX remaining_seconds NX`
- `NX` 语义：key 已存在时不覆盖、不重置 TTL，从而保证重复登出不延长黑名单有效期；
- 本地开发使用 `fakeredis` 内存实现，进程重启后黑名单清空（仅影响本地开发；生产环境使用真实 Redis）；
- 旧令牌不含 `jti` 时无法写入黑名单，登出直接返回成功，令牌自然过期。

## 五、相关测试对应

| 场景 | 测试用例 |
|------|----------|
| 缺 token / 非法 / 过期 / 黑名单 / 用户不存在 / 禁用 401 信封 | `test/test_auth_deps.py`（9 项） |
| 权限 403、无角色 403、超管放行、多角色并集、撤销权限即时生效 | `test/test_require_permission.py`（6 项） |
| JWT `jti/iat/exp`、剩余有效期、黑名单 key、`auto_error=False` | `test/test_jwt_rbac.py`（6 项） |
| 登出黑名单生效、重复登出不延长 TTL、旧令牌兼容、未登录/禁用拒绝 | `test/test_auth_logout.py`（5 项） |
| 401/403 HTTP 状态与统一信封 | `test/test_exceptions_http_status.py`（4 项） |
| 全量受保护路由无 token 均 401 | `test/test_api_permission_map.py::test_all_protected_routes_return_401_without_token` |
