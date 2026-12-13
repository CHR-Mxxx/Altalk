# Altalk × CHRS OAuth

Altalk 预览版现在只保留 **CHRS 登录**。这篇记录本地 CHRS 的 OAuth 改造、接口、启动方式和验证结果，方便以后迁移到正式域名。

## 1. 架构

```
Altalk (http://127.0.0.1:5180)
  │ 1. 生成 state + code_verifier，跳到 CHRS 授权页
  ▼
CHRS 前端 (http://127.0.0.1:5173/oauth/authorize)
  │ 2. 未登录 → /login?redirect=...；登录后显示授权页
  │ 3. 用户点「允许并继续」
  ▼
CHRS 后端 (http://127.0.0.1:5050)
  │ 4. POST /api/oauth/authorize → 一次性 code
  ▼
Altalk (http://127.0.0.1:5180/?code=...&state=...)
  │ 5. POST /api/oauth/token（code + code_verifier）
  │ 6. GET  /api/oauth/userinfo（Bearer access_token）
  ▼
Altalk 主界面
  │ 7. access token 到期前：POST /api/oauth/token（grant_type=refresh_token）
  │ 8. 退出登录：POST /api/oauth/revoke
```

- 授权码有效期 **300 秒**，access token 有效期 **3600 秒**，refresh token 有效期 **30 天**。
- refresh token 每次使用都会轮换；旧 access token 和旧 refresh token 同时失效。
- 退出登录会吊销 refresh token；revoke 接口是幂等的，找不到 token 也返回 200。
- PKCE 只接受 `S256`；Altalk 是公开客户端，没有 client secret。
- code 与 token 数据库里只存 SHA-256 哈希；code 只能使用一次。
- `state` 由 Altalk 校验；`redirect_uri` 必须与客户端注册值完全一致。

## 2. 端口与服务

| 服务 | 地址 | 启动 |
| --- | --- | --- |
| MySQL 8.0 | `127.0.0.1:3306` | Windows 服务 `MySQL80` |
| CHRS 后端 | `http://127.0.0.1:5050` | `cd C:\chrs-new-website\backend; php artisan serve --host=127.0.0.1 --port=5050` |
| CHRS 前端 | `http://127.0.0.1:5173` | `cd C:\chrs-new-website\frontend; npm run dev` |
| Altalk | `http://127.0.0.1:5180` | `python -m http.server 5180 --bind 127.0.0.1 --directory altalk` |

Vite 固定 5173（`strictPort: true`）。8080 在本机是 Steam，不要用。

## 3. CHRS 后端

### 数据库

迁移：`backend/database/migrations/2026_12_05_000001_create_oauth_tables.php`、`2026_12_05_000002_add_refresh_tokens_to_oauth_tokens.php`

- `oauth_clients`：`client_id`、`name`、`redirect_uris` JSON、`is_public`
- `oauth_codes`：`code_hash`、`client_id`、`user_id`、`redirect_uri`、`code_challenge`、`code_challenge_method`、`scopes`、`expires_at`、`used_at`
- `oauth_tokens`：`token_hash`、`refresh_token_hash`、`client_id`、`user_id`、`scopes`、`expires_at`、`refresh_expires_at`、`last_used_at`、`revoked_at`

迁移会写入公开客户端：

```json
{
  "client_id": "altalk",
  "name": "Altalk",
  "redirect_uris": [
    "http://127.0.0.1:5180/",
    "http://localhost:5180/",
    "http://127.0.0.1:5180/index.html",
    "http://localhost:5180/index.html"
  ],
  "is_public": true
}
```

如果换域名，直接改这条 client 的 `redirect_uris`，同时改 Altalk 的 `redirectUri()` 或页面实际 origin。

### 接口

`GET|POST /api/oauth/authorize`（需要 `auth:sanctum`，即 CHRS 登录态）

请求参数：

```json
{
  "response_type": "code",
  "client_id": "altalk",
  "redirect_uri": "http://127.0.0.1:5180/",
  "code_challenge": "base64url(sha256(verifier))",
  "code_challenge_method": "S256",
  "state": "random",
  "scope": "profile email"
}
```

GET 返回授权页需要的上下文：

```json
{
  "client": { "client_id": "altalk", "name": "Altalk" },
  "redirect_uri": "http://127.0.0.1:5180/",
  "scopes": ["profile", "email"],
  "user": {
    "sub": "OATHTEST",
    "uuid": "OATHTEST",
    "name": "OAuth 测试",
    "email": "oauth-test@altalk.local",
    "avatar_url": null,
    "provider": "chrs"
  }
}
```

POST 返回回跳地址：

```json
{
  "redirect_url": "http://127.0.0.1:5180/?code=...&state=...",
  "expires_in": 300
}
```

`POST /api/oauth/token`

