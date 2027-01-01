# 好友与空间（Altalk 0.9.6）

Altalk 的跨账户社交数据全部保存在 CHRS 后端 MySQL；请求使用 Altalk 的 CHRS OAuth access token（`Authorization: Bearer <token>`），经过 `EnsureAltalkOAuth` 中间件解析出当前用户。

## 数据表

迁移：`database/migrations/2026_12_27_000002_create_altalk_social_tables.php`（好友 / 空间基础表）与 `database/migrations/2026_12_31_000001_add_attachment_to_altalk_posts.php`（空间二创附件列）。

| 表 | 主要字段 | 说明 |
| --- | --- | --- |
| `altalk_follows` | `follower_id`, `following_id` | 关注 / 粉丝，唯一约束 |
| `altalk_friendships` | `user_id`, `friend_id` | 好友关系，双向各存一行 |
| `altalk_friend_requests` | `from_user_id`, `to_user_id`, `status` | 好友申请（pending / accepted / declined） |
| `altalk_messages` | `sender_id`, `receiver_id`, `body`, `read_at` | 好友私信，正文字数上限 2000 |
| `altalk_posts` | `user_id`, `title`, `body`, `cover`, `source_note`, `attachment` | 空间内容；`cover` 存压缩后的图片 dataURL；`attachment` 存二创附件 JSON（nullable） |

## 接口（前缀 `/api/altalk/social`，均需 Altalk OAuth token）

| 方法 | 路径 | 作用 | 请求 / 返回要点 |
| --- | --- | --- | --- |
| GET | `/overview` | 好友页总览 | `counts`、`friends`（含 `last_message` 与未读数）、`followers`、`following`、`incoming_requests`、`outgoing_requests` |
| GET | `/users?q=` | 搜索用户 | 按昵称 / UUID / 邮箱模糊匹配（最多 30 个），附带与我的关系状态 |
| POST | `/follow` | 关注 | `{ user_id }` |
| POST | `/unfollow` | 取消关注 | `{ user_id }` |
| POST | `/friend-requests` | 发送好友申请 | `{ user_id }`；若对方已向我申请则直接成为好友 |
| POST | `/friend-requests/{id}/accept` | 同意申请 | 仅接收方能操作，建立双向好友关系 |
| POST | `/friend-requests/{id}/decline` | 拒绝申请 | 仅接收方能操作 |
| POST | `/friends/{id}/remove` | 删除好友 | 删除双向好友关系 |
| GET | `/messages/{userId}` | 获取私信 | 仅好友可读；拉取最近 300 条，并把对方发来的未读消息标为已读 |
| POST | `/messages/{userId}` | 发送私信 | `{ body }`，最大 2000 字；返回新消息 |
| GET | `/posts?mine=1&per_page=20` | 空间内容列表 | 按时间倒序；`mine=1` 仅自己；`per_page` 1–50 |
| POST | `/posts` | 发布空间内容 | `{ title?, body, cover?, source_note?, attachment? }`；`title` ≤120、`body` ≤20000、`source_note` ≤200；`cover` 为 PNG / JPEG / WebP 的 dataURL，字符串 ≤2,600,000；`attachment` 为可选二创附件（见下） |
| GET | `/posts` 返回项 | — | 每项包含 `attachment`：`null` 或 `{ type: "fanwork", title, messages[] }` |
| DELETE | `/posts/{id}` | 删除自己的内容 | 非本人返回 403 |

## Altalk 前端行为

- 左侧边栏 / 移动端底栏新增 **好友** 与 **空间** 两个入口（`assets/js/app.js`）。
- 好友页：搜索并申请好友、同意/拒绝申请、关注/取消关注、查看粉丝数、与好友私信。当前打开的私信每 **2 秒**热更新（无刷新插入新消息、保持输入焦点与滚动位置），好友列表/关注/空间内容每 **8 秒**热更新，切到好友/空间页时立即刷新。
- 空间页：所有人可发布图文内容（标题、正文、可选封面上传并压缩为 dataURL），卡片列表显示封面与摘要，点开阅读全文；作者可删除自己的内容。
- **二创附件与 canvas 预览**：发布窗口底部只有一个「二创附件」入口，点「选择对话」打开统一选择面板：选择本地对话（AI 私聊 / 群聊）后默认勾选全部可发布消息，可以取消勾选只保留部分片段，点「使用所选」后立即用 `<canvas>` 画出预览，不会写入正文。旁白归为「旁白」、自己消息归为当前昵称，群事件等系统提示不进入附件。预览会完整显示附件里的全部消息与每条消息的完整文字（附件上限仍为 80 条、每条 2000 字），高度过高时自动缩放以避免超过浏览器 canvas 高度上限。发布后内容卡片带「含二创附件」标签；阅读页中二创附件以独立卡片显示在正文卡片下方（不在正文里），可上下滚动查看 canvas 预览。任意本地消息（旁白/台词等，不含系统提示）点「发布到空间」时，会把这条消息作为二创附件带入发布窗口，正文保持空白由你填写。
- 二创附件只包含文字消息与旁白（跳过图片 / 贴纸和群事件系统提示），最多 80 条、每条最多 2000 字、整段 JSON ≤ 300,000 字符；服务器端会重新校验和清洗。
- 好友与空间里的 Contributor 徽章：紫 = 爱发电 Contributor，橙 = 站长授予的 Contributor；两种都显示 `Contributor` 文字，但颜色和悬浮提示不同。
- **Altalk** UI 风格会统一整个页面外壳（导航栏、边栏、列表、设置、好友、空间、弹窗与输入区），不再只有聊天区换色。
- 发布时可以在统一选择面板里选一段已有的本地对话（AI 私聊 / 群聊），默认全选并可**取消勾选**，只把保留的消息加入「二创附件」canvas 预览，而不是写入正文。
- 任意可分享的本地消息右上角有「发布到空间」按钮，打开发布窗口并把该消息作为二创附件，正文保持空白。
- 「我」页面显示好友 / 粉丝 / 空间内容数量统计。
- 所有数据需要 CHRS 后端运行；未登录 CHRS 时不发起社交请求。

### 二创附件结构

```json
{
  "type": "fanwork",
  "title": "红魔馆停电应急群",
  "messages": [
    { "from": "them", "name": "蕾米莉亚", "kind": "text", "text": "停电了？", "char": "th:remilia" },
    { "from": "me", "name": "我", "kind": "text", "text": "我去看看。" },
    { "from": "them", "name": "", "kind": "narration", "text": "走廊的灯闪了两下。" }
  ]
}
```

- `from` 仅 `me` / `them`；`kind` 支持 `text` / `narration` / `notice` / `story` / `choice`；`char` 可选，用于 canvas 里绘制角色头像。
- 服务端 `storePost` 会用 `sanitizeAttachment()` 清洗并限制大小，格式不对或为空返回 422「二创附件格式不正确，或内容过长。」。
- canvas 绘制在前端完成（暖色 Altalk 风格，与页面 UI 主题保持一致），不依赖任何第三方库。

## 限制与说明

- 私信只允许好友互相发送；删除好友后历史消息仍保留在表中，但不再是好友后无法继续聊天。
- 封面随请求以 base64 上传，保存在 `longText` 列，适合小尺寸封面（前端会压缩）；生产环境如需大量图片建议换对象存储。
- 当前没有分页加载（`posts` 只取一页），内容量大后可再加 `page` 参数。
