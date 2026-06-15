# Novel Export Workbench Design

## Goal

Build a long-term novel export workbench for personal high-floor saves.

The feature should turn an active game save into a reusable writing project. It is not a one-click disposable exporter. The user should be able to repeatedly organize, polish, retry, review, and export parts of the same long save without losing original details or changing the game save.

## Product Position

The workbench is a creative layer over the game save:

- It reads game history, structured assistant logs, player input, game time, and memory summaries.
- It creates a separate novel project stored independently from the save.
- It keeps original records immutable inside the project for later checking.
- It lets AI produce draft and polished prose per segment.
- It supports partial reruns so a long save does not need to be processed from the beginning every time.

## Core Principles

1. Original play records are never overwritten.
2. The game save is not mutated by novel export work.
3. Third-person narration is the default and required for built-in styles.
4. AI may make prose more novel-like, but must not change facts.
5. Important dialogue, promises, betrayals, relationships, secrets, battle results, item gains, injuries, locations, and timeline order are locked facts.
6. Every generated segment keeps a source range pointing back to original turns.
7. Failed AI tasks can be retried per segment.
8. Long saves must be processed in small chunks to reduce memory pressure in the APK.

## Data Sources

Use existing project data first:

- `聊天记录结构[]`
  - user messages as player actions or speech
  - assistant `structuredResponse.logs` as role/body text
  - assistant `shortTerm` as compact context
  - `gameTime` and `timestamp` for ordering
- `GameResponse.body_original_logs`
  - preferred when a response was previously polished and original body logs are available
- `记忆系统`
  - optional context for detecting important long-term facts
- `剧情`, `世界`, `角色`, `社交`
  - optional metadata for project header, character glossary, and later advanced consistency checks

Do not use raw save JSON as prose directly. A normalization step should create export-friendly source turns.

## Workbench Data Model

Create a new local data domain, separate from the existing novel decomposition data:

### Novel Export Project

Fields:

- `id`
- `title`
- `sourceSaveTitle`
- `sourceCreatedAt`
- `updatedAt`
- `defaultStyle`
- `customStylePrompt`
- `narrationPerson`: fixed to `third_person` for first version
- `segments`
- `tasks`
- `exportHistory`

### Source Turn

Fields:

- `turnIndex`
- `gameTime`
- `timestamp`
- `playerInput`
- `assistantLogs`
- `shortTerm`
- `rawMessageIndexes`
- `importantMarkers`

### Novel Segment

Fields:

- `id`
- `order`
- `title`
- `sourceTurnStart`
- `sourceTurnEnd`
- `status`: `raw` | `drafted` | `polished` | `failed`
- `style`
- `sourceText`
- `factLock`
- `draftText`
- `polishedText`
- `lastError`
- `updatedAt`

### Fact Lock

Each segment should include a compact but explicit fact lock:

- key events
- character names and relationship state
- promises and important dialogue
- combat/injury/resource outcomes
- locations and time order
- unresolved hooks

The fact lock is generated from source turns and shown to AI during drafting and polishing.

## Segmentation

First version should support automatic segmentation with later manual adjustment.

Default segmentation:

- group every 6-10 assistant turns into one segment
- start a new segment when game time jumps significantly
- start a new segment when location changes clearly
- start a new segment when a battle or major event begins or ends

Manual controls can come after the first implementation:

- split segment
- merge adjacent segments
- rename segment
- change style for a segment

## Writing Styles

Built-in styles:

1. `武侠网文`
   - faster pacing
   - clear conflict and payoff
   - stronger action beats for combat and Jianghu events

2. `细腻小说`
   - more attention to emotion, atmosphere, body language, and relationship changes
   - best for long dialogue and subtle character interaction

3. `轻小说`
   - lighter rhythm
   - natural dialogue
   - suitable for daily scenes, relaxed banter, and warm or playful interaction

4. `群像叙事`
   - clearer handling of multiple NPCs, factions, and parallel threads
   - emphasizes who knows what, who acts where, and which hidden lines continue

Also support `自定义风格`.

Style can be selected at project level and overridden per segment.

