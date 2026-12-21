# 认证接口契约

> 对应代码：`src/modules/auth/{api,service,schema}.py`、`src/modules/captcha/{api,service,schema}.py`、`src/core/deps.py`、`src/utils/jwt_utils.py`
> 相关测试：`test/test_auth_login.py`、`test/test_auth_logout.py`、`test/test_auth_me.py`、`test/test_auth_deps.py`
> 路由前缀：`/api/v1/auth`，标签 `Auth`（`src/modules/auth/api.py`）

## 一、通用约定

### 1.1 请求头与响应信封

- 登录外需要认证的接口使用请求头：`Authorization: Bearer <access_token>`。
- 成功响应统一信封：`{"code": 200, "message": "success", "data": ...}`（`src/core/base_schema.py:ResponseSchema`）。
- 业务失败（`BizException`）响应体：`{"code": <业务码或状态码>, "message": "<消息>", "data": null}`。
- 登录相关业务失败保持 **HTTP 200 + 业务码**（`BizException.http_status` 默认 200）。
- 认证失败返回 **HTTP 401**，授权失败返回 **HTTP 403**，响应体仍为统一信封（见下）。

### 1.2 请求体校验

- 请求体由 Pydantic v2 Schema 校验；字段缺失或类型错误时由 FastAPI 默认返回 HTTP 422（不属于 `BizException` 统一信封范围）。

## 二、验证码接口（登录前置，公开）

> 路由前缀 `/api/v1/captcha`，标签 `验证码`；无认证依赖。

### 2.1 获取验证码

- `GET /api/v1/captcha`
- 成功响应（`ResponseSchema[CaptchaRead]`）：

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "key": "550e8400-e29b-41d4-a716-446655440000",
    "image": "data:image/png;base64,iVBORw0KGgo..."
  }
}
```

实现要点（`CaptchaService.create_captcha`）：

- 生成 4 位大写字母/数字验证码（将 `0→O`、`1→I`、`5→S` 去除易混淆字符）；
- `key` 为 UUID4 字符串，Redis 写入 `captcha:{key}` = 验证码文本，TTL `CAPTCHA_EXPIRE = 300` 秒（5 分钟）；
- `image` 为 162×54 PNG 图片的 base64 data URL。

### 2.2 验证验证码

- `POST /api/v1/captcha`
- 请求体（`CaptchaVerifyRequest`）：

```json
{
  "key": "550e8400-e29b-41d4-a716-446655440000",
  "code": "A3BX"
}
```

- 成功响应：`{"code": 200, "message": "success", "data": true}`。
- 失败（HTTP 200）：
  - 验证码不存在或已过期：`code=10001`，`message="验证码不存在或已过期"`；
  - 验证码不匹配（忽略大小写比较）：`code=10002`，`message="验证码错误"`；
  - 校验成功后 `CaptchaService.verify_captcha` 删除 `captcha:{key}`（一次性使用）。

## 三、登录

### 3.1 接口定义

| 项目 | 内容 |
|------|------|
| 方法与路径 | `POST /api/v1/auth/login` |
| 访问级别 | 公开（无认证依赖、无权限码） |
| 处理函数 | `src/modules/auth/api.py:login` |
| 请求 Schema | `LoginRequest`：`username: str`、`password: str`、`captcha_key: str`、`captcha_code: str`（均为必填） |
| 响应 Schema | `ResponseSchema[TokenResponse]`；`TokenResponse`：`access_token: str`、`token_type: str = "bearer"` |

### 3.2 请求示例

```http
POST /api/v1/auth/login
Content-Type: application/json

{
  "username": "admin",
  "password": "123456",
  "captcha_key": "550e8400-e29b-41d4-a716-446655440000",
  "captcha_code": "A3BX"
}
```

### 3.3 成功响应示例

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIiwidXNlcm5hbWUiOiJhZG1pbiIsImVtYWlsIjoiYWRtaW5AZXhhbXBsZS5jb20iLCJqdGkiOiI1NTBlODQwMC1lMjliLTQxZDQtYTcxNi00NDY2NTU0NDAwMDAiLCJpYXQiOjE3OTgwMDAwMDAsImV4cCI6MTc5ODAwMTgwMH0.<signature>",
    "token_type": "bearer"
  }
}
```

### 3.4 登录流程（`AuthService.login`）

1. **验证码校验**：构造 `CaptchaVerifyRequest(key=data.captcha_key, code=data.captcha_code)` 调用 `CaptchaService.verify_captcha`；不存在/过期抛 `10001`，错误抛 `10002`；成功后删除验证码 key。
2. **查询用户**：`UserRepository.get_by_username(data.username)`；不存在抛 `BizException(code=10002, message="用户不存在")`。
3. **账号启用校验**：`is_active` 为假抛 `BizException(code=10004, message="用户已被禁用")`。
4. **密码校验**：`verify_password(data.password, user.hashed_password)`（bcrypt）；不匹配抛 `BizException(code=10003, message="密码错误")`。
5. **更新登录时间**：`user.last_login = datetime.now()`，`UserRepository.update(user)`（flush + refresh）。
6. **签发令牌**：
   ```python
   payload = {"sub": str(user.id), "username": user.username, "email": user.email}
   token = encode_jwt(payload)
   ```
   `encode_jwt` 自动写入 `jti`（UUID4）、`iat`、`exp`（UTC + 30 分钟），算法 HS256。
