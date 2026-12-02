# Git 记事本

个人 Markdown 记事本 Chrome 浏览器插件。每个记事本对应一个 Git 仓库：笔记是仓库里的 `.md` 文件，图片放在 `assets/` 目录，可同步到 Gitee 等远端仓库。

界面仿微信「写笔记」：白底、标题 + 正文、图文混排，不用点保存，停手就自动同步。

- 没有服务器、没有中转：扩展直接调用仓库 API，数据只写进你自己的仓库
- 离线可写：断网时内容先存在浏览器本地，恢复后自动补传
- 没有会员、没有同步费，仓库有多大就能放多少
- 文件是标准 Markdown，随时可以用别的工具打开

<img src="docs/screenshot-editor.png" width="420" alt="编辑界面">

| 笔记目录 | 弹窗内阅读 |
| --- | --- |
| <img src="docs/screenshot-list.png" width="300" alt="笔记目录"> | <img src="docs/screenshot-reader.png" width="300" alt="弹窗内阅读"> |

## 特性

- **实时自动同步**：编辑停顿约 2 秒自动提交，内容没变不会重复提交
- **5 分钟合并提交**：连续写作只产生一条 commit，不刷屏
- **一条记录一个 `.md`**：`notes/2026-12-02-101200-周末待办.md`，纯文本，随时能拿走
- **图片自动入库**：粘贴/拖拽截图，自动压缩（超过 900KB 转 JPEG）并上传到 `assets/`，**不需要图床**
- **弹窗内阅读**：目录里点开即看，不跳网页；也能在 Gitee 打开原文件
- **删除**：两段式确认，避免误删
- **富文本编辑**：加粗、斜体、下划线、删除线、有序/无序列表（Tab 嵌套）、引用、分割线、插入当前网页链接
- **断网不丢**：本地草稿 0.7 秒一存，关窗重开自动补同步
- **零依赖**：原生 JS + MV3，无构建步骤，无第三方库

打开扩展图标直接进入**笔记目录**，点条目查看、点 ＋ 新建。

## 安装

1. 下载本仓库（或 Releases 里的 zip）并解压
2. 打开 `chrome://extensions/`（Edge 为 `edge://extensions/`）
3. 右上角开启「开发者模式」
4. 点「加载已解压的扩展程序」，选择**包含 `manifest.json` 的那一层目录**
5. 工具栏出现绿色「记」图标，点击即用

## 配置

1. 在 Gitee（或支持相同 API 的代码托管平台）新建一个仓库，**建议设为私有**，创建时勾选「使用 Readme 初始化」（否则没有 `master` 分支，首次写入会失败）
2. 生成私人令牌：<https://gitee.com/profile/personal_access_tokens>，权限勾 **`projects`** 即可
3. 点扩展里的 ⚙，填写：

| 字段 | 示例 |
| --- | --- |
| 仓库所有者 | `yourname` |
| 仓库名 | `my-notes` |
| 分支 | `master` |
| 笔记目录 | `notes` |
| 图片目录 | `assets` |
| 私人令牌 | 刚生成的那串 |

4. 点「测试连接」，显示「连接成功」后点「保存」

## 用法

| 操作 | 说明 |
| --- | --- |
| 直接打字 | 第一行是标题，下面写正文 |
| `Ctrl+V` | 粘贴截图，自动压缩上传 |
| 拖拽图片 | 拖进编辑区同样可以 |
| B / I / U / S | 加粗、斜体、下划线、删除线 |
| 列表图标 | 无序、有序列表，`Tab` 可嵌套 |
| 引用 / 分割线 | 一键插入 |
| 图片 / 链接 | 插入本地图片；插入当前网页标题 + 链接 |
| 标题左侧圆点 | 同步状态，见下 |
| ≡ | 回到笔记目录（已在目录里时相当于刷新） |
| ✕（目录右上） | 回到编辑区，继续写当前草稿 |
| ＋（目录右上） | 新建笔记 |

### 同步状态（标题左侧圆点）

