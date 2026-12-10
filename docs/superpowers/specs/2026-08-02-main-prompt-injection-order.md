# 墨色江湖 · 主剧情提示词注入顺序

> 调研基准：2026-08-02 代码现状（`hooks/useGame/systemPromptBuilder.ts` / `hooks/useGame/mainStoryRequest.ts` / `hooks/useGame/promptRuntime.ts` / `prompts/`）。
> 本文件是架构与注入顺序的审查基准，不是权威源码快照；改动提示词组装前先对照这里与当前代码。

## §0 架构特征总览

墨色江湖的提示词系统与「单一大 system prompt 字符串」不同，它是**四层结构 + 多 system 消息链**：

```
静态提示词池（prompts/core·stats·difficulty·writing，31 块 + 难度 15 档）
        │  按 游戏设置 / 功能开关 / 剧情风格 / 同人模式 动态调整
        ▼
运行时提示词池（promptRuntime：选 CoT 变体、注入/剥离块、内容过滤）
        │  拼进 systemPromptBuilder 的 contextPieces
        ▼
systemPromptBuilder（主 systemPrompt 16 块 + contextPieces 各块独立存放）
        │  mainStoryRequest 把它拆成多条 system 消息
        ▼
主剧情消息链（orderedMessages：34 条有序消息，含 user/assistant 占位）
        │  format/协议/字数/免责 作为独立参数传给 AI service
        ▼
AI service（最终发送）
```

四个关键特征：

1. **提示词池是「槽位 + 运行时填充」**：`core_world` 只有"开局后此处会被完整替换为当前存档的世界观提示词"这类占位符，真实内容（世界观、境界体系、字数）在运行时按存档替换。
2. **CoT 是变体制**：普通 / 同人 / 女主规划 / NTL 女主规划（各含同人版）六选一，`promptRuntime` 按剧情风格与同人开关选一个注入。
3. **动态状态是树状 JSON**：世界、环境、角色、战斗、门派、任务、约定、剧情安排、女主规划都以缩进树状上下文注入，体量随存档状态浮动。
4. **主剧情走多 system 消息**：每个提示词块/状态块是独立的 system 消息，最后接 user 输入；不是拼成一个长字符串。

---

## §1 静态提示词池（prompts/）

池内 31 个静态块 + 难度 15 档，按 `提示词结构` 模型存储（`id / 标题 / 内容 / 类型 / 启用`，顺序由数组决定）。类型四类：核心设定 / 数值设定 / 难度设定 / 写作设定。

### 1.1 核心设定（prompts/core，19 块）

| id | 标题 | 实测体量 | 说明 |
| --- | --- | --- | --- |
| `core_world` | 世界观设定 | 0.1KB（占位符） | 运行时被当前存档的世界观提示词替换 |
| `core_realm` | 境界体系设定 | 0.3KB | 修炼体系开关决定是否注入 |
| `core_ancient_realism` | 古代现实基本逻辑 | 0.8KB | 世界观运行逻辑 |
| `core_format` | 输出格式 | 0.2KB | 世界演变分流时剥离世界命令相关内容 |
| `core_rules` | 核心规则与剧情法则 | 0.2KB | 主剧情硬约束 |
| `core_time_progress` | 时间推进法则 | 0.2KB | 时间锚点与推进口径 |
| `core_action_options` | 行动选项规范 | 3.4KB | 按「启用行动选项」设置注入 |
| `core_data` | 数据格式 | 0.4KB | 结构化数据口径 |
| `core_memory_rules` | NPC 记忆写入法则 | 0.1KB | 记忆系统规则 |
| `core_story` | 剧情推动 | 0.2KB | 仅开局注入「注入剧情推动协议」时进入 |
| `core_cot` | 思维链（COT）设定 | — | CoT 六选一中的默认项 |
| `core_cot_fandom` | 思维链（COT）设定·同人版 | — | 同人模式启用时 |
| `core_cot_heroine_variant` / `_ntl_variant` | 女主规划 CoT / NTL 版 | — | 女主剧情规划启用时 |
| `core_cot_fandom_heroine_variant` / `_ntl_variant` | 同人女主规划 CoT / NTL 版 | — | 同人 + 女主规划时 |
| `core_cot_combat` | 战斗思维链 | 0.4KB | 独立流程用 |
| `core_cot_judge` | 判定思维链 | 0.4KB | 独立流程用 |
| `core_cot_opening` | 开局思维链 | — | 开局流程用 |
| `core_cot_polish` | 文章优化思维链 | 0.5KB | 独立流程用 |
| `core_heroine_plan` / `core_heroine_plan_ntl` | 女主剧情规划 / NTL 版 | — | 女主剧情规划协议 |
| `core_heroine_plan_cot` / `_cot_ntl` | 女主剧情规划思考 / NTL 版 | — | 女主规划 CoT |