7. **返回**：`TokenResponse(access_token=token)`，`token_type` 默认 `"bearer"`。

### 3.5 令牌载荷说明

| 字段 | 值/来源 | 说明 |
|------|---------|------|
| `sub` | `str(user.id)` | 用户 ID 字符串 |
| `username` | `user.username` | 用户名 |
| `email` | `user.email` | 邮箱 |
| `jti` | 自动生成 UUID4 字符串 | 唯一令牌 ID，用于黑名单；调用方已传入非空值则保留 |
| `iat` | 签发时 UTC 时间 | 签发时间 |
| `exp` | 签发时 UTC + 30 分钟 | 过期时间（`TOKEN_EXPIRE_MINUTES = 30`） |
| 权限数据 | 不写入 | 授权每次从数据库读取 |

### 3.6 登录失败响应矩阵

以下失败均返回 **HTTP 200**，响应体 `data` 为 `null`：

| 场景 | 校验阶段 | 响应示例 |
|------|----------|----------|
| 验证码不存在或已过期 | 验证码 | `{"code": 10001, "message": "验证码不存在或已过期", "data": null}` |
| 验证码错误 | 验证码 | `{"code": 10002, "message": "验证码错误", "data": null}` |
| 用户不存在 | 账号 | `{"code": 10002, "message": "用户不存在", "data": null}` |
| 密码错误 | 密码 | `{"code": 10003, "message": "密码错误", "data": null}` |
| 用户已被禁用 | 账号启用 | `{"code": 10004, "message": "用户已被禁用", "data": null}` |

> 说明：`10002` 同时用于「验证码错误」与「用户不存在」属于既有约定，本期未调整；前端按 `message` 展示错误文案。验证码在文本匹配成功后即被删除，因此若验证码正确但后续账号/密码校验失败，再次登录需重新获取验证码。

## 四、登出

### 4.1 接口定义

| 项目 | 内容 |
|------|------|
| 方法与路径 | `POST /api/v1/auth/logout` |
| 访问级别 | 仅需登录（无权限码） |
| 认证依赖 | `get_logout_current_user`（校验签名/过期、用户存在且启用，**跳过黑名单拒绝**） + `get_current_token_payload`（返回解码后的 payload） |
| 请求体 | 无 |
| 响应 Schema | `ResponseSchema[bool]` |

### 4.2 请求示例

```http
POST /api/v1/auth/logout
Authorization: Bearer <access_token>
```

### 4.3 成功响应示例

HTTP 200：

```json
{
  "code": 200,
  "message": "success",
  "data": true
}
```

### 4.4 黑名单写入规则（`AuthService.logout(payload, redis)`）

| 条件 | 处理 | 返回 |
|------|------|------|
| 缺少/非法/过期 token | `get_logout_current_user` 或 `get_current_token_payload` 抛 HTTP 401 统一信封（`未登录或 token 已过期`） | 401 |
| 用户不存在 | `get_logout_current_user` 抛 HTTP 401（`用户不存在`） | 401 |
| 账号被禁用 | `get_logout_current_user` 抛 HTTP 401（`账号已被禁用`） | 401 |
| payload 无 `jti`（升级前签发的旧令牌） | 不写黑名单，直接返回成功 | 200，`data=true` |
| 剩余有效秒数 `<= 0`（`get_token_remaining_seconds` 返回 0） | 不写黑名单，直接返回成功 | 200，`data=true` |
| key `auth:blacklist:{jti}` 不存在 | 执行 `SET key "1" EX remaining_seconds NX`，TTL = 剩余有效秒数 | 200，`data=true` |
| key 已存在（令牌已在黑名单 / 重复登出） | `NX` 不生效，**不覆盖、不延长原 TTL** | 200，`data=true` |

关键实现：

```python
jti = payload.get("jti")
if not jti:
    return True

remaining_seconds = get_token_remaining_seconds(payload)
if remaining_seconds <= 0:
    return True

key = jti_blacklist_key(str(jti))
await client.set(key, "1", ex=remaining_seconds, nx=True)
return True
```

完整语义：

