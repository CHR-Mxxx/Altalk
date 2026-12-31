# 角色卡与权限

Altalk 0.5 起为每位角色提供结构化**角色卡**。角色卡用于展示角色设定，也会拼进 AI 私聊的 system prompt，让模型知道角色的身份、性格与「保留语句」。

## 角色卡结构

```json
{
  "basic": {
    "aliases": ["别名"],
    "identity": "身份",
    "affiliation": "所属 / 登场作品",
    "debut": "首次登场",
    "bio": "背景简介"
  },
  "personality": "性格与说话风格",
  "lines": [
    { "topic": "话题 / 事物", "keywords": ["关键词"], "line": "第一人称的保留语句" }
  ]
}
```

- **基本信息**：别名、身份、所属、首次登场、背景简介。
- **角色性格**：性格与说话风格。
- **保留语句**：遇到某话题/事物时的代表性台词。AI 对话时按话题和关键词引用；手动群聊/私聊里也能在角色卡界面查看。
- 静态种子数据在 `assets/js/cards.js`（`window.ALTALK_CARDS`，按角色 id 索引），覆盖全部 849 位角色。静态卡只读，修改必须走审核流程，不会直接改动 `cards.js`。

## 权限

CHRS 用户在 `users.altalk_role` 上有一个 Altalk 身份：

| 身份 | 值 | 能力 |
|---|---|---|
| 普通用户 | `user`（默认） | 查看角色卡 |
| 管理员 | `admin` | 查看 + 编辑并提交角色卡修改 |
| 总管理员 | `super_admin`（全站唯一） | 查看 + 编辑 + 审核（批准 / 拒绝）所有待审核修改 |

- 升级前已经存在的 19 个 CHRS 账号：18 个 `admin`，1 个 `super_admin`（全站唯一的总管理员，原有 `site_owner` 账号）。此后新注册账号默认 `user`。
- 身份由 CHRS 后端返回，Altalk 端拿到 `role` 后决定界面可用操作；后端每个写接口也会校验身份，不信任前端。
- 权限上下文由 Altalk 的 OAuth access token 传给 CHRS 的 `/api/altalk/*` 接口，普通 CHRS 登录 token 访问这些接口会 401。

## 审核流程

1. 管理员在「我 → 角色卡库」或聊天菜单的「角色卡库」里搜索并打开角色卡。
2. 点「编辑角色卡」，修改基本信息 / 性格 / 保留语句，点「提交审核」。
   - 同一角色已有待审核修改时：同一管理员再次提交会更新那条记录；其他管理员提交会被拒绝（409），需等审核完成。不同角色可以各有待审核修改。
   - 已发布版本在批准前保持不变。
3. 总管理员在卡库顶部看到「待审核 N」页签，可查看提交人、提交内容，选择「通过并发布」或「驳回」。
   - 通过后写入 `altalk_cards`，Altalk 刷新后使用新卡；AI 对话也会用新卡。
   - 驳回可填写原因；管理员可继续修改并重新提交。
4. 界面上只有总管理员能看到「待审核」页签并执行通过/驳回；后端接口同样校验身份（非总管理员 403）。管理员可在自己提交的卡上看到「等待总管理员审核」提示。

状态存于 CHRS MySQL：

- `altalk_cards`：已发布卡（`char_id`, `data`, `revision_id`, `updated_by`）。
- `altalk_card_revisions`：提交记录（`char_id`, `data`, `status` = `pending` / `approved` / `rejected`, `submitted_by`, `reviewed_by`, `review_note`, `reviewed_at`）。

接口（均需 OAuth access token）：

- `GET /api/altalk/cards` → `{ cards, pending, pendingCount, role }`（`cards` 仅已发布修改；`pending` 仅管理员/总管理员返回）。
- `POST /api/altalk/cards/revisions` → 管理员提交/更新待审核修改。
- `POST /api/altalk/cards/revisions/{id}/approve` / `reject` → 仅总管理员。

## 聊天 UI 风格切换

Altalk 有两套聊天界面：

- **Momotalk**：与 U1805/momotalk 一致的经典排版——浅蓝底、深色学生气泡、蓝色己方气泡；系统消息为居中浅灰圆角提示（带「系统消息」标题与时间），旁白为左对齐的暖金色叙述卡（带金边、「旁白」标题与时间）。
- **Altalk**：奶油纸感底纹、白色圆角头部卡、白底阴影气泡与渐变己方气泡；系统消息为浅冷灰卡片（灰色色条、「系统消息」标题），旁白为浅暖色卡片（主题色色条、「旁白」标题、时间），旁白更显眼。

切换入口（所有入口同步、立即生效并保存在本机 `altalk.preview.v1` 的 `uiStyle`）：

- 聊天头部右上角的 UI 切换按钮（显示当前风格名，点一下切到另一套；移动端保留图标按钮）。
- 聊天右上角菜单里的 `Momotalk / Altalk` 两项。
- 「生成对话视频」窗口里的「UI 风格」选择（与聊天切换互不影响，视频按所选风格出画面）。

**Altalk** 风格现在会统一整个外壳： navbar、左侧边栏、会话列表、搜索框、筛选标签、设置页、输入区、弹窗、好友页与空间阅读页都切换为暖色纸感界面，不再只有聊天区换色。**Momotalk** 则保持经典浅蓝/白色外壳与游戏原版排版。

## 已验证

- 角色卡库覆盖全部 849 位角色；桌面与移动端可搜索、查看、编辑（管理员）与审核（总管理员），见 `docs/screenshots/cards-*.png`。
- 真实 CHRS OAuth 登录（`oauth-test@altalk.local`，角色 `admin`）后可调用 `GET /api/altalk/cards`，返回 `role: admin`。
- 接口流程：管理员提交修改 `201`；同一管理员再次提交更新原待审核记录；管理员调用批准返回 `403`；总管理员能看到待审核并批准 `200`，批准后 `GET /api/altalk/cards` 出现已发布卡；重复批准返回 `409`。
- 验证用的临时角色卡（`test:verify-001`）与待审核记录已删除，测试账号角色已还原为 `admin`；没有改动任何真实角色卡或总管理员账号。