### 1.2 数值设定（prompts/stats，13 块）

| id | 标题 | 实测体量 |
| --- | --- | --- |
| `stat_char` | 角色属性总纲 | 0.1KB |
| `stat_item` | 物品与装备系统 | 0.1KB |
| `stat_kungfu` | 功法体系 | — |
| `stat_other` | 跨系统联动设定 | 0.2KB |
| `stat_combat` | 战斗命中与多维伤害公式 | 0.2KB |
| `stat_body` | 部位生命与伤势惩罚 | 0.1KB |
| `stat_exp` | 经验获取与成长曲线 | — |
| `stat_cultivation` | 累计境界修炼体系 | 0.3KB |
| `stat_npc` | NPC 数值参考模板 | 0.1KB |
| `stat_drop` | 掉落与资源曲线 | 0.5KB |
| `stat_recovery` | 恢复与休整体系 | 0.4KB |
| `stat_item_weight_ref` | 社会物价参考 | 0.5KB |
| `stat_world_evo` | 世界演化法则 | 0.5KB |

### 1.3 难度设定（prompts/difficulty，3 类 × 5 档）

每类按 轻松 / 简单 / 正常 / 困难 / 极限 五档，数组形式。按玩家选择的难度注入对应档：

- `diff_game_*` 游戏难度
- `diff_check_*` 判定难度
- `diff_phys_*` 生理难度（`启用饱腹口渴系统` 关闭时整类剥离）

### 1.4 写作设定（prompts/writing，7 块）

| id | 标题 | 实测体量 |
| --- | --- | --- |
| `write_perspective_first/second/third` | 写作人称 三选一 | 0.6 / 0.6 / 0.7KB |
| `write_req` | 写作要求 | 0.0KB（运行时填字数） |
| `write_no_control` | 角色边界（NoControl） | 2.7KB |
| `write_style` | 参考文风 | 5.8KB |
| `write_emotion_guard` | 避免极端情绪 | 3.0KB |

**静态池实测合计约 23.8KB**，但其中多数是占位符/骨架，真实注入体量以运行时替换后的内容为准（世界观、境界体系、字数、动态状态块都会显著放大）。

---

## §2 运行时提示词池（promptRuntime）

`构建运行时提示词池`（`hooks/useGame/promptRuntime.ts:494`）在主剧情组装前对静态池做动态调整：

1. **CoT 六选一**：按 `启用女主剧情规划` + `剧情风格 === 'NTL后宫'` + 同人模式（`开局配置.同人融合.enabled && 作品名非空`），从 6 个 CoT 变体选一个注入，池中其他 CoT 全部移除。
2. **防说话开关**：`启用防止说话` 关闭时移除 `write_no_control`，并剥离其他块中 NoControl 关联提示词。
3. **饱腹口渴系统**：关闭时剥离全部 `diff_phys_*` 及内容中生理系统相关行。
4. **修炼体系**：关闭时移除修炼体系相关块。
5. **主剧情剥离 ID 集合**：某些只供独立流程的提示词在主剧情中强制不注入。
6. **世界演变分流**：启用时移除 `stat_world_evo`，并从 CoT/格式中剥离世界命令相关内容。
7. **功能开关过滤**：每块内容最后过 `按功能开关过滤提示词内容`（按游戏设置裁剪块内小节）。

---

## §3 主 systemPrompt（systemPromptBuilder 返回的 16 块）

`构建系统提示词`（`systemPromptBuilder.ts:312`）最终 `systemPrompt` 数组（`:1552-1569`）按序拼接：

