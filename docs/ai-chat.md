# AI 私聊接入说明

Altalk 的 AI 只出现在 **联系人 Tab → 角色私聊** 里。群聊是纯手动的，不会调用任何模型。

## 链路

```
浏览器 (Altalk)
  │  POST http://127.0.0.1:5190/api/chat
  ▼
本地 Go 代理 (server/server.go 或 cmd/altalk-server)
  │  POST https://api.deepseek.com/chat/completions
  ▼
DeepSeek API
```

代理存在的意义是 **不让 API Key 出现在静态页面里**。`index.html` / `app.js` 会被任何访问者下载，把 Key 写进前端等于公开。

## 启动

```powershell
# 在 Altalk 仓库根目录执行
# 复制 server/config.example.json 为 server/config.json，填入 apiKey
go run ./cmd/altalk-server
```

`config.json`：

```json
{
  "apiKey": "",
  "baseUrl": "https://api.deepseek.com",
  "model": "deepseek-chat",
  "port": 5190
}
```

也可以不用改文件，用环境变量：

```powershell
$env:DEEPSEEK_API_KEY = "sk-..."
$env:DEEPSEEK_BASE_URL = "https://api.deepseek.com"
$env:DEEPSEEK_MODEL = "deepseek-chat"
node server\server.js
```

健康检查：

```bash
curl http://127.0.0.1:5190/api/health
# {"ok":true,"configured":true,"model":"deepseek-chat","baseUrl":"https://api.deepseek.com"}
```

`configured:false` 表示代理自己的 config.json 里没有 Key；此时如果「AI 接口」里填了 Key，代理会把它转交给上游。两者都没有时，私聊会显示：

> AI 回复失败：还没有配置 API Key。请把 key 填进 server/config.json 的 apiKey，或在「AI 接口」里填写 Key，然后重试。

群聊不受影响。

### 换服务商（Agnes 等）

代理和前端按 **OpenAI 兼容 Chat Completions** 协议工作。只要服务商提供：

- `POST {baseUrl}/chat/completions`
- `Authorization: Bearer <key>`
- OpenAI 风格的 `choices[0].message.content` 响应

就可以直接用。Altalk「我 → AI 接口」里有 **服务商** 下拉框：

| 服务商 | Base URL | 示例模型 |
| --- | --- | --- |
| DeepSeek | `https://api.deepseek.com` | `deepseek-chat` |
| Agnes · 海外源（国际站） | `https://apihub.agnes-ai.com/v1` | `agnes-2.5-flash` |
| Agnes · 国内源（国内站） | `https://api.agnes-ai.cn/v1` | `agnes-2.5-flash` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| 自定义 | 任意 OpenAI 兼容地址 | 服务商提供的模型 ID |

选服务商只会自动填 Base URL 和模型；保存时仍以输入框里的值为准。Base URL 也可以直接填到 `/chat/completions`。

**Agnes 两个来源的账号、Key 不互通**。在「AI 接口」里，每个服务商（来源）各自保存自己的 Key（保存在浏览器 `altalk.ai.v1`），切换到某个来源时自动填回该来源的 Key，不会把国际站的 Key 发给国内站或反过来。

在 `server/config.json` 里，可以用 `keys` 按 Base URL 分别配置 Key（也支持环境变量 `AGNES_INTL_API_KEY` / `AGNES_CN_API_KEY`）：

```json
"keys": {
  "https://apihub.agnes-ai.com/v1": "国际站 Key",
  "https://api.agnes-ai.cn/v1": "国内站 Key"
}
```

代理按请求里的 `baseUrl` 查找对应 Key，找不到时回退到默认 `apiKey`。