| 颜色 | 含义 |
| --- | --- |
| 灰 | 还没内容 / 未配置（点击去设置） |
| 红（闪烁） | 有改动，同步中 |
| 绿 | 已同步（点击打开这篇的 Gitee 页面） |
| 红（常亮） | 失败（点击重试，详情看提示） |

### 提交策略

- 首次改动立刻提交，先把文件建出来
- 之后 5 分钟内的多次改动合并为一条提交，不每停顿一次就刷一个 commit
- 关窗、开新笔记、手动重试时会强制立刻提交
- 内容与上次提交完全一致时不做任何请求

## 仓库结构

```
my-notes/
├── notes/
│   └── 2026-12-02-101200-周末待办.md
└── assets/
    └── 2026-12/
        └── IMG-1764633600000-a1b2.jpg
```

笔记文件格式：

```markdown
---
created: 2026-12-02 09:20
title: 周末待办
source: https://example.com/page
---

# 周末待办

这周要做的几件小事：
```

图片用相对路径 `../assets/…` 引用，在 Gitee 仓库页面可直接预览。
文件是标准 Markdown，VS Code / Obsidian / Typora / 静态博客都能直接用。

## 隐私与安全

- 令牌只存在本机 `chrome.storage.local`，代码里没有任何内置凭证
- 所有请求只发往 `gitee.com/api/v5`，不经过任何第三方服务
- 权限只要了三项：`storage`（存配置）、`activeTab`（取当前页标题链接）、`host_permissions: https://gitee.com/*`
- 不上报统计、不读浏览历史、不注入页面脚本
- 提醒：令牌等同于仓库读写权限，不要外传；泄露就去 Gitee 吊销重发

## 已知限制

- **图片大小**：Gitee 对单文件有限制，超过 900KB 的图片会被自动压成 JPEG
- **阅读视图的图片依赖 Gitee 登录态**：图片走 `gitee.com/.../raw/...`，浏览器登录着才显示，否则显示占位
- **文件名在首次同步时定下**：之后改标题不会重命名文件
- **删除只删 `.md`**：不连带清理 `assets/` 里的图片
- **无法 amend 提交**：Gitee OpenAPI 没有可用的 git-data 接口（实测 `/git/refs` 404、`/git/commits` 405），所以用「5 分钟合并」代替
- **多设备同时编辑同一篇**：后提交覆盖先提交，建议各记各的

## 开发

无构建步骤，改完直接在 `chrome://extensions/` 点刷新。

```
git-note/
├── manifest.json      MV3 清单
├── popup.html/css/js  写作界面与全部交互逻辑
├── options.html/js    设置页
├── lib/store.js       chrome.storage 封装（localStorage 兜底，便于 file:// 预览）
├── lib/md.js          富文本 → Markdown、文件名生成
├── lib/render.js      Markdown → HTML（阅读视图）
├── lib/gitee.js       Gitee OpenAPI v5 封装（读/写/删/列目录）
├── lib/icons.js       图标表（Material Symbols Light，内联 SVG）
├── icons/             扩展图标（icons/svg/ 为 Material Symbols 原始 SVG）
└── docs/              README 截图
```

接口主要是 Gitee 的 `contents` 系列：`GET` 取文件或目录、`POST` 新建、`PUT` 更新（带 `sha`）、`DELETE` 删除。

## 声明

- 本项目是**第三方开源工具**，与 Gitee（开源中国）、GitHub 官方均无隶属、合作或背书关系
- 项目名称与界面中未使用上述平台的 Logo 或其他商标素材；文中提及平台名称仅用于说明数据去向
- 不收集任何用户数据，无统计上报；令牌仅保存在使用者本机浏览器

## 致谢

界面图标使用 [Material Symbols Light](https://github.com/google/material-design-icons)（Google，Apache-2.0），经 Iconify 获取后内联到 `lib/icons.js`，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## License

本项目代码以 [MIT](LICENSE) 发布。第三方资源遵循各自许可：图标为 Apache-2.0，全文见 [icons/LICENSE](icons/LICENSE)。