| # | 块 | 来源 | 说明 |
| --- | --- | --- | --- |
| 1 | **promptHeader** | worldPrompt + 地图建筑 + 离场NPC + 同人设定摘要 + 境界体系模板 + otherPrompts | 六段合并成一个 header |
| 2 | difficultyPrompts | 难度设定摘要 | 按所选难度档 |
| 3 | activePerspectiveContent | 叙事人称（三选一） | |
| 4 | writeReqContent | 写作要求 | 应用字数设置 |
| 5 | contextMemory | 长期 + 中期记忆 | |
| 6 | contextStoryPlan | 剧情安排 | 树状上下文 |
| 7 | contextNPCData | 在场 NPC 档案 | |
| 8 | contextHeroinePlan | 女主剧情规划状态 | 开关启用时 |
| 9 | contextWorldState | 世界状态 | 树状上下文 |
| 10 | contextEnvironmentState | 环境状态 | 树状上下文 |
| 11 | contextRoleState | 角色状态 | 树状上下文 |
| 12 | contextBattleState | 战斗状态 | 树状上下文 |
| 13 | contextSectState | 门派状态 | 树状上下文 |
| 14 | contextTaskState | 任务列表 | 树状上下文 |
| 15 | contextAgreementState | 约定列表 | 树状上下文 |
| 16 | cotPrompt | 思维链 | 六选一变体 |

**注意**：这个 `systemPrompt` 合并字符串主要用于非主流程（上下文查看、独立模型展示）。主剧情真实发送走 §4 的多消息链。

`promptHeader` 内部顺序：`worldPrompt → 地图与建筑 → 离场NPC → 同人设定摘要 → 境界体系提示词 → otherPrompts`。

---

## §4 主剧情消息链（mainStoryRequest，34 条有序消息）

`构建主剧情请求参数`（`mainStoryRequest.ts:229-286`）在非酒馆模式下把 systemPromptBuilder 的 contextPieces 拆成 34 条独立消息：

| # | id | 内容 | role |
| --- | --- | --- | --- |
| 1 | `ai_role` | AI 角色声明 | system |
| 2 | `world_prompt` | 世界观提示词 | system |
| 3 | `world_map` | 地图与建筑 | system |
| 4 | `fandom_summary` | 同人设定摘要 | system |
| 5 | `realm_template` | 境界体系提示词 | system |
| 6 | `npc_away` | 不在场角色 | system |
| 7 | `other_prompts` | 叙事/规则提示词 | system |
| 8 | `difficulty_prompts` | 难度设置提示词 | system |
| 9 | `perspective_prompt` | 叙事人称提示词 | system |
| 10 | `length_prompt` | 字数要求提示词 | system |
| 11 | `memory_long` | 长期记忆 | system |
| 12 | `memory_mid` | 中期记忆 | system |
| 13 | `story_plan` | 剧情安排 | system |
| 14 | `novel_decomposition` | 小说分解注入 | system |
| 15 | `npc_present` | 在场角色 | system |
| 16 | `heroine_plan` | 女主剧情规划 | system |
| 17 | `state_world` | 世界 | system |
| 18 | `state_environment` | 当前环境 | system |
| 19 | `state_role` | 用户角色数据 | system |
| 20 | `state_battle` | 战斗 | system |
| 21 | `state_sect` | 玩家门派 | system |
| 22 | `state_tasks` | 任务列表 | system |
| 23 | `state_agreements` | 约定列表 | system |
| 24 | `memory_short` | 短期记忆 | system |
| 25 | `script` | 即时剧情回顾 | system |
| 26 | `style_assistant` | 剧情风格助手消息 | system |
| 27 | `real_world_mode` | 真实世界模式消息 | system |
| 28 | `extra_prompt` | 额外要求提示词 | **user** |
| 29 | `disclaimer_requirement` | 免责声明输出要求 | **user** |
| 30 | `format_prompt` | 输出格式提示词 | system |
| 31 | `cot_core` | COT 提示词 | system |
| 32 | `player_input_as_model` | 最新用户输入（模型消息） | assistant |
| 33 | `start_task` | 本回合用户输入 | user |
| 34 | `cot_fake_history` | COT 伪装历史消息（`runtimeCotPseudoEnabled` 时） | assistant |

