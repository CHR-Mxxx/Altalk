# Altalk 部署与接口配置

这份文档列出跑起来需要准备的服务、端口、环境变量和接口，方便把 Altalk 和它的 CHRS 登录 / 好友 / 空间部署到其他机器。默认配置面向本机开发；换域名时按下面标注的位置修改。

## 1. 运行组件与端口

| 组件 | 默认地址 | 说明 |
| --- | --- | --- |
| MySQL | `127.0.0.1:3306`，库 `chrswebsite` | CHRS 与 Altalk 社交 / 角色卡数据 |
| CHRS 后端（Laravel / PHP） | `http://127.0.0.1:5050` | API 前缀 `/api`：登录、OAuth、角色卡、好友、空间、爱发电 |
| CHRS 前端（Vue 3 + Vite） | `http://127.0.0.1:5173` | 登录页与 OAuth 授权确认页 `/oauth/authorize` |
| Altalk 静态页面 | `http://127.0.0.1:5180` | 桌面版内置；浏览器预览时手动启动。也是 CHRS OAuth 的回调源 |
| Altalk 本地 AI 代理 | `http://127.0.0.1:5190` | 提供 `/api/chat`、`/api/health`、`/api/record`；保存对话视频到桌面 |

桌面版（MyGo）启动时会自动起 5180 静态文件和 5190 Go 代理；CHRS 前后端需要另外启动或部署。

## 2. CHRS 后端配置（Laravel）

### 2.1 `.env`

```dotenv
APP_URL=http://127.0.0.1:5050
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=chrswebsite
DB_USERNAME=...
DB_PASSWORD=...

# 爱发电（Afdian / ifdian）开放平台
IFDIAN_USER_ID=...
IFDIAN_TOKEN=...
```

`IFDIAN_USER_ID` 与 `IFDIAN_TOKEN` 来自爱发电开发者后台；代理签名、查询订单、webhook 校验都使用这两项。修改 `.env` 后执行 `php artisan config:clear`，可用 `GET /api/ifdian/ping` 检查通路（返回 pong 表示爱发电接口可用）。

### 2.2 数据库迁移

在 CHRS 后端目录运行：

```powershell
php artisan migrate
```

需要的迁移（都在 `database/migrations`）：

- `2026_12_05_000001_create_oauth_tables.php`、`2026_12_05_000002_add_refresh_tokens_to_oauth_tokens.php`：OAuth 客户端 / 授权码 / token。
- `2026_12_16_000001_add_altalk_roles_and_cards.php`：Altalk 角色（普通用户 / 管理员 / 总管理员）与角色卡修订。
- `2026_12_27_000001_rename_ifdian_processed_orders_user_id.php`：爱发电订单字段修正。
- `2026_12_27_000002_create_altalk_social_tables.php`：关注、好友、私信、空间内容。
- `2026_12_31_000001_add_attachment_to_altalk_posts.php`：空间内容二创附件列（`altalk_posts.attachment`）。
- `2026_12_30_000001_reset_altalk_roles_to_member.php`：把 Altalk 角色统一重置为普通成员，仅站长 `CHR_Mxxx-`（或第一个站长账号）保留 Altalk 总管理员；旧的管理员授权需要站长重新授予。

### 2.3 CORS

编辑 `config/cors.php`，把 Altalk 与 CHRS 前端的来源都加入 `allowed_origins`：

```php
'allowed_origins' => [
    'http://127.0.0.1:5180',
    'http://localhost:5180',
    'http://127.0.0.1:5173',
    'http://localhost:5173',
    // 生产环境追加你的域名，例如：
    // 'https://altalk.example.com',
    // 'https://chrs.example.com',
],
```

### 2.4 OAuth 客户端与回调地址

`oauth_clients` 表中需要有公共客户端 `altalk`（无 client secret，PKCE S256）：

| 字段 | 值 |
| --- | --- |
| `client_id` | `altalk` |
| `name` | `Altalk` |
| `redirect_uris` | JSON 数组：`["http://127.0.0.1:5180/", "http://localhost:5180/", "http://127.0.0.1:5180/index.html", "http://localhost:5180/index.html"]` |

- 授权端点：`GET/POST /api/oauth/authorize`（需 Sanctum 登录态；由 CHRS 前端 `/oauth/authorize` 页面调用）。
- 换取 token：`POST /api/oauth/token`（支持 `authorization_code` 与 `refresh_token`）。
- 用户信息：`GET /api/oauth/userinfo`；刷新 / 吊销：`POST /api/oauth/revoke`。
- access token 有效 1 小时，refresh token 30 天且每次刷新轮换。
- 如果 Altalk 的访问源改了（例如部署到 `https://altalk.example.com`），需要同步更新：`oauth_clients.redirect_uris`、`config/cors.php`、`main.go` 的 `appOrigin` 与 `isAllowedNavigation` 白名单、Altalk 的 `chrsFront` / `chrsApi` 配置。
- OAuth 细节排查见 [chrs-oauth.md](chrs-oauth.md)。

### 2.5 爱发电绑定与 Contributor 标识