```json
{
  "grant_type": "authorization_code",
  "client_id": "altalk",
  "code": "...",
  "redirect_uri": "http://127.0.0.1:5180/",
  "code_verifier": "..."
}
```

```json
{
  "access_token": "...",
  "refresh_token": "...",
  "token_type": "Bearer",
  "expires_in": 3600,
  "refresh_expires_in": 2592000,
  "scope": "profile email"
}
```

刷新令牌（`grant_type=refresh_token`，每次刷新都会轮换，旧 access/refresh 同时失效）：

```json
{
  "grant_type": "refresh_token",
  "client_id": "altalk",
  "refresh_token": "..."
}
```

返回结构与上面相同，会拿到新的 `access_token` + `refresh_token`。

`POST /api/oauth/revoke`

```json
{
  "client_id": "altalk",
  "token": "...",
  "token_type_hint": "refresh_token"
}
```

`token` 可以是 access token 或 refresh token；返回 `{ "revoked": true }`。公开客户端 + 幂等：找不到 token 也返回 200，避免泄露 token 是否存在。

`GET /api/oauth/userinfo`（`Authorization: Bearer ...`）返回上面的 `user` 结构；已撤销或过期的 token 返回 401。

`PATCH /api/user/name` 不是 OAuth 端点，而是 Altalk 改昵称时用来写回 CHRS 的资料接口。它接受 Altalk 持有的 OAuth access token（Bearer）或 CHRS Sanctum token；没有有效 token 返回 401。请求体：

```json
{ "name": "新昵称" }
```

成功返回 `{ "user": { "id": 20, "uuid": "ALTK0001", "name": "新昵称", ... } }`；`name` 必填、最长 20 个字符。Altalk 前端限制 12 个字符，成功后更新本地 `altalk.auth.v1`，下次 userinfo / 登录会读到新昵称。

错误统一为 `{ "error": "...", "error_description": "..." }`：`invalid_client`、`invalid_grant`（code 无效/过期/已用/redirect 不一致/PKCE 失败，或 refresh token 无效/已撤销/过期）、`invalid_token`（401）。revoke 对未知 token 也返回 200，避免泄露 token 是否存在。

### 关键文件

- `backend/app/Http/Controllers/OAuthController.php`
- `backend/app/Http/Controllers/AuthController.php`（`updateName`）
- `backend/app/Models/OAuthClient.php`
- `backend/app/Models/OAuthCode.php`
- `backend/app/Models/OAuthToken.php`
- `backend/routes/api.php`
- `backend/config/cors.php`
- `backend/database/migrations/2026_12_05_000001_create_oauth_tables.php`
- `backend/database/migrations/2026_12_05_000002_add_refresh_tokens_to_oauth_tokens.php`

`config/cors.php` 允许 `http://127.0.0.1:5180`、`http://localhost:5180`、`http://127.0.0.1:5173`、`http://localhost:5173`。

## 4. CHRS 前端

- `frontend/src/views/OAuthAuthorizeView.vue`：授权确认页；GET 校验、POST 授权、拒绝回跳、切换账号。
- `frontend/src/router/index.ts`：`/oauth/authorize` 路由，`meta.requiresAuth`；未登录时带 `redirect` 去 `/login`。
- `frontend/src/views/LoginView.vue`、`RegisterView.vue`：登录/注册后回到 `route.query.redirect`（只接受以单个 `/` 开头的站内路径）。
- `frontend/src/services/api.ts`：401 时跳 `/login?redirect=<当前路径>`。
- `frontend/src/components/Navbar.vue`：授权页隐藏导航。
- `frontend/vite.config.ts`：5173 / strictPort。

拒绝时前端跳：

```
http://127.0.0.1:5180/?error=access_denied&error_description=...
```

Altalk 会显示「你取消了 CHRS 授权，随时可以重试。」

## 5. Altalk 端

`altalk/assets/js/app.js`：

- 常量：`CHRS_FRONT = 'http://127.0.0.1:5173'`、`CHRS_API = 'http://127.0.0.1:5050/api'`、`CHRS_CLIENT_ID = 'altalk'`。
- 生成 `state`、`code_verifier`，存 `sessionStorage`（`altalk.oauth.state` / `altalk.oauth.verifier`）。
- `beginChrsLogin()` 跳授权页。
- `handleOAuthCallback()` 在 `boot()` 里执行：校验 state → 换 token → 读 userinfo → `completeAuth()`。
- `getAuth()` 检查 `provider === 'chrs'` 和 `expires_at`；access token 过期但 refresh token 仍有效时保留会话。
- `boot()` 发现 access token 过期会先调 `refreshAuth()`；失败才回登录页。
- `startApp()` 会安排 `scheduleRefresh()`，在 access token 到期前 1 分钟静默轮换。
- 登录态只存 `localStorage`（`altalk.auth.v1`），包含 access token、refresh token、user、`expires_at`、`refresh_expires_at`。
- 退出登录会先 `revokeAuth()` 吊销 refresh token，再清本地 token；不会登出 CHRS 网页端。
- `openRename()` 打开改名弹窗，默认选中「同步到 CHRS」；选「仅本地」时只写 `state.profileName` / `state.nameOverride`，不碰 CHRS。
- 同步模式调用 `PATCH /api/user/name`；成功后清空 `nameOverride`，同步 `state.profileName`、`state.authUser.name` 和 `altalk.auth.v1`，所以重新登录/刷新仍显示新昵称。
- 仅本地模式把 `{ uuid, name }` 存进 `nameOverride`（随 `altalk.preview.v1` 持久化）；`startApp()` 和 `scheduleRefresh()` 会在同一个 CHRS uuid 下优先使用本地名，切换账号时自动丢弃。