## AI Workflow

Use a two-stage AI workflow.

### Stage 1: Draft

Input:

- normalized source turns
- fact lock
- project style
- third-person rule

Output:

- coherent scene/chapter draft
- no heavy literary rewriting yet
- all source details represented faithfully

### Stage 2: Polish

Input:

- source turns
- fact lock
- draft text
- selected style

Output:

- novel-like prose
- rewritten ordinary dialogue allowed
- key facts and locked dialogue preserved in meaning
- no first-person conversion
- no new plot facts

Polishing should produce text only, not JSON, unless a parser-friendly wrapper is needed.

## Prompt Boundaries

The AI instructions must explicitly prohibit:

- changing character names
- changing relationship state
- changing who knows a secret
- changing battle outcome
- changing injury/resource/item outcome
- changing order of events
- upgrading ambiguous emotion into confirmed romance
- inventing off-screen scenes as facts
- replacing third-person narration with first person

Allowed:

- rewrite ordinary dialogue to read more like fiction
- compress repetitive or low-value chatter
- add scene transitions
- add sensory and action connective tissue
- improve pacing and paragraphing
- make narration smoother within known facts

## UI Design

Add a new workbench entry near existing creative tools, likely on the home page next to `小说分解` or in the same tools cluster.

Main views:

1. Project List
   - create from current save
   - open existing project
   - export/import project ZIP

2. Project Overview
   - source save title
   - total turns
   - segment count
   - drafted/polished/failed counts
   - default style selector
   - custom style prompt

3. Segment Board
   - list segments with status
   - source turn range
   - style badge
   - draft/polish/retry buttons

4. Segment Editor
   - source records panel
   - fact lock panel
   - draft text panel
   - polished text panel
   - regenerate draft
   - polish selected segment
   - mark important fact manually

5. Export Panel
   - export raw record Markdown
   - export draft Markdown
   - export polished Markdown
   - export project ZIP

## Storage And Export

Store projects locally through the same IndexedDB/settings layer used by existing services.

Export formats for first version:

- `.md` raw records
- `.md` draft novel
- `.md` polished novel
- `.zip` project package containing:
  - `manifest.json`
  - `project.json`
  - `raw-records.md`
  - `draft.md`
  - `polished.md`

Later formats:

- `.txt`
- `.docx`
- chapter-by-chapter files

## Background Tasks

Follow the existing novel decomposition pattern:

- queued/running/paused/completed/failed task states
- per-segment persistence after each successful AI call
- retry failed segment
- stop current task
- resume queued work later
- show recent logs

This is important for APK stability and long saves.

## Error Handling

Cases:

- no active save/history
- too few source turns
- missing API config
- AI request fails
- AI output empty
- segment source range no longer matches imported project
- storage write fails

User-facing behavior:

- keep finished segments
- mark failed segment with error
- allow retry
- never delete source data automatically

## First Implementation Scope

Include:

- create project from current save
- automatic segmentation
- project list and segment board
- per-segment draft generation
- per-segment polish generation
- built-in styles plus custom style prompt
- Markdown export for raw/draft/polished
- project ZIP export/import
- resumable task state

Defer:

- DOCX export
- advanced manual split/merge
- global whole-book consistency pass
- character glossary editor
- automatic important dialogue detection beyond simple heuristics
- cloud sync of novel projects

## Testing Plan

Manual checks:

- create project from a small save
- create project from a larger save
- draft one segment
- polish one segment with each built-in style
- retry a failed segment
- export all Markdown formats
- export/import project ZIP
- confirm game save remains unchanged

Code-level checks:

- source turn normalization handles missing `structuredResponse`
- segment generation handles empty logs
- export filenames are safe
- project import validates schema/version
- task resume does not reprocess completed segments unless requested

## Open Decisions

1. Exact workbench entry location: home page next to `小说分解`, or inside settings/tools.
2. Whether first version should include manual fact-lock editing.
3. Whether project ZIP import should overwrite existing project IDs or always remap to new IDs.
4. Whether batch polish should be enabled by default or hidden behind a confirmation for API cost control.