- 用户在 CHRS「Dashboard → 爱发电账号」里输入**赞助订单号**（默认方式）或 **24 位爱发电用户 ID** 绑定。
- 订单号方式会调用爱发电 `/api/open/query-order` 核实订单并记录 `ifdian_processed_orders`；绑定成功后 `users.badge` 升级为 `contributor`，页面显示**紫色 Contributor** 标识。
- 徽章有两种：`users.badge = contributor` 是**爱发电专属的紫色 Contributor**，只能由爱发电绑定 / webhook 发放，后台接口与站长后台都不能手动设置；`users.badge = supporter` 是**站长手动授予的橙色 Contributor**，只有站长在 CHRS「Owner Panel → All Users」里可以设置或清除。两种在站内都显示文字 `Contributor`，但颜色不同（紫 = 爱发电，橙 = 站长设置）。
- 爱发电后台配置的 webhook 推送地址应为：`POST <CHRS 后端公网地址>/api/ifdian/webhook`（该路由无需登录）。webhook 收到订单后会再次通过爱发电接口校验并发放 Contributor 标识；同一订单只处理一次。
- 解绑只清除 `ifdian_user_id`，不会撤回已获得的 Contributor 标识。
- 绑定有频控：同一爱发电账号的绑定 / 解绑周期与多账号切换会被临时锁定（`binding-status` 会返回锁定信息）。

### 2.6 角色卡与社交接口

- 角色卡：`/api/altalk/cards`、`/api/altalk/cards/revisions` 以及审核接口（管理员 / 总管理员身份由 `users.altalk_role` 控制）。详见 [cards.md](cards.md)。
- Altalk 角色授予：只有站长（`users.role = site_owner`）可以在 CHRS「Owner Panel → All Users」里把某个账号设为 Altalk 管理员或撤销（`POST /api/owner/altalk-role`，`altalk_role` 为 `admin` / `user`）。站长本人固定是 Altalk 总管理员（`super_admin`），其角色不能被修改。CHRS 的战队队长 / 战队管理员 / 站管在 Altalk 里都只是普通成员，不代表 Altalk 管理权限；旧数据经 `2026_12_30_000001_reset_altalk_roles_to_member.php` 重置后需要站长重新授予。
- 好友 / 关注 / 私信 / 空间：`/api/altalk/social/*`，请求字段与返回结构见 [social.md](social.md)。

## 3. CHRS 前端

```powershell
cd <CHRS 前端目录>
npm install
npm run dev          # http://127.0.0.1:5173（Vite 配置固定 strictPort 5173）
```

- 前端通过相对 `/api` 或 Vite 代理访问 CHRS 后端。
- OAuth 授权确认页位于 `/oauth/authorize`，未登录会跳到 `/login?redirect=/oauth/authorize?...`，登录后返回授权页。
- 生产构建：`npm run build`（构建产物在 `dist/`，由 Nginx 等静态服务器托管，需把 `/api` 反向代理到 Laravel）。

## 4. Altalk 桌面版配置

### 4.1 CHRS 服务地址

默认使用本机 `http://127.0.0.1:5173` 与 `http://127.0.0.1:5050/api`。如果 CHRS 部署在其他机器 / 域名，新建 `%APPDATA%\Altalk\altalk.config.json`：

```json
{
  "chrsFront": "https://你的-chrs-前端地址",
  "chrsApi": "https://你的-chrs-后端地址/api"
}
```

`chrsApi` 要包含 `/api`；前端会用它拼接 `/oauth/token`、`/oauth/userinfo`、`/oauth/revoke` 以及 `/altalk/...` 接口。

### 4.2 AI 代理配置

首次启动会从 `server/config.example.json` 复制到 `%APPDATA%\Altalk\config.json`（也可以通过「我 → AI 接口」在界面里填写并保存到浏览器）。字段说明：

```json
{
  "baseUrl": "https://api.deepseek.com",
  "model": "deepseek-chat",
  "apiKey": "默认上游 Key",
  "port": 5190,
  "keys": {
    "https://apihub.agnes-ai.com/v1": "Agnes 国际站 Key",
    "https://api.agnes-ai.cn/v1": "Agnes 国内站 Key"
  }
}
```

支持的环境变量：

- `DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`、`DEEPSEEK_MODEL`
- `AGNES_INTL_API_KEY`、`AGNES_CN_API_KEY`
- `ALTALK_AI_PORT`（代理端口，默认 5190）
- `ALTALK_CONFIG_PATH`（配置文件路径）
- `ALTALK_RECORD_DIR`（录像保存目录，默认桌面 `Altalk 录制`）
- `ALTALK_CHRS_FRONT`、`ALTALK_CHRS_API`（浏览器预览时覆盖 CHRS 地址）

`GET http://127.0.0.1:5190/api/health` 返回 `{ ok, configured, model, baseUrl, keySources, recordDir }`，可用来确认代理是否就绪。

### 4.3 浏览器预览模式

```powershell
# 在 Altalk 仓库根目录
python -m http.server 5180 --bind 127.0.0.1
go run ./cmd/altalk-server          # 可选：AI 代理 + 录像落盘
```

浏览器访问 `http://127.0.0.1:5180/`，CHRS 地址可用 `window.ALTALK_CHRS_FRONT` / `window.ALTALK_CHRS_API` 或对应环境变量覆盖。

## 5. 生产部署清单

1. MySQL 就绪，CHRS 后端 `php artisan migrate` 成功。
2. CHRS 后端 `.env` 配置好数据库、`APP_URL`、`IFDIAN_*`，`php artisan config:clear`。
3. CHRS 前端构建并部署，确认 `/oauth/authorize` 可访问且回跳地址与 `oauth_clients.redirect_uris` 一致。
4. `config/cors.php` 包含 Altalk 与 CHRS 前端来源。
5. 爱发电后台 webhook 指向 `/api/ifdian/webhook`，用 `GET /api/ifdian/ping` 与一次真实订单绑定验证 Contributor 发放。
6. Altalk 桌面版写 `altalk.config.json` 指向线上 CHRS；AI Key 在 `config.json` 或界面中配置。
7. 防火墙只需暴露 CHRS 后端与前端端口；5180 / 5190 是 Altalk 本机服务，不需要对外开放。