**顺序规律**：设定/规则在前（1-10）→ 记忆与规划（11-16）→ 动态状态块（17-23）→ 短记忆与回顾（24-25）→ 风格与真实模式（26-27）→ 用户角色要求（28-29）→ 格式与 CoT 压轴（30-31）→ 用户输入与 COT 伪装（32-34）。

---

## §5 独立参数（不并入消息链）

以下内容作为 `generateStoryResponse` 的**独立参数**传给 AI service（`sendWorkflow.ts:589-603`），由 service 决定最终如何放置：

- `outputProtocolPrompt`：输出协议（= 格式提示词 + 世界书 commandRule + outputRule，若 otherPrompts 已含相同内容则去重跳过）
- `styleAssistantPrompt` + `realWorldModePrompt`：风格助手 + 真实世界模式（合并为 `leadingSystemPrompt` 之外追加）
- `cotPseudoHistoryPrompt`：COT 伪装历史（消息链 34）
- `lengthRequirementPrompt`：字数要求（消息链 10）
- `disclaimerRequirementPrompt`：免责声明输出要求（消息链 29）
- `validateTagCompleteness` / `enableTagRepair`：标签完整性校验与修复
- `requireActionOptionsTag`：行动选项标签要求

---

## §6 世界书注入

`构建世界书注入文本`（`utils/worldbook.ts:1216`）按条目 `类型` 分四组，各拼一段：

| 分组 | 去向 |
| --- | --- |
| `world_lore` 世界观资料 | 并入 `worldPrompt`（systemPromptBuilder 里 core_world 之后） |
| `system_rule` 系统规则 | 并入 `otherPrompts`（promptHeader 内） |
| `command_rule` 指令规则 | 并入 `outputProtocolPrompt` |
| `output_rule` 输出规则 | 并入 `outputProtocolPrompt` |

世界书作用域由 `世界书作用域` 选项决定：非酒馆模式 `['main']`，酒馆预设模式 `['main', 'tavern']`。

---

## §7 运行时动态注入

| 机制 | 触发条件 | 注入位置 |
| --- | --- | --- |
| 同人融合包（`fandom.ts`） | `开局配置.同人融合.enabled && 作品名非空` | 同人设定摘要 + 同人版世界观/境界体系替换 + 同人 CoT |
| 女主剧情规划协议 | `启用女主剧情规划` | 消息链 16 + CoT 变体 + 独立协议块 |
| NTL 后宫风格 | `剧情风格 === 'NTL后宫'` | 女主规划与 CoT 换 NTL 变体 |
| 真实世界模式 | `启用真实世界模式` | 消息链 27，从主流程 CoT 剥离审计段 |
| 小说分解注入 | 激活的小说拆分 | 消息链 14（`novel_decomposition`） |
| NSFW（`runtime/nsfw.ts`） | 按设置 | 消息链 28 额外要求提示词（user） |
| 开局流程（`openingStoryWorkflow`） | 开局回合 | 独立开局提示词链（另行组装） |
| 世界演变分流 | `启用世界演变分流` | 剥离 `stat_world_evo` + 世界命令相关内容 |

---

## §8 体量与观察

- **静态提示词池**约 23.8KB（含占位符）；实际注入体量因运行时替换（世界观/境界/字数）+ 树状状态块 + 世界书而显著放大，无法离线精确估算。
- **消息链体量**随存档状态浮动：角色、世界、战斗、门派、任务、约定、NPC、记忆都是运行时 JSON，是主要浮动源。
- **主剧情不走单一大 system prompt**：多 system 消息 + 独立参数，与单字符串方案相比，缓存与节流策略完全不同（详见 §4/§5）。
- **优化切入点**：`otherPrompts`（叙事/规则提示词）与各树状状态块是体量主体；`write_style`（5.8KB）与 `write_emotion_guard`（3.0KB）是静态池中最大完整块。

---

## §9 冻结与改动注意

- `AI角色声明`（`leadingSystemPrompt`）与 `worldPrompt` 作为消息链头两条，改动会影响前缀缓存。
- 输出格式（`core_format`）、行动选项规范（`core_action_options`）、COT 变体为压轴区（消息链 30-31），改动前先对照 §4 顺序。
- 同人融合、女主规划、NTL、真实世界模式的变体注入是**运行时分支**，改动提示词池时要同时检查 `promptRuntime` 的选择逻辑，避免变体分支遗漏。
