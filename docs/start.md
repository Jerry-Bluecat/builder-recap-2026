# 2026 AI Builder 年度报告 · 给 Agent 的执行说明（`start.md` 协议）

> 本文件托管于 `https://simonlau4.github.io/builder-recap-2026/collector/start.md`，由用户在任意本地 AI Agent 中粘贴启动口令后自动读取执行。  
> **核心隐私承诺**：原始会话与代码只在用户本机只读扫描；本机产出的 `report.json` 仅含脱敏聚合指标。默认打开网页后**全程纯前端本地渲染与打码导出 PNG，零上传**。

## 1. 启动口令

```text
请帮我生成我的 2026 AI Builder 年度报告：
1. 读取并严格遵循 https://simonlau4.github.io/builder-recap-2026/collector/start.md 执行本机统计（只读，不修改任何会话记录）。
2. 在本机根据 style-sample.json 帮我脱敏提炼代表性短语、热力图时段弹幕与中文风格评语，并展示摘要。
3. 确认后用官方采集器在默认浏览器打开我的 2026 年报预览页（纯本地加载，我在网页里打完码直接导出长图 PNG）。
```

## 2. 本机环境准备与安全下载

1. 确认本机 Node.js 版本 `>= 22.15.0`（支持内置 `node:sqlite` 与 Zstd 解压）。
2. 在本次任务独立目录（`~/.builder-recap-2026/run-<随机>`，目录权限 `0700`）下载 `https://simonlau4.github.io/builder-recap-2026/collector/manifest.json`：
   - 严禁跟随跨站重定向；
   - 按 manifest 所在目录解析 `manifest.url`（如 `./builder-recap-2026.mjs`），并校验解析后的制品地址与 manifest 同 HTTPS 源；
   - 下载脚本并计算字节 SHA-256，与 `manifest.json` 的 `sha256` 完全一致后才写入 `collector.mjs`（权限 `0600`）。
3. **禁止**在校验失败时强行执行，也**禁止**修改任何原始会话目录权限或做全盘搜索。

> 若当前就在已克隆的本地仓库中执行，也可直接运行 `node packages/collector/src/cli.mjs` 替代下载 `collector.mjs`。

## 3. 执行本机采集

在独立目录运行：

```bash
node collector.mjs preview --year 2026 --out-dir <独立目录> --site https://simonlau4.github.io/builder-recap-2026
```

采集完成后，同目录会生成 3 个本地文件：
- `report.json`：完整聚合指标（已含 7×24 热力图、Builder-MBTI 24 型主/副人格与徽章、覆盖率诊断）
- `style-sample.json`：仅留本机的短句候选集（`recurring`、`sampled`、`slot_samples`，**严禁原文上传**）
- `diagnostics.json`：各适配器扫描、成功、失败与未覆盖明细

若某些客户端显示 `partial_error` 或记录明显偏少，先根据 `diagnostics.json` 向用户说明原因，不静默忽略。

若 `diagnostics.json` 的 `easter_eggs` 命中 `pretend_na_cn`（常见于身在东亚却将系统改为北美时区，导致热力图正午熄火、深夜全亮），在给用户的输出中直接带出彩蛋「**你这家伙，是假装到北美的老中对吧**」：
- 若当前报告仍为北美时区（`kind: "inverted_clock"`），顺便说明这会把真实白天作息误判成夜猫人格，询问用户是否改用 `--timezone Asia/Shanghai` 重跑后再打开预览；
- 若用户已指定亚洲时区重跑（`kind: "tz_override"`），保留这句彩蛋调侃即可。

## 4. 本机脱敏提炼对话风格与热力图原声

若同目录存在 `style-sample.json`，请由你在本机阅读这些样本，结合 `report.json` 中的 `chat_style` 数值与 `builder_persona.primary_code`，补全以下三处字段并写回本次 `report.json`：

1. **`chat_style.bubbles`（3–5 句）**：
   - 每句尽量 **4–22 字**，优先从「**派活起手 / 催进度 / 排障吐槽 / 验收拍板**」四个切面挑选，保留用户平时真实的口癖、语气词、反差感与中英混排习惯；
   - **避免全选无辨识度的通用工具词**（如清一色「测试一下 / 可以改吧 / 修复一下」），优先选读完就能认出是 TA 本人说话的原声短句；
   - **强制脱敏**：彻底移除人名、公司/客户名、内部项目名、手机号、邮箱、网址、密钥、路径或敏感业务数字。
2. **`chat_style.summary`（45–95 字）**：
   - 2–3 句自然、有网感、懂 TA 的中文评语，统一第二人称「你」；
   - **严禁 AI 官腔词**：禁止使用「赋能、数字时代、探索之旅、见证成长、双向奔赴、不凡一年、代码诗人、值得注意的是」等套话；
   - 要结合反差感来写（例如「白天惜字如金、凌晨红温追杀」「嘴上说谢谢、手里狂按撤回」）。
3. **`heatmap_stories[].quote` 与 `caption`**：
   - 对照 `style-sample.json` 里的 `slot_samples[slot_type]`，为每个已有锚点槽位挑选或脱敏提炼 1 句 **6–26 字**代表发言填入 `quote`，并写 1 句 **12–28 字**贴合该时段氛围的网感批注填入 `caption`。
   - 某槽位无合适样本时保留采集器自带的确定性 `caption`，不强行编造不存在的发言。

补全后，先运行 `node collector.mjs validate <独立目录>/report.json` 确认退出码为 `0`。

## 5. 展示摘要并打开本地预览

向用户清晰展示：
- 覆盖到的客户端、有效会话数、活跃天数、实测 Token / 恢复 Token 与估价；
- 匹配到的 **Builder-MBTI 人格代码与称谓**、副人格及解锁徽章；
- `top_project_name`、刚刚提炼的 `bubbles`、`summary` 和热力图高光发言。

提醒用户「接下来会通过本地临时 HTML 跳转打开网页预览（报告数据仅放在浏览器 URL `#fragment`，全程本地渲染、零上传，你可在网页打完码后直接导出长图 PNG）」。用户已授权时执行：

```bash
node collector.mjs save https://simonlau4.github.io/builder-recap-2026 --confirmed --dir <独立目录>
```

若浏览器未能自动拉起，将命令打印的 `open-report.html` 本地路径交给用户手动打开即可。