登录页文案在 `renderAuth()`：`用 CHRS 账号继续`、`使用 CHRS 账号登录`、`OAuth 2.0 · PKCE`。

## 6. 验证记录

环境：Windows 10、Chrome 桌面 1440×900 / 移动 390×844、PHP 8.5.8、Node 22.17.0、MySQL 8.0。

已验证：

1. CHRS 测试账号登录 → 授权页 → 允许 → Altalk 主界面。
2. 刷新 Altalk 仍保持登录（localStorage）。
3. 「拒绝」→ Altalk 显示取消文案；再次登录 CHRS 已登录时直接到授权页。
4. 切换账号 → 回 CHRS 登录。
5. 退出登录 → 回 Altalk 登录页，`altalk.auth.v1` 清空。
6. 移动端 390×844：登录卡、授权卡、主界面均无横向溢出。
7. 后端 curl：login → authorize → token → userinfo 全链路通过；code 复用返回 400。
8. 后端 refresh：旧 access 401、旧 refresh 400、新 access 200；revoke 后新 access 也 401。
9. 浏览器把 `expires_at` 改成过去时间后刷新：自动 refresh 成功，token 轮换且仍停在主界面。
10. 浏览器退出登录后，用退出前的 refresh token 调接口返回 400（吊销生效）。
11. 只出现一个控制台 401：CHRS 未登录时 `/api/user` 的正常探测，不是 Altalk 的错误。
12. 昵称同步：Altalk「我」页点个人卡片 → 输入新名字 → 选「同步到 CHRS」→ `PATCH /api/user/name` 返回 200，页面名字与 `altalk.auth.v1.name` 同步；`GET /api/user` 读到同一个新名字（测试后已还原）。
13. 昵称仅本地：选「仅本地」保存后页面显示新名字并出现“仅本地”标记，刷新仍保留；`/api/oauth/userinfo` 的 CHRS 名字不变。切回「同步到 CHRS」后标记消失，CHRS 名字更新。

测试账号（本机 `chrswebsite` 库）：

```
oauth-test@altalk.local / Altalk123!   # 昵称 OAuth 测试
player@altalk.local   / Altalk123!     # 昵称 CHR_Mxxx-，可在「我」页改名
```

## 7. 已知限制

- 这是本地预览用的最小 OAuth，不是生产级 IdP：
  - refresh token 轮换与 revoke 已实现，但还没有“检测 refresh token 泄露后吊销整个 token family”的复用检测。
  - 同意页是 UI 层确认，没有单独的 consent 表。
  - access token 存在 localStorage，正式版建议换 httpOnly cookie + BFF。
- CHRS 前端 `npm run dev` 正常，`npx vite build` 也能完成打包（170 modules，dist 生成成功）；`npm run build`（`vue-tsc -b && vite build`）仍会被 **原有** 的无关视图 TS 错误挡住（`ChunithmView`、`MaimaiView`、`MilthmView`、`OrzmicView`、`PhigrosView`、`PhiraView`），不是本次 OAuth 代码引入的。正式部署前需要单独清理这些类型错误。
- Altalk 的 OAuth 客户端和回跳地址是写死在本机 127.0.0.1 / localhost 的；换域名需同步改数据库 client 与前端常量。

## 8. 重新拉起

```powershell
# 1. MySQL
Get-Service MySQL80 | Start-Service

# 2. CHRS backend
Start-Process php -ArgumentList 'artisan','serve','--host=127.0.0.1','--port=5050' -WorkingDirectory 'C:\chrs-new-website\backend'

# 3. CHRS frontend
Start-Process pwsh -ArgumentList '-NoProfile','-Command',"Set-Location 'C:\chrs-new-website\frontend'; npm run dev" -WindowStyle Hidden

# 4. Altalk
Start-Process python -ArgumentList '-m','http.server','5180','--bind','127.0.0.1','--directory','C:\Users\caing\Documents\deepseek-harness\default-workspace\altalk' -WindowStyle Hidden
```

打开 <http://127.0.0.1:5180>，用上面的测试账号登录。
