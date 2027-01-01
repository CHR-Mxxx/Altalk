# Altalk · 多游戏角色聊天与剧情创作工具

> 把不同作品里的角色放进同一个聊天壳里。群聊手动写台词，私聊让 DeepSeek / Agnes 等模型用角色口吻回复。   
> 当前是 **0.9.6 预览版**：CHRS OAuth 登录 + 11 个圈子 / 849 位角色（全部带角色卡，且全部接入 AI 私聊）+ 角色卡库（含人物关系与角色守则）与总管理员审核 + 两套聊天 UI 风格（Momotalk / Altalk）即时切换 + 群聊（可增删成员）+ AI 私聊（支持 Agnes 海外源 / 国内源分别配置）+ 对话视频生成（可选头尾与 UI 风格）+ **好友（跨账户私信 + 关注 / 粉丝，2 秒热更新）** + **空间（发布图文内容、从对话选段作为 canvas 二创附件，8 秒热更新）** + **Altalk 暖色外壳统一** + **紫色 / 橙色 Contributor 徽章与站长授予 Altalk 管理员** + 本地 Go 编写的 OpenAI 兼容代理，桌面端使用 **MyGo** 框架，并提供 Windows 安装包。

![群聊与左上角导航](docs/screenshots/nav-groups.png)

![新建群聊](docs/screenshots/group-create.png)

![角色卡库：849 位角色与 11 个圈子](docs/screenshots/cards-library.png)

![MCYT 与模组生物/人](docs/screenshots/roster-mc.png)

![Verity 私聊](docs/screenshots/mcyt-modded.png)

![移动端联系人](docs/screenshots/mobile-roster.png)

![CHRS 登录](docs/screenshots/auth-chrs.png)

## 下载桌面版（Windows）

