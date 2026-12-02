# 2026 AI Builder 年度报告 · 产品理念、文案规范与交互架构

> 本文档规定 2026 AI Builder 年度报告的产品定位、8 幕叙事节奏、中文网感文案标准、7×24 热力图语境交互、Builder-MBTI 24 型人格匹配算法，以及隐私编辑台边界。

## 一、产品核心理念

### 1. 一句话定位
**不是枯燥的开发者用量报表，而是一张「2026 赛博人机关系鉴定书」**——既让重度 Vibe Coder 一眼认出「这说的就是半夜三点敲终端的我」，也让普通朋友看懂并愿意顺手转发朋友圈 / 小红书 / X。

### 2. 三条硬原则
1. **先好玩，再硬核**：数字只负责立住「真实感」与「反差感」，真正驱动传播的是**人格鉴定（Builder-MBTI 24 型）+ 真实脱敏对话气泡 + AI 反向吐槽**。
2. **数据永不裸奔，图表永不孤立**：
   - 不做无上下文的纯仪表盘堆砌；**7×24 作息热力图必须和该时段的真实语句、意图标签、网感批注强绑定**。
   - **明确不做「Agent 迁徙时间线」**（已定范围裁决，后端与前端均不实现该模块）。
3. **默认本地预览，隐私逐项可控**：
   - 采集脚本在用户本机只读扫描，产出仅 3–6 KB 的纯聚合 `report.json`；
   - 进入网站后**默认先纯前端渲染完整报告**，在本地隐私编辑台支持隐藏/改写项目名、删改代表金句、切换展示昵称；用户主动点击「生成在线分享页」时才上传落库（或直接纯前端导出分享海报 PNG，零上传也能带走）。

## 二、整站叙事结构（8 幕式故事流）

| 幕次 | 板块名 | 核心数据来源 | 情绪钩子 / 传播点 |
|---|---|---|---|
| **01 · 开场** | 2026 赛博开工日 | `first_session_date`, `active_days`, `longest_streak_days`, `agents[]` | 「你在 2026 年 X 月 X 日第一次把活派给 AI，这一年共并肩作战 N 天」 |
| **02 · 账单与算力** | 显卡燃烧报告 | `observed_tokens`, `recovered_tokens`, `total_tokens`, `estimated_usd`, `flagship_token_share`, `months[12]` | 实测分月用量与历史缓存补差清晰分开；展示「只吃细糠率」（旗舰占比）与折合 API 账单 |
| **03 · 7×24 生物钟剧场** | 你的赛博作息热力图 | `heatmap_7x24`, `heatmap_stories[]`, `night_owl_share`, `latest_build` | **核心差异化交互模块**（见第四节）：热力图格子绑定真实脱敏发言气泡与时段吐槽 |
| **04 · 人机关系现场** | 嘴硬心软鉴定 | `user_chars`, `assistant_chars`, `swear_*`, `polite_*`, `top_phrases[]`, `rate_limit_hits` | 人机输出字数比、国粹词频与「最常被你骂的模型」、礼貌功德值、429 限流次数 |
| **05 · 你的原声弹幕** | 2026 年度口头禅 | `chat_style` (`bubbles[]`, `summary`, `avg_chars`, `short_share`, `english_share`) | 3–5 句本机脱敏提炼的真实对话气泡 + 一段懂你的老朋友评语 |
| **06 · 主战项目与武器库** | 死磕现场 | `total_projects`, `first_seen_projects`, `top_project_*`, `models[]`, `tool_usage` | 最吃 Token 的项目（支持匿名替换）、最常用模型家族、读写/终端/搜索/子代理工具画像 |
| **07 · 高潮终局** | **Builder-MBTI 24 型人格卡** | `builder_persona` (`primary`, `secondary`, `axis_scores`, `badges[]`) | 4 字母代码 + 4 条 MBTI 拉锯进度条 + 网感称谓 + AI 背后吐槽 + 最佳搭子/工位天敌 + 成就徽章 |
| **08 · 隐私台 & 导出** | 脱敏确认与分享 | 前端本地状态 → 可选 `POST /api/reports` | 一键打码项目名/改金句 → 导出高清长图或生成免登录短链（附带独立删除凭证 `manage_token`） |

## 三、中文网感文案输出规范（Copywriting Style Bible）

适用于：① 本机 Agent 生成 `chat_style.summary` / `bubbles` / `heatmap_stories`；② 采集器确定性兜底文案；③ Claude 前端所有卡片标题与微文案。

### 1. 语气标尺
- **人设**：陪你熬过无数个半夜、嘴毒但真心佩服你的**资深工位搭子**（7 分精准洞察 + 2 分幽默吐槽 + 1 分体面捧杀）。
- **视角**：统一第二人称 **「你」**；AI 吐槽板块统一第一人称 **「我」**（模拟大模型视角反向控诉用户）。
- **节奏**：短句为主、多用对比反差（「你打字 8 个字，AI 吐了 4,000 行」「嘴上说谢谢，手底下一顿重来」）。