- **幂等**：同一 token 连续调用 `POST /api/v1/auth/logout` 多次，每次均返回 HTTP 200、`data=true`；由于登出依赖 `get_logout_current_user` 不检查黑名单，且 Redis 写入带 `NX`，已存在的黑名单 key 的 TTL 不会被重置或延长。
- **令牌失效**：登出后使用该 token 访问其他受保护接口，`get_current_user` 检查 `auth:blacklist:{jti}` 存在，返回 HTTP 401（`code=401`）。
- **旧令牌兼容**：无 `jti` 的旧 token 登出成功但不写黑名单，在剩余有效期内仍可继续使用，直至自然过期。
- **依赖差异**：其他受保护接口使用 `get_current_user`（命中黑名单即 401）；仅 `/auth/logout` 使用 `get_logout_current_user`。
- **存储**：黑名单位于 Redis（本地开发为 fakeredis 内存实现，进程重启后清空）；不写数据库。

## 五、当前用户信息与权限

### 5.1 接口定义

| 项目 | 内容 |
|------|------|
| 方法与路径 | `GET /api/v1/auth/me` |
| 访问级别 | 仅需登录（无权限码） |
| 认证依赖 | `get_current_user` |
| 处理函数 | `src/modules/auth/api.py:get_me` |
| 响应 Schema | `ResponseSchema[MeResponse]` |

`MeResponse` 字段：

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | `int` | 用户 ID |
| `username` | `str` | 用户名 |
| `email` | `str` | 邮箱 |
| `is_active` | `bool` | 是否启用 |
| `is_superuser` | `bool` | 是否超级管理员 |
| `roles` | `list[RoleBrief]` | 已分配角色简要信息，元素为 `{"id": int, "code": str, "name": str}` |
| `permissions` | `list[str]` | 权限码数组（规则见 5.4） |

### 5.2 请求示例

```http
GET /api/v1/auth/me
Authorization: Bearer <access_token>
```

### 5.3 成功响应示例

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
    "roles": [
      { "id": 1, "code": "admin", "name": "管理员" }
    ],
    "permissions": [
      "agent:create",
      "agent:delete",
      "agent:list",
      "agent:publish",
      "agent:read",
      "agent:rollback",
      "agent:start",
      "agent:stop",
      "agent:update"
    ]
  }
}
```

> 上述 `permissions` 仅为示例片段；实际返回数组中权限码按字典序升序排列。

### 5.4 权限码返回规则（`AuthService.get_me`）

| 用户类型 | `roles` | `permissions` |
|----------|---------|---------------|
| 普通用户（`is_superuser=false`） | `user.roles` 映射为 `RoleBrief(id, code, name)` | `sorted(collect_user_permission_codes(user))`：所有已分配角色所绑定的权限码并集，去重后字典序排序；未分配角色时为 `[]`；包含角色绑定的自定义权限码 |
| 超级管理员（`is_superuser=true`） | 同上（仍返回该用户实际关联的角色；未绑定角色则为 `[]`） | 执行 `SELECT DISTINCT code FROM permissions ORDER BY code`，返回**当前数据库全部权限码**，包含内置与自定义权限点，已按 `code` 排序 |

补充说明：

- `roles` 中的角色不展开权限列表，仅 `id/code/name`。
- 超管权限码来自 `permissions` 表全量，不要求挂在任何角色下。
- 普通用户权限码只来自其角色关联，不受 `is_superuser` 影响。
- `/auth/me` 本身不声明权限码，任何已登录且启用的用户均可访问。
- `get_current_user` 已在查询时预加载 `roles → permissions`，`get_me` 直接读取关联数据。

### 5.5 `/auth/me` 失败响应

复用 `get_current_user` 的全部 401 行为：

| 场景 | HTTP 状态 | 响应体 |
|------|-----------|--------|
| 缺少 Authorization 头 / 非法 / 过期 / 黑名单 / `sub` 非法 | 401 | `{"code": 401, "message": "未登录或 token 已过期", "data": null}` |
| 用户不存在 | 401 | `{"code": 401, "message": "用户不存在", "data": null}` |
| 账号被禁用 | 401 | `{"code": 401, "message": "账号已被禁用", "data": null}` |

## 六、保留接口：`GET /api/v1/users/me`

| 项目 | 内容 |
|------|------|
| 访问级别 | 仅需登录（`Depends(get_current_user)`，无权限码） |
| 响应 Schema | `ResponseSchema[UserRead]`：`id`、`username`、`email`、`is_active` |
| 说明 | 既有接口保持不变；不返回角色与权限码。需要权限码时使用 `GET /api/v1/auth/me` |

## 七、Schema 清单（`src/modules/auth/schema.py`）

| Schema | 字段 | 使用位置 |
|--------|------|----------|
| `LoginRequest` | `username: str`、`password: str`、`captcha_key: str`、`captcha_code: str` | `POST /auth/login` 请求体 |
| `TokenResponse` | `access_token: str`、`token_type: str = "bearer"` | 登录响应 `data` |
| `RoleBrief` | `id: int`、`code: str`、`name: str`（`from_attributes=True`） | `/auth/me` 响应 `roles` 元素 |
| `MeResponse` | `id`、`username`、`email`、`is_active`、`is_superuser`、`roles: list[RoleBrief]`、`permissions: list[str]` | `/auth/me` 响应 `data` |