> Agnes 的接口路径和模型名以 [官方文档](https://www.agnes-ai.cn/zh-Hans/docs/overview) 为准；不同账号可能开放不同模型，模型 ID 可以在下拉框里手动改。

## 代理接口

### `GET /api/health`

```json
{
  "ok": true,
  "configured": true,
  "model": "deepseek-chat",
  "baseUrl": "https://api.deepseek.com"
}
```

### `POST /api/chat`

请求：

```json
{
  "model": "deepseek-chat",
  "baseUrl": "https://api.deepseek.com",
  "messages": [
    { "role": "system", "content": "你正在扮演……" },
    { "role": "user", "content": "今天吃什么" }
  ],
  "temperature": 0.9,
  "max_tokens": 420
}
```

- `baseUrl` 可选；不填时用代理 `config.json` 的 `baseUrl`。填了就用请求里的上游（必须是 `http://` 或 `https://`）。
- `messages` 最多 24 条、总计约 12,000 字符；超出的旧消息会被截掉。
- `temperature` 限制在 `0–1.4`，`max_tokens` 限制在 `64–1200`。
- 只允许 `system` / `user` / `assistant` 三种 role。

成功：

```json
{
  "reply": "（测试回复）今天吃什么，我在这里。",
  "model": "deepseek-chat",
  "usage": { "prompt_tokens": 120, "completion_tokens": 30, "total_tokens": 150 }
}
```

失败：

```json
{ "error": "还没有配置 API Key……", "code": "missing_api_key" }
```

状态码：`400` 参数/上游地址错误、`502` 上游返回空内容/网络失败、`503` 未配置 Key、`504` 上游超时。

## 前端行为

- `assets/js/app.js` 里 `askAiReply(session)`：
  - 只对 `session.kind === 'private'` 生效；
  - 把角色人设（游戏、名字、阵营、`tag`）写进 system prompt；
  - 把历史消息映射成 `user` / `assistant`（玩家 = user，角色 = assistant）；
  - 发送到 `state.ai.endpoint`，请求体带 `baseUrl` / `model`，可选带 `state.ai.key` 作为 `Authorization: Bearer`；
  - 成功后追加角色气泡，失败后追加系统提示；不会静默失败。
- `state.ai` 默认值：`http://127.0.0.1:5190/api/chat` / `https://api.deepseek.com` / `deepseek-chat` / 空 Key。
- 「我」页 →「AI 接口」可以修改服务商、本地代理地址、上游 Base URL、Key、模型；保存在 `localStorage` 的 `altalk.ai.v1`。
- 前端 Key 优先于代理配置；但只有请求的 `baseUrl` 与代理 `config.json` 的 `baseUrl` 相同时，代理才会在没有前端 Key 时使用自己的 Key，避免切换服务商后把原 Key 发给另一个域名。更推荐把 Key 只放在代理，避免浏览器存储。
- 私聊没有身份条，发送者固定是「我」；群聊保留身份条，且永远不会请求 AI。
- 群聊 `kind:'group'`，私聊 `kind:'private'`；旧版单聊种子在加载时自动迁移成群聊。

## 非本机 / 远程

如果 Altalk 部署在另一台机器或域名上，`127.0.0.1:5190` 不再指向本机：

1. 在能访问目标模型服务的服务器上启动同一个代理（或自己写一个等价后端）；
2. 在 Altalk 的「AI 接口」里填该代理的 `https://.../api/chat`；
3. 如果代理不打算公开，至少加一层鉴权/限流，不要直接暴露 Key。

不要用纯静态托管（GitHub Pages、Netlify 静态目录）直接调用模型 API：浏览器端必须持有 Key，等于公开。纯静态部署只能做「群聊 + 手动私聊」，AI 需要后端。

## 已验证

- 无 Key：私聊发送后出现明确错误提示，页面无 JS 异常。
- Mock 上游：typing 三点 → 角色回复气泡，头像/名字正确，消息持久化。
- 自定义上游：请求体带 `baseUrl: http://127.0.0.1:5191/v1` 时，代理转发到 Mock 并返回 200；`ftp://` 地址返回 400；Agnes 地址无 Key 返回 503。
- 前端 Key：Mock 收到 `Authorization: Bearer sk-agnes-test`，说明切换服务商后浏览器填的 Key 会正确转交。
- 服务商 UI：两个 Agnes 来源分别自动填 `https://apihub.agnes-ai.com/v1` / `https://api.agnes-ai.cn/v1` 与 `agnes-2.5-flash`，按来源分别保存 Key 到 `altalk.ai.v1`，切换来源时自动填回；无 JS 异常。
- 分来源 Key：Mock 上游分别收到给国际站/国内站配置的 Key；在 `config.json` 的 `keys` 映射与环境变量两条路径都验证通过。
- 群聊：发送消息的 network 面板没有 `/api/chat` 请求，也没有自动回复。
- 移动端 390×844：AI 空状态、输入框、接口提示均无横向溢出。
- 真实 DeepSeek / Agnes Key：**没有在本次环境中验证**（环境里没有可用 Key）。填入真实 Key 后，代理和前端无需改代码；Agnes 需要选服务商或填 Base URL。

## 限制

- 代理没有内置账号体系、限流、审计；只适合本机或受信任内网。
- 没有流式输出（一次性返回）；没有工具调用/联网。
- 没有会话级模型参数 UI（temperature/max_tokens 用前端默认值）。
- 按 OpenAI 兼容协议适配；不同服务商对参数范围、模型 ID、响应字段可能不同，需按服务商文档调整。
- 角色人设只来自本地 `data.js` 的 `name/game/tag`，没有长设定集。
- 不会做 token 级别的上下文摘要；超长对话会被代理截断旧消息。
