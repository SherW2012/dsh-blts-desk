# BLTS · DeepSeek Harness 编辑部插件

一个嵌入 DeepSeek Harness 侧栏的本地素材与写稿工作台。插件包位于 `harness/`，根目录提供它依赖的 Node.js 服务。无需安装第三方 Node.js 依赖。

## 当前功能

- 八个素材来源，桌面布局为两行四列；支持完整条目阅读和刷新。
- 跟随 DSH 的深浅主题，采用暖灰、米白与陶土色。
- 一次选择一个主题和一个平台，将 Obsidian 规范与素材交给固定 Antigravity / Gemini 会话。
- 根据任务号取回 X 或小红书稿件；发送结果不明时可只取回、不重发。
- 小红书稿件的本地文本查词、结构和重复片段检查。
- X 和小红书、公众号的发布标签目前为预留位置。

## 运行环境

- Node.js 24 或更高版本。
- 看板可独立运行。DSH 桌面集成和 Antigravity 派稿目前面向 Windows。
- 本机集成适配 DeepSeek Harness `44.7.0` 的插件接口。
- 派稿使用 Windows PowerShell、UI Automation 与 Antigravity 桌面端，需要已登录的桌面会话。

## 独立启动

在仓库根目录执行

```powershell
node start.mjs
```

也可以双击 `启动 BLTS.cmd`。默认地址为 `http://127.0.0.1:18462/`。仅启动后台服务使用 `node start.mjs --service-only`；需要查看服务日志时直接运行 `node server.mjs`。

首次启动没有新闻数据，八个来源显示待交付。JSON 文件由负责调研的 Agent 写入 `data/grokbot/`，格式见 `examples/aihot.json`。

## 安装到 DeepSeek Harness

保留整个仓库目录，再把其中的 `harness` 包链接到 DSH 桌面配置。下面以 `D:\sherwood\project\dsh-blts-desk` 为例，按实际安装位置调整。

```powershell
dsh plugin --profile desktop add "link:D:/sherwood/project/dsh-blts-desk/harness"
```

如果 `dsh` 不在 PATH，本机安装的 CLI 可通过完整路径调用，例如

```powershell
& 'D:\wsr\dsh\resources\runtime\cli\bin\dsh.cmd' plugin --profile desktop add 'link:D:/sherwood/project/dsh-blts-desk/harness'
```

确认 `~/.dsh/profiles/desktop/package.json` 的 `dsh.profile.bundles` 数组包含 `dsh-blts-desk`，保留已有条目。重启 DSH 后，侧栏出现「BLTS 编辑部」。插件加载时自动启动本地服务。

DSH 内嵌地址固定使用 `18462` 端口。`BLTS_PORT` 可用于独立运行或测试；改变嵌入端口还需同步修改 `harness/client.js` 的地址。

## 绑定 Obsidian 与固定写作会话

1. 将 `writing-routes.example.json` 复制为根目录的 `writing-routes.json`。
2. 在 Antigravity 的「BLTS 写稿」项目中保留两个独立会话，分别命名为「BLTS · X 写作」与「BLTS · 小红书写作」。把两个会话 URL 中 `/c/` 后的 UUID 填入对应 `id`，项目 UUID 填入 `project`。
3. 把 `BLTS_VAULT` 设置为自己的 Obsidian BLTS 目录，或将规范放在仓库下 `vault/写作标准/`。三个必要文件为 `X 撰写标准.md`、`泊舟风格改写Prompt.md`、`小红书撰写与生成工作流.md`，空白起步模板见 `examples/vault/写作标准/`。
4. 在两个固定会话中选定 Gemini，并按自己的远程使用需求配置权限。派稿不会新建会话，也不会代替用户更改权限。

| 环境变量 | 默认值与用途 |
| --- | --- |
| `BLTS_DATA` | 仓库下 `data/`，保存素材、任务及回执 |
| `BLTS_GROK_INBOX` | `BLTS_DATA/grokbot/`，素材 JSON 目录；名称兼容最初的 GrokBot 交付 |
| `BLTS_VAULT` | 仓库下 `vault/`，读取 `写作标准/` 中的 Markdown |
| `BLTS_XHS_ARCHIVE` | 仓库下 `data/history/`，用于本地小红书历史文本查重 |
| `BLTS_NODE_PATH` | `node`，DSH 插件启动服务时使用的 Node.js 可执行文件 |
| `BLTS_PORT` | `18462`，独立服务端口 |

环境变量需要在启动服务或 DSH 前设置。已有服务在运行时，修改配置后需要重启服务才能生效。

## 素材交付

每个来源对应一个完整 JSON 快照，建议先写临时文件再原子替换。

| 文件名 | 来源 |
| --- | --- |
| `aihot.json` | AIHOT 热点整理 |
| `low-follower.json` | 低粉爆款集合 |
| `us-ai.json` | AI 新闻美区热点 |
| `github-trending.json` | GitHub Trending |
| `xhs-qbitai.json` | 量子位近期帖子 |
| `weibo-xinzhiyuan.json` | 新智元近期帖子 |
| `x-creators.json` | 宝玉、归藏、乔木、卡兹克近期帖子 |
| `x-bozhou.json` | 泊舟近期帖子 |

`producer` 接受 `Antigravity`、`Gemini` 和历史 `GrokBot`；`updatedAt` 必须带时区；`items` 为数组，每条必须包含 `title` 和普通 HTTP(S) `url`，可带 `author`、`summary`、带时区的 `publishedAt`。空数组表示已交付零条，缺少文件表示待交付。

## 派稿命令

```powershell
node write-task.mjs list
node write-task.mjs new x aihot 'https://example.com/story' '本次补充要求'
node write-task.mjs send <任务ID>
node write-task.mjs read <任务ID>
node write-task.mjs collect <任务ID>
node write-task.mjs check <小红书任务ID>
```

`new` 的原文 URL 必须存在于对应来源的本地交付中。`send` 首次派发；发送结果不明确时使用 `collect` 从同一会话取回，避免重复请求。稿件保存在 `data/writing/<任务ID>/X.md` 或 `drift.md`。

本地小红书检查针对 Markdown 文本，提示需要由写作负责人判断；它不检测图片像素，也不调用零克等在线审核接口。

## 开发验证

```powershell
npm run check
npm test
```

测试使用独立端口、临时数据及示例规范，检查静态资源、八路素材读取、异常 JSON、写稿任务保存和来源限制，不发送真实 Agent 消息。真实桌面派稿还取决于 Antigravity 的版本、会话状态和桌面是否可交互。

## 仓库内容

这是当前插件的源码导出，使用配置模板替代本机私人会话绑定。个人记忆、Obsidian 正文、新闻交付、草稿、图片及数据库由使用者保存在本机，并已加入 `.gitignore`。早期演示的历史简报和旧编辑接口不在本次插件包中。

`grokbot.png` 沿用已安装插件的来源标签图标，相关标识归其各自权利人所有。本仓库暂未指定开源许可证。