### 2. 强制禁词表（零 AI 腔红线）
- **绝对禁用**：`赋能`、`数字时代`、`探索之旅`、`见证成长`、`双向奔赴`、`璀璨篇章`、`不凡一年`、`星辰大海`、`代码诗人`、`智慧伙伴`、`开启新征程`、`仅供参考`、`值得注意的是`。
- **禁止播报腔**：不要写「您本年度共产生 342 场会话，占比 64.2%，表现优异」；改成「342 场对话里，有超过六成都发生在你最信赖的 Claude 身上」。

### 3. 本机 Agent 提炼文案的硬约束（写入 `start.md`）
- `chat_style.bubbles`：**3–5 句**，每句 **4–22 字**，保留中英混排原味；必须彻底剔除人名、公司/客户名、内部项目名、网址、密钥、手机号与业务数字。
- `chat_style.summary`：**45–95 字**，2–3 句自然中文，第二人称「你」，结合用户的 Builder-MBTI 人格、字数/红温/礼貌比例写出反差感，不要复述原始统计表。
- `heatmap_stories[].quote` & `caption`：为每个关键热力图锚点（最多 4 个）挑选 1 句 **6–26 字**脱敏短句，配 1 句 **12–28 字**有网感的时段批注（例：`周三 03:00 · 终端全红，但嘴上还在客气道谢`）。

## 四、7×24 热力图语境化与交互规范（绝不孤立展示）

热力图不能是一张冷冰冰的绿格子矩阵，必须做到**「视觉热点 = 记忆锚点 = 真实原声弹幕」**：

### 1. 后端/采集器必须产出的数据结构
- `heatmap_7x24`: `number[7][24]`，固定 `0=周一 … 6=周日`，`0..23` 为本机当地时间小时，值为该槽位全年有效用户消息条数。
- `heatmap_cell_intents`: `Record<string, string>`（键为 `"day-hour"` 如 `"2-3"`，仅输出有记录的高亮槽位或全量非空槽位中最频繁的意图 ID，如 `"bug"` / `"ui"` / `"ship"` / `"plan"` / `"redo"`）。
- `heatmap_stories`: 最多 4 个自动定位的「高光时间切片」，采集器先算出槽位坐标与确定性兜底文案，再在 `style-sample.json` 里为每个槽位附带 3–5 条本机脱敏候选短句，交由用户本机 Agent 补全 `quote` 和 `caption`：
  1. `peak`：**全年最卷高峰槽位**（消息数最多的 `day/hour`）
  2. `deep_night`：**最晚修仙锚点**（`[01:00, 05:30)` 内最高频或最晚槽位；无夜间记录则省略）
  3. `weekend_burst`：**周末偷卷时刻**（周六/周日最高频槽位；周末为 0 则省略）
  4. `workday_sprint`：**周一开机 / 周五赶发版高点**（取周一 09–12 或周五 16–22 较高者）

### 2. 前端交互约定
- **默认聚焦态**：进入热力图幕次时，不要只平铺 168 个格子——默认高亮 `peak`（或 `deep_night`）锚点，在格子旁直接展开悬浮气泡卡片，显示「周几几点 · 发了 N 条消息 · 主攻意图（如修 Bug / 调 UI）· 当时说的一句原声弹幕 · 一句毒舌批注」。
- **点击/悬停联动**：
  - 点击任意带光环的 `heatmap_stories` 锚点格子 → 切换下方/侧边的「时段原声剧场」卡片；
  - 悬停任意普通非零格子 → Tooltip 显示精确消息数 + 该格最常触发的任务意图文案（例：`周四 23:00 · 42 条消息 · 高频动作：疯狂改 UI`）；
  - 底部提供 3–4 个快捷切换胶囊（`🔥 火力峰值` / `🌙 修仙高点` / `🫠 周末偷卷` / `🚀 发版冲刺`），移动端单指点按即可在格子间自动聚光灯跳转，不依赖 PC hover。

## 五、Builder-MBTI 24 型匹配算法规范

采集器内置 [builder-personas.json](../data/builder-personas.json) 的 24 型定义，依据真实统计特征做确定性计算（零随机、可单元测试复现）：

### 1. 4 轴归一化指标（均映射到 `[0, 1]`，仅基于剥离后台自动化后的真人发言）
1. **Clock（作息轴 `D` ↔ `N`，`clock_score` 越大越偏 `N`）**：
   - 令 `late_night_share = sum(00:00..05:59 消息) / total_messages`（由 `heatmap_7x24` 算出），`evening_share = sum(22:00..23:59 消息) / total_messages`。
   - `clock_score = clamp01((late_night_share * 2.6 + evening_share * 0.9) / 0.75)`；阈值 `>= 0.5` 为 `N`，否则 `D`。
   - 同公式分别算纯真人与混算热力图，用于判定 `automation.clock_flipped`（熬夜真伪鉴定）。