从 [GitHub Releases](https://github.com/CHR-Mxxx/Altalk/releases) 下载：

- `altalk-setup-0.9.6-amd64.exe`：Windows x64 安装版。

桌面版已从 Electron 改为 **MyGo**（Go + 系统 WebView2）框架，并内置 Altalk 静态服务（`127.0.0.1:5180`，前端资源嵌入可执行文件）和用 Go 重写的 AI 代理 / 录像保存服务（`127.0.0.1:5190`），不需要再手动执行 `python -m http.server` 或 `go run ./cmd/altalk-server`。**CHRS 登录仍然需要本机可访问 CHRS 服务**（默认 `http://127.0.0.1:5173` 前端、`http://127.0.0.1:5050/api` 后端）；如果 CHRS 部署在别处，可以手动创建 `%APPDATA%\Altalk\altalk.config.json` 配置：

```json
{
  "chrsFront": "https://你的-chrs-前端地址",
  "chrsApi": "https://你的-chrs-后端地址/api"
}
```

CHRS 后端 OAuth 的允许回调地址需要包含 `http://127.0.0.1:5180/`。桌面版的 AI Key 配置位于 `%APPDATA%\Altalk\config.json`（首次启动会自动创建），也可以在「我 → AI 接口」里填写。

从源码运行 / 打包桌面版（需要 Go 1.27.3+ 与 Windows WebView2 Runtime）：

```powershell
go test ./...                 # 后端与静态服务单测
go run .                      # 直接以桌面窗口运行（开发）
go tool mygo build            # 生成 Windows 可执行文件与安装包到 dist/windows-amd64/
```

`go tool mygo` 已在 `go.mod` 的 tool 依赖中声明，首次运行会自动下载。产物为 `dist/windows-amd64/Altalk.exe` 与 `dist/windows-amd64/altalk-setup-0.9.6-amd64.exe`。

![MyGo 桌面版](docs/screenshots/desktop-mygo.png)

## 本地启动（浏览器预览）

Altalk 本身是静态页面，但完整体验需要 **MySQL + CHRS 后端 + CHRS 前端 + AI 代理 + Altalk 静态服务**。AI 代理只影响私聊；不开它，群聊和手动聊天仍然可用。

### 0. MySQL

使用本机 MySQL 80，端口 `3306`，数据库 `chrswebsite`。CHRS 后端需要它。

### 1. CHRS 后端（Laravel）

```powershell
cd <你的 CHRS 后端目录>
php artisan serve --host=127.0.0.1 --port=5050
```

### 2. CHRS 前端（Vue）

```powershell
cd <你的 CHRS 前端目录>
npm run dev
```

Vite 配置固定为 `http://127.0.0.1:5173`。

### 3. AI 代理（可选，但私聊需要）

```powershell
# 在 Altalk 仓库根目录执行
go run ./cmd/altalk-server
```

默认监听 `http://127.0.0.1:5190`。把 DeepSeek / Agnes / OpenAI 兼容接口的 Key 填进 `server/config.json`（从 `server/config.example.json` 复制一份）：默认上游用 `apiKey`，或设置 `DEEPSEEK_API_KEY` 环境变量；**Agnes 海外源（国际站）与国内源（国内站）的账号和 Key 不互通**，在 `config.json` 的 `keys` 里按 Base URL 分别填写：

```json
"keys": {
  "https://apihub.agnes-ai.com/v1": "国际站 Key",
  "https://api.agnes-ai.cn/v1": "国内站 Key"
}
```

也可以使用 `AGNES_INTL_API_KEY` / `AGNES_CN_API_KEY` 环境变量。前端「我 → AI 接口」的「服务商」下拉框已区分 `Agnes · 海外源（国际站）` 与 `Agnes · 国内源（国内站）`，两处填写的 Key 会按来源分别保存在浏览器里，切换来源时自动填回。

同一个代理也负责保存视频：`POST /api/record` 会把前端生成的 `.webm` 写到桌面 `Altalk 录制` 文件夹；`GET /api/health` 会返回 `recordDir`。因此**生成视频时 5190 必须启动**。

### 4. Altalk 静态页面

```powershell
# 在 Altalk 仓库根目录执行
python -m http.server 5180 --bind 127.0.0.1
```

打开 **http://127.0.0.1:5180/**。

## 登录方式

- 只保留 **CHRS 账号登录**，通过本地 CHRS 实现 OAuth 2.0 Authorization Code + PKCE。
- 账号由你自己的 CHRS 实例提供（在其注册页注册）；README 不包含任何测试账号或密码。
- 首次授权后 Altalk 只读取昵称、头像和邮箱，不接触密码。
- access token 1 小时；refresh token 30 天，刷新时轮换；退出登录会调用 revoke。
- OAuth 细节见 [docs/chrs-oauth.md](docs/chrs-oauth.md)。

## 功能

### 角色卡库（管理员编辑 / 总管理员审核）

- 每位角色都有一张**角色卡**：基本信息（别名、身份、所属、首次登场、背景简介）、**人物关系**、**角色性格**与多条**保留语句**（话题 / 关键词 / 遇到该话题时的代表台词）。849 位角色全部带卡。
- **人物关系**把角色与其他角色连接起来：每条关系包含关联角色、关系名称和说明，在角色卡里可以直接点进对方的角色卡；AI 对话时只在低概率、与关系相关的话题或举例时自然带入，不会每句话都提。
- 角色卡会进入 AI 私聊的 system prompt，并附带 5 条**角色卡守则**：不更改角色信息、不篡改性格、特定话题保留语句优先且不自主发挥、人物关系只在极少情况下穿插、可调整表达和同义词但不改变原意。
- 入口：左侧「我 → 角色卡库」、聊天右上角菜单「角色卡库」。
- 身份与权限（存在 CHRS `users.altalk_role`，由后端校验）：
  - **普通用户**：查看角色卡。
  - **管理员**：可以编辑角色卡（基本信息、人物关系、性格、增删/修改保留语句）并「提交审核」。提交后等待总管理员批准；同一角色由同一管理员可继续编辑待审核内容；其他管理员不能同时提交该角色。
  - **总管理员**（全站唯一）：拥有管理员能力，并在卡库顶部看到「待审核 N」页签，可查看提交人、提交内容，选择「通过并发布」或「驳回」。通过后线上生效，AI 私聊立即使用新卡。
- 站长（`CHR_Mxxx-`）固定为 Altalk 总管理员；其他 CHRS 账号默认为普通用户，站长可在 CHRS 站长页授予或撤销某人的 Altalk 管理员身份。
- 已发布卡与待审核修改保存在 CHRS 后端 MySQL；静态种子卡在 `assets/js/cards.js`，修改必须通过审核，不会直接改静态文件。
- 详细结构与接口见 [docs/cards.md](docs/cards.md)。

![角色卡库](docs/screenshots/cards-library.png)

![查看角色卡](docs/screenshots/card-view.png)

![编辑角色卡](docs/screenshots/card-edit.png)

![总管理员审核待审核修改](docs/screenshots/cards-review.png)

### 聊天 UI 风格切换

- 两套界面随选随切：**Momotalk**（与 U1805/momotalk 一致的经典排版：浅蓝底、深色学生气泡、蓝色己方气泡；系统消息为居中浅灰圆角提示，旁白为暖金色叙述卡）与 **Altalk**（奶油纸感、白色圆角头部卡、白底气泡、渐变己方气泡、浅色旁白卡），切换立即生效并记住。
- 消息分为两类并明确命名：**系统消息**（创建群、拉人、踢人、改名、设管理员等群事件，以及 AI 调用失败）使用中性灰提示并标注「系统消息」；**旁白**（手动发送的叙述，身份条上的「旁白」按钮）使用暖金色卡片并标注「旁白」。两套 UI 中系统消息与旁白都有明显颜色区分，身份条、输入框提示、删除确认与生成视频画面也沿用同一区分。
- 入口：聊天头部右上角的切换按钮（显示当前风格名，点一下切到另一套）；聊天右上角菜单的 `Momotalk / Altalk` 两项；生成视频窗口也有独立的两套画面风格可选。
- 移动端同样可用（头部保留图标按钮，菜单里也可切）。

![Momotalk 风格聊天界面](docs/screenshots/ui-momotalk.png)

![Altalk 风格聊天界面](docs/screenshots/ui-altalk.png)

### 身份与徽章

- **紫色 Contributor**：爱发电绑定 / 订单核实成功后由 CHRS 自动发放（`users.badge = contributor`），后台和站长都不能手动设置或改写颜色。
- **橙色 Contributor**：只有站长可以在 CHRS「Owner Panel → All Users」手动授予或清除（`users.badge = supporter`）。
- 两种徽章在 Altalk 的好友、空间、私信和「我」页面里都显示 `Contributor` 文字，紫色代表爱发电，橙色代表站长授予；悬浮提示会写明来源。
- CHRS 的战队队长 / 战队管理员 / 站管在 Altalk 里都只是**普通成员**，不代表 Altalk 管理权限；Altalk 管理员由站长在 Owner Panel 授予（`users.altalk_role = admin`），站长（`CHR_Mxxx-`）固定是 Altalk 总管理员，不能被降级。旧数据通过 `2026_12_30_000001_reset_altalk_roles_to_member.php` 重置后需要站长重新授予。

### 群聊（无 AI）

- 左侧「群聊」Tab：群列表 + 右侧群对话。
- 群主默认就是**「我」**（当前登录用户），踢人、改名、设置管理员 / 名义群主的权限都在你这里；在「踢人」窗口里可以把管理员或名义群主选为执行人（操作记录会生成系统消息）。
- 「群成员与身份」里可以把某位角色设为名义群主 / 收回群主，也可以设置管理员；设过管理员的角色再设为名义群主时，会先提示你取消管理员。
- **添加成员**：聊天底部身份条「旁白」旁边新增了绿色的「加人」按钮，弹出的「成员加入」窗口里先选“谁来拉人”（我或群里的任意成员），再勾选角色确认；也会真正把成员加入群并生成系统消息。聊天头部 `＋`、右上角菜单或「群成员与身份」底部的「＋ 添加成员」仍然可用。
- **踢出成员**：身份条上「旁白」旁边红色的「踢人」按钮可打开「成员删除」窗口，只有「我」、名义群主或管理员能作为踢人的人，选中的成员会被移除并生成系统消息；名义群主被踢后群主自动回到「我」，「我」不能被踢出，至少保留一位成员。
- 添加/踢出/改名/设管理员都会按当前时间生成一条**系统消息**（例如 `20:21 胡桃 将 神里绫华 拉进了群`），立即出现在参与的两个对话里；以某个角色身份发言时，操作记录会记在该角色名下。系统消息在中性灰提示中标注「系统消息」，与手动填写的暖金色旁白一眼可分。
- **所有显示出来的消息都可以删除**：每条消息（包括系统消息与旁白）右上角都有垃圾桶按钮，移动端直接显示；删除前有红色二次确认，并分别提示“删除系统消息”/“删除旁白”。
- **隐藏 / 显示群主、管理员变更提示**：「群成员与身份」里有一个开关「在群里隐藏群主 / 管理员变更提示」。打开后聊天里不再显示“设为管理员 / 设为名义群主 / 收回群主”这类系统提示，只在聊天底部留一条「已隐藏 N 条群主 / 管理员变更提示 · 显示」的小胶囊；点它即可恢复显示。消息本身没有删除，群列表预览也不会露出被隐藏的提示。开关状态按群保存，刷新后仍然有效。
- 聊天头部「视频」会打开「生成对话视频」窗口：选择要加入的**开头与结尾**消息、选择 **UI 风格**（`Momotalk` / `Altalk`），再按每条消息的毫秒数（默认 `3000ms`，范围 `300–10000`）从上到下逐条**淡入**播放并合成 **WebM 视频**。
- 优先使用 **WebCodecs 离线逐帧编码**（`VideoEncoder` VP9/VP8 + 本地 `webm-muxer`）：按虚拟时间直接渲染每一帧并编码，不再等待视频真实时长。实测 47 条 / 约 142 秒视频约 37 秒完成（约 3.8× 提速，软件编码；视机器与编码器而定）。浏览器不支持或编码失败时会自动回退到 `MediaRecorder` 实时录制，输出仍是 1080×1350 WebM。
- 生成期间聊天里会显示进度条和百分比，按钮变为「取消」；完成后保存到桌面的 `Altalk 录制` 文件夹（文件名带 `Momotalk` / `Altalk` 风格后缀）。需要本地 AI 代理 `5190` 负责落盘，代理未启动时会退回浏览器下载。
- 视频为 1080×1350 的纯画面视频（无人声音轨）；头尾选择不会修改对话本身，也不会删除消息。
- 内置一个示例二创群「**红魔馆停电应急群**」（东方Project：蕾米莉亚、十六夜咲夜、帕秋莉、芙兰朵露、雾雨魔理沙，47 条消息含 1 条系统消息与 4 条旁白），在老版本本地存档上升级时只追加这个群，已有会话与修改会保留。

![示例二创群：红魔馆停电应急群](docs/screenshots/fanfic-redmansion.png)

![添加群成员](docs/screenshots/group-add-members.png)

![群成员与身份：群主是「我」，角色只能做名义群主](docs/screenshots/group-roles.png)

![隐藏群主 / 管理员变更提示的开关](docs/screenshots/notice-toggle.png)

![隐藏后只在聊天底部留一条“显示”入口](docs/screenshots/notice-hidden.png)

![拉进群后的系统消息](docs/screenshots/group-members-added.png)

![Momotalk 风格下的系统消息与旁白](docs/screenshots/narration-momotalk.png)

![Altalk 风格下的系统消息与旁白（暖色旁白更显眼）](docs/screenshots/narration.png)

![成员加入：先选谁来拉人，再勾选角色](docs/screenshots/member-add.png)

![成员删除：只有我、名义群主或管理员可以踢人](docs/screenshots/member-kick.png)

![生成对话视频：选择头尾与 UI 风格](docs/screenshots/video-dialog.png)

![Altalk 风格渲染画面](docs/screenshots/video-frame-altalk.png)

![Momotalk 风格渲染画面](docs/screenshots/video-frame-momotalk.png)

![移动端的生成对话视频窗口](docs/screenshots/video-dialog-mobile.png)

### 联系人 / AI 私聊

- 左侧「联系人」Tab：作品分组 → 角色列表，点角色进入右侧 AI 私聊。
- 角色第一次点开时才创建会话，不会预生成 849 个空对话。
- **全部 849 位**角色都已有足够的角色卡数据并接入 AI 私聊，不再有「敬请期待」拦截；群聊仍可手动选择角色发言。
- AI 回复保存在本机，群聊永远不会调用 AI。
- **24 位 Minecraft YouTuber 角色始终用英文（English）回答**，无论用户用中文还是英文提问、也无论角色卡本身是中文；12 位模组生物/人角色不受此限制。
- 支持角色口吻 system prompt、流式前的 typing 状态、失败提示和接口配置。

### 好友（跨账户私信 + 关注 / 粉丝）

- 左侧边栏 / 移动端底栏新增「好友」入口。好友、关注、私信都保存在 CHRS 后端 MySQL，需要 CHRS 后端运行并已用 CHRS 账号登录。
- **搜索用户**：按昵称 / UUID / 邮箱搜索 CHRS 用户（最多 30 个），发送好友申请；对方在好友页同意或拒绝，也可以删除好友。若双方互相申请，会自动成为好友。
- **关注 / 粉丝**：可以关注 / 取消关注其他用户，好友页顶部和「我」页面会显示好友数、粉丝数和空间内容数。
- **好友私信**：和好友一对一聊天（文字消息，Enter 发送，Shift+Enter 换行），显示未读数和最后一条消息；当前打开的私信每 **2 秒热更新**（不用刷新页面，新消息直接出现在聊天区，输入框保持焦点），好友列表 / 关注 / 空间内容每 **8 秒**热更新，进入好友 / 空间页时会立即刷新。
- 接口与数据表见 [docs/social.md](docs/social.md)。

![好友页](docs/screenshots/friends.png)

![好友私信](docs/screenshots/friends-chat.png)

![移动端好友页](docs/screenshots/mobile-friends.png)

### 空间（图文内容社区）

- 左侧边栏 / 移动端底栏新增「空间」入口：展示所有用户发布的图文内容（封面、标题、摘要、作者），支持按内容或作者搜索、刷新，每 **8 秒**热更新；阅读页和列表都会跟随当前 UI 风格统一换肤。
- **发布内容**：点击「发布」可填写标题、正文、来源备注，并上传封面（PNG / JPEG / WebP，前端会压缩后以 dataURL 存储）；卡片列表直接显示封面和摘要，点击打开阅读全文。
- **二创附件**：发布窗口底部只有一个「二创附件」入口，点「选择对话」即可挑选本地对话并默认勾选全部可发布消息（可取消勾选只保留部分片段，旁白会标为「旁白」、不会归到角色名下，系统事件提示不进入附件），点「使用所选」后立即用 canvas 预览（文字气泡 + 旁白 + 角色头像），不会写入正文；也可以点任意本地消息右上角的「发布到空间」，直接打开窗口并把该消息作为二创附件。发布后阅读页的附件以独立卡片显示在正文卡片下方（不在正文里），卡片会显示「含二创附件」标签，附件可上下滚动预览，也可以移除或更换。
- 作者可以删除自己发布的内容；别人发布的文章只能阅读。
- 接口与数据表见 [docs/social.md](docs/social.md)，部署配置见 [docs/deploy.md](docs/deploy.md)。

![空间](docs/screenshots/space.png)

![空间阅读页](docs/screenshots/space-reader.png)

![发布空间内容](docs/screenshots/publish-modal.png)

![选择二创附件（统一的对话与选段面板）](docs/screenshots/publish-picker.png)

![移动端空间](docs/screenshots/mobile-space.png)

### 数据

11 个圈子 / 849 位角色（全部可 AI）：

| 分区 | 可 AI / 总数 | 来源 |
|---|---:|---|
| 蔚蓝档案 | 152 / 152 | SchaleDB |
| 原神 | 104 / 104 | Enka Network |
| 崩坏：星穹铁道 | 68 / 68 | StarRailRes |
| Fate/Grand Order | 79 / 79 | Atlas Academy |
| 明日方舟 | 79 / 79 | Aceship |
| Vocaloid | 26 / 26 | AniList / Kitsu / MinecraftSkins |
| Minecraft YouTuber | 24 / 24 | mc-heads / Verity 皮肤 |
| 模组生物/人 | 12 / 12 | 都市传说、突变生物、Verity 变体 |
| Project SEKAI | 20 / 20 | 官方立绘 |
| 热门番剧 | 105 / 105 | AniList / Kitsu |
| 东方Project | 179 / 179 | THBWiki 官方角色列表 |
| 酒鬼女神的酒诡 | 1 / 1 | Steam 商店页 / 官方设定 |

Minecraft 分类共 36 位：24 位 YouTuber + 12 位模组生物/人。Verity 变体包括 **Verity、Falsity、Lovity、Zoria**。
部分冷门非 BA 角色仍使用首字 + 游戏色占位头像；BA 已换成 SchaleDB 的真实立绘。

### 东方Project

- 角色名单取自 **THBWiki《官方角色列表》**（`https://thwiki.cc/官方角色列表`），覆盖正作、旧作、出版物、音乐 CD 等登场角色，共 **179** 位（含博丽灵梦（旧作角色）等独立条目）。
- 数据在 `assets/js/touhou.js`（新圈子 `th:东方Project`，角色 id `th:001`–`th:179`，标签标明正作 / 旧作游戏 / 刊物 / 音乐 CD 等出处）；头像为对应的本地文件 `assets/img/avatars/th_*.png`。
- 179 位全部可 AI，且全部有角色卡。

### 酒鬼女神的酒诡

- 新增圈子「酒鬼女神的酒诡」，角色 **梵·醺儿**（`wine:fanxuner`），数据在 `assets/js/wine.js`。
- 角色卡已写入 `assets/js/cards.js`：身份为地狱酒吧“万魔殿”的酒之恶魔，保留语句覆盖「亲爱的 / 称呼」「拼酒与轮盘」「灵魂与永远」「醉酒与万魔殿」等话题；已接入 AI。
- 头像为官方角色立绘裁切的本地文件 `assets/img/avatars/wine_fanxuner.png`。

### 蔚蓝档案 · SchaleDB

- 数据源为 **SchaleDB**（`lonqie/SchaleDB` 的 `data/cn/students.json`），立绘取 `schaledb.com/images/student/collection/{Id}.webp`。
- 284 个学生条目按 `PathName` 基础名合并成 **152 位基础角色 / 105 组换皮**；同一角色的不同换皮只占一个联系人。
- 群聊里把鼠标停在一个有换皮的角色头像上 **650ms**，会弹出「默认 / 泳装 / 临战」等换皮选项；选择后会记住，并在头像角上标出当前换皮。
- 换皮表在 `assets/js/ba-schale.js`（由 `scripts/build-ba-schale.js` 生成）；152 位 BA 角色全部接入 AI。
- 重新生成：`node scripts/build-ba-schale.js`（会下载缺失立绘并重建 JS）。

![群聊头像换皮](docs/screenshots/ba-skins.png)

### 素材来源

不是单一数据库，按作品分别取公开资源：

- 蔚蓝档案：SchaleDB（学生数据 + collection 立绘）。
- 原神：Enka Network 的角色图标。
- 崩坏：星穹铁道：`Mar-7th/StarRailRes`。
- Fate/Grand Order：Atlas Academy API。
- 明日方舟：Aceship / Arknight-Images。
- Vocaloid：AniList / Kitsu / MinecraftSkins。
- Minecraft：mc-heads、原始皮肤站；Verity 变体为本地 SVG/皮肤。
- Project SEKAI：官方角色立绘。
- 热门番剧：AniList / Kitsu。
- 东方Project：THBWiki《官方角色列表》（角色名、出处标签与本地头像）。
- 酒鬼女神的酒诡：Steam 商店页与官方设定；梵·醺儿头像取自官方角色立绘（百度百科词条图册裁切）。

非 BA 角色仍有部分按名字匹配，头像可能不准；BA 已统一使用 SchaleDB 的 Id，不再依赖名字匹配。其他作品想换库时，给出来源和角色 ID 规则即可逐批重建。

## 目录

```text
index.html
assets/
  css/app.css
  js/data.js        # 圈子（游戏）定义 + 群聊预设
  js/ba-schale.js   # SchaleDB 蔚蓝档案角色 / 换皮表
  js/roster.js      # Vocaloid / MCYT / PJSK / 番剧扩展
  js/mcyt.js        # MCYT 与模组角色补充
  js/roster-more.js # 补全角色（全部已接入 AI）
  js/touhou.js      # 东方Project 179 位角色（THBWiki 官方角色列表）
  js/wine.js        # 酒鬼女神的酒诡：梵·醺儿
  js/cards.js       # 849 位角色的静态种子角色卡
  js/vendor/webm-muxer.js # WebCodecs WebM 封装（MIT，仅视频离线编码使用）
  js/app.js         # 渲染、会话、AI 私聊、角色卡库、视频生成、登录
  fonts/Blueaka.woff2
  img/avatars/      # SchaleDB 立绘 + 各圈子头像；缺失时用首字占位
scripts/
  build-ba-schale.js  # SchaleDB 导入 / 换皮合并 / 立绘下载
  expand-roster.js    # 批量补角色
  add-mcyt.js         # MCYT / 模组角色补充
  render-mc-heads.js  # 生成 MC 头像
  render_mc_heads.py  # 同上，Python 版
  students.cn.json    # SchaleDB 数据缓存
server/
  server.go           # 本地 OpenAI 兼容代理 + 录像落盘（Go）
  config.example.json # 配置模板（复制为 config.json 再填 key）
docs/
  deploy.md          # 部署、端口、环境变量与接口配置清单
  social.md          # 好友 / 关注 / 私信 / 空间接口与数据表
  chrs-oauth.md
  cards.md           # 角色卡结构、权限与审核流程
  ai-chat.md
  screenshots/
```

## 加角色

在 `assets/js/roster.js`、`roster-more.js` 或 `mcyt.js` 里追加：

```js
{ id: 'xx:character', game: 'xx', name: '角色名', tag: '作品 · 阵营', img: 'assets/img/avatars/xx_character.png' }
{ id: 'xx:coming', game: 'xx', name: '角色名', tag: '作品 · 阵营', img: '', ai: false }
```

`ai: false` 目前不再用于任何现有角色（849 位全部可 AI）；如果以后某个角色确实数据不足，仍可设为 `false` 显示「敬请期待」并阻止创建 AI 会话。`img: ''` 会自动用名字首字 + 游戏色占位。新圈子仍在 `data.js` 的 `GAMES` 里加 `{ id, name, short, color, soft, header, source }`。

角色卡在 `assets/js/cards.js`（`window.ALTALK_CARDS`，按角色 id 存 `{ basic, personality, relationships, lines }`）。新角色至少要补一条静态种子卡才能通过卡库查看；日常修改角色卡请走管理员编辑 → 总管理员审核，不要手改这个文件。

## 素材与声明

角色形象、名称与相关设定版权归各作品及权利方所有。Altalk 是非官方同人工具，仅供学习、交流与个人创作，禁止商业使用。

立绘/头像来自公开资料站：Kivio / BlueArcbox、Enka Network、StarRailRes、Atlas Academy、Aceship、AniList、Kitsu、MinecraftSkins、mc-heads、Minotar、ForgePixel、MSkins、Novaskin。部分冷门/无公开头像的角色使用本地像素占位图。

Blueaka 字体来自 Blue Archive 相关公开资源，仅用于同人界面。
