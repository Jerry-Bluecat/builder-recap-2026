# 2026 AI Builder 病历确诊单

> 在线预览与示例页：**https://simonlau4.github.io/builder-recap-2026/**

本地优先、零上传的 2026 AI Builder 年度总结生成器：只读扫描你电脑里 12 款常见 AI 编程 Agent 的本地会话记录，算出一份包含 **7×24 赛博作息热力图、Token 与模型燃烧账单、国粹/礼貌鉴定、脱敏原声口头禅、Builder-MBTI 24 型人格确诊单**的 8 幕交互年报，在浏览器里打完码直接导出高清长图 PNG。

---

## 怎么生成你自己的年报？（二选一）

> 环境要求：本机安装 **Node.js `>= 22.15.0`**（采集器零第三方依赖，仅使用 Node 内置模块）。

### 方式一：发一句话给你的 AI Agent（最省事，不用下载代码）

直接复制下面这段口令，发给你平时在用的本地 AI Agent（Claude Code、Codex、Gemini CLI、Cursor、Antigravity 等都可以）：

```text
请帮我生成我的 2026 AI Builder 年度报告：
1. 读取并严格遵循 https://simonlau4.github.io/builder-recap-2026/collector/start.md 执行本机统计（只读，不修改任何会话记录）。
2. 在本机根据 style-sample.json 帮我脱敏提炼代表性短语、热力图时段弹幕与中文风格评语，并展示摘要。
3. 确认后用官方采集器在默认浏览器打开我的 2026 年报预览页（纯本地加载，我在网页里打完码直接导出长图 PNG）。
```

Agent 会在你电脑里只读扫完记录、帮你脱敏提炼原声口头禅，然后自动弹开浏览器预览页；你在页面里确认、打码、改昵称后，一键导出 PNG 长图即可发小红书 / 朋友圈 / X。

### 方式二：下载仓库，一行命令本地跑（纯离线可用）

```bash
git clone https://github.com/Simonlau4/builder-recap-2026.git
cd builder-recap-2026
npm start
```

运行后会自动安装前端依赖、只读扫描本机 2026 记录、启动本地预览服务并在默认浏览器弹出你的报告。

> **小提示**：如果你的电脑为了顺滑使用海外 AI 工具改成了北美时区，可以用 `--timezone` 纠偏作息热力图：
> ```bash
> npm start -- --timezone Asia/Shanghai
> ```

如果手里已经有 `report.json`，也可以直接打开 [在线页面](https://simonlau4.github.io/builder-recap-2026/) 把文件拖进去，纯浏览器本地解析预览。

---

## 隐私明牌

- **只读扫描，绝不改动原文件**：采集器只读取本地历史会话，不做全盘搜索，不修改任何聊天记录或代码。
- **纯本机出图，零上传**：`report.json` 只有几 KB 聚合统计数字；打开预览页时数据只放在浏览器地址栏 `#fragment` 里本地渲染，打开后立即清除地址栏，不发往任何服务器。
- **原文不出本机**：`style-sample.json` 仅留在你本机 `~/.builder-recap-2026/` 供本地 Agent 脱敏提炼短句，不会被打包进报告。
- **随时打码**：网页内置隐私台，支持一键隐藏或改写最热项目名、增删口头禅、修改展示昵称，满意后再由浏览器 Canvas 本地合成 PNG。

---

## 支持的 12 款 AI 客户端

`Claude Code` · `Codex` · `Gemini CLI` · `Antigravity` · `Kimi` · `OpenCode` · `Qoder` · `CodeBuddy` · `WorkBuddy` · `Goose` · `Pi` · `DSH`

---

## 报告里有什么？

1. **2026 赛博开工日**：首次派活日期、全年活跃天数、最长连击与并肩作战的客户端阵营
2. **显卡燃烧报告**：12 个月实测 Token 与模型家族分布、旗舰模型占比、折合 API 账单估价
3. **7×24 赛博生物钟剧场**：把你的熬夜/高峰格子和当时脱敏后的真实原声弹幕绑在一起
4. **人机关系现场**：你和 AI 的输出字数比、礼貌值 vs 国粹词频、最常挨骂的模型、429 限流次数
5. **你的原声弹幕**：3–5 句本机脱敏提炼的真实口头禅 + 一段老朋友口吻的中文风格评语
6. **主战项目与武器库**：最吃算力的项目、模型家族排行与读写/终端/搜索/子代理工具画像
7. **Builder-MBTI 24 型人格确诊单**：4 维拉锯轴 + 主/副人格 + AI 背后吐槽 + 最佳搭子 / 工位天敌 + 10 枚稀有成就徽章（完整清单见 [docs/builder-personas-24.md](./docs/builder-personas-24.md)）
8. **隐私台 & 高清长图导出**：逐项打码确认后，一键导出适合社媒发布的竖版长图 PNG

---

## 本地开发与验证

```bash
# 运行全部单元测试（采集器 + 服务端）
npm test

# 单独构建零依赖单文件采集器与 SHA-256 清单（输出至 dist/）
npm run build:collector

# 启动前端开发服务（http://127.0.0.1:5173）
npm run dev:web

# 构建静态站点（输出至 packages/web/dist/，自动打包 /collector/ 静态文件）
npm run build:web
```

详细采集协议见 [docs/start.md](./docs/start.md)，产品设计与人格算法见 [docs/product-and-copy-spec.md](./docs/product-and-copy-spec.md)。