2. **Prompting（发令轴 `B` ↔ `V`，`prompting_score` 越大越偏 `V`）**：
   - 使用去壳真人发言的码点中位数 `median_chars`（旧报告缺省时回退 `avg_chars`），防止单条长贴附件翻转话量轴：
   - `len_norm = clamp01((median_chars - 12) / 78)`；`long_tendency = 1 - short_share`。
   - `prompting_score = clamp01(0.6 * len_norm + 0.4 * long_tendency)`；阈值 `>= 0.5` 为 `V`，否则 `B`。
3. **Temperament（情绪轴 `P` ↔ `R`，`temperament_score` 越大越偏 `R`）**：
   - 逐条真人消息独立打分：真实粗口/明确指责记 `r_i = 1`，明确要求返工/推倒记 `r_i = 0.5`（普通推进如「继续」记 `0`）；脱水礼貌表达记 `p_i = 1`。
   - `temperament_score = clamp01(0.5 + 0.5 * Σ(r_i - p_i) / (Σ(r_i + p_i) + 4))`；阈值 `> 0.5` 为 `R`，`<= 0.5` 为 `P`（前端与长图统一按已存 `primary_code[2]` 展示胜侧）。
   - 当 `Σ(r_i + p_i) < 6` 或 `|T - 0.5| < 0.04` 时标记弱情绪轴。
4. **Craft（战法 3 选 1：`A` / `F` / `X`，去 `bash_exec` 与 429 偏置）**：
   - 每条真人消息总票最多 `1`（跨类平分），覆盖设计/调研/测算（`A`）、UI/发版/文案/导出（`F`）、排错/测试/返工（`X`）。
   - 仅使用真人 turn 下语义明确的工具（`A = read_explore + subagent`、`F = edit_write + web_search`，不含通用 `bash_exec` / `other`）做受限微调，上限受意图领先差约束、不得翻转显式胜者；无意图时保留中性向量并标记弱战法轴。
   - 归一化后取最大项为 `craft`（并列按 `A > F > X` 打破平局）。
5. **实操流派副标签（`playstyle`，至多 1 枚，真人有效发言 `< 15` 条时置空）**：
   - 按强证据优先级依次匹配：`auto_foreman`（赛博包工头）→ `gate_warden`（门禁守卫派）→ `context_feeder`（资料投喂派）→ `swarm_conductor`（子代理编排派）→ `deep_diver`（深度对话派）→ `quick_draw`（快闪问答派）。

### 2. 最近邻匹配、Schema 映射与副人格
- 6 维特征向量对应 `builder_persona.axis_scores` 字段：`[clock_night, prompting_verbose, temperament_roast, craft_a, craft_f, craft_x]`：
  - **主画像 `primary_code`**：由 4 轴判定得到精确 4 字母代码（如 `NBRF`），并计算该向量与主画像 `prototype_vector` 的余弦/距离匹配度 `confidence`（映射到 `0.68–0.99`）。真人有效发言 `< 15` 条时 `chat_style.sample_sufficient = false`，界面整卡替换为「真人样本不足」。
  - **副人格 `secondary_code`（隐藏面）**：按四轴到决策边界的最小边距选出最容易翻轴的 1 条轴（三个二分类轴取胜负支持差 `|2s - 1|`，`craft` 取 `第一名份额 - 第二名份额`，均落在 `[0, 1]`；优先跳过已标记在 `weak_axes` 中的弱轴，精确平局按 `clock > prompting > temperament > craft` 与 `A > F > X` 确定性破平），仅翻转该轴得到隐藏人格；`confidence` 继续按 `primary` 原型距离计算，旧报告与已存 JSON 保持原值兼容。
  - **10 枚稀有徽章 `badges[]`**（按以下优先级与确定性阈值触发，返回全部命中徽章）：
    1. `token_burner`：`total_tokens >= 10_000_000_000`（100 亿 Token）
    2. `flagship_loyalist`：`total_tokens > 0 && flagship_token_share >= 0.70`
    3. `rate_limit_regular`：`rate_limit_hits !== null && rate_limit_hits >= 10`
    4. `la_4am`：`night_owl_share >= 0.12 && chat_style.message_count >= 20`
    5. `iron_streak`：`longest_streak_days >= 100`（100 天连击）
    6. `multi_agent_juggler`：`agents.filter(a => a.sessions > 0).length >= 3`
    7. `monolith_devotee`：`top_project_share >= 0.65 && total_projects >= 2`
    8. `cyber_saint`：`polite_count >= 80 && swear_count <= 5 && temperament_roast < 0.5`
    9. `poetic_roaster`：`swear_count >= 30`
    10. `bilingual_coder`：`chat_style.message_count >= 20 && chat_style.english_share >= 0.20 && chat_style.english_share <= 0.80`

### 3. 诊断透明与零值区分（修复 Bonjour Blocking 隐患）
- 报告附带 `coverage` 摘要与独立 `diagnostics.json`，明确标记每个适配器的 `status`（`ok` / `empty` / `partial_error` / `not_found`）及扩展观测能力（`coverage.tool_usage_supported`、`tool_usage.supported`、`coverage.rate_limit_supported`），避免把「该客户端未记录」误报为 `0`。
