import type {
    小说导出创建项目参数,
    小说导出事实锁结构,
    小说导出片段结构,
    小说导出源回合结构,
    小说导出风格类型,
    聊天记录结构
} from '../types';
import {
    生成小说导出ID,
    小说导出项目版本,
    读取小说导出风格
} from './novelExportStore';

const 读取文本 = (value: unknown): string => (typeof value === 'string' ? value : '');

const 清理空白 = (value: string): string => value.replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').trim();

const 拼接日志行 = (sender: string, text: string): string => {
    const normalizedSender = (sender || '').trim();
    const normalizedText = typeof text === 'string' ? text.trim() : '';
    if (!normalizedSender) return normalizedText;
    if (/^【[^】]+】$/u.test(normalizedSender)) return `${normalizedSender}${normalizedText}`;
    return `【${normalizedSender}】${normalizedText}`;
};

const 提取日志文本 = (logs: Array<{ sender?: string; text?: string }>): string => (
    logs
        .map((log) => 拼接日志行(读取文本(log?.sender), 读取文本(log?.text)))
        .filter((line) => line.trim().length > 0)
        .join('\n')
        .trim()
);

const 提取助手日志 = (message: 聊天记录结构): Array<{ sender: string; text: string }> => {
    const response = message?.structuredResponse;
    const originalLogs = Array.isArray(response?.body_original_logs) && response.body_original_logs.length > 0
        ? response.body_original_logs
        : [];
    const logs = originalLogs.length > 0
        ? originalLogs
        : (Array.isArray(response?.logs) ? response.logs : []);
    return logs
        .map((log: any) => ({
            sender: 读取文本(log?.sender).trim(),
            text: 读取文本(log?.text)
        }))
        .filter((log) => log.sender || log.text);
};

const 文本包含 = (text: string, keywords: string[]): boolean => keywords.some((keyword) => text.includes(keyword));

const 提取自动标记 = (sourceText: string): string[] => {
    const text = sourceText || '';
    const markers: string[] = [];
    if (文本包含(text, ['约定', '承诺', '答应', '誓', '约好', '允诺'])) markers.push('承诺/约定');
    if (文本包含(text, ['战', '杀', '伤', '血', '剑', '刀', '掌', '拳', '胜', '败'])) markers.push('战斗/伤势');
    if (文本包含(text, ['获得', '失去', '银', '金', '丹', '药', '秘籍', '功法', '物品'])) markers.push('物品/资源变化');
    if (文本包含(text, ['秘密', '隐瞒', '身份', '真相', '暗线', '线索'])) markers.push('秘密/线索');
    if (文本包含(text, ['喜欢', '厌恶', '信任', '怀疑', '亲近', '疏离', '关系'])) markers.push('关系变化');
    return markers;
};

export const 规范化小说导出源回合 = (history: 聊天记录结构[]): 小说导出源回合结构[] => {
    const result: 小说导出源回合结构[] = [];
    const list = Array.isArray(history) ? history : [];

    for (let index = 0; index < list.length; index += 1) {
        const item = list[index];
        if (!item || item.role !== 'assistant') continue;

        const assistantLogs = 提取助手日志(item);
        const assistantText = assistantLogs.length > 0
            ? 提取日志文本(assistantLogs)
            : 清理空白(读取文本(item.content));
        if (!assistantText) continue;

        let playerInput = '';
        let playerIndex = -1;
        for (let j = index - 1; j >= 0; j -= 1) {
            if (list[j]?.role === 'user') {
                playerInput = 清理空白(读取文本(list[j]?.content));
                playerIndex = j;
                break;
            }
            if (list[j]?.role === 'assistant') break;
        }

        const sourceText = [
            playerInput ? `玩家输入：\n${playerInput}` : '',
            assistantText ? `正文记录：\n${assistantText}` : '',
            item.structuredResponse?.shortTerm ? `短期记忆：\n${item.structuredResponse.shortTerm}` : ''
        ].filter(Boolean).join('\n\n');

        result.push({
            turnIndex: result.length,
            gameTime: 读取文本(item.gameTime).trim(),
            timestamp: Number.isFinite(item.timestamp) ? Number(item.timestamp) : Date.now(),
            playerInput,
            assistantLogs,
            assistantText,
            shortTerm: 读取文本(item.structuredResponse?.shortTerm),
            rawMessageIndexes: [playerIndex, index].filter((value) => value >= 0),
            importantMarkers: 提取自动标记(sourceText)
        });
    }

    return result;
};

const 提取地点线索 = (text: string): string => {
    const matched = text.match(/(?:来到|抵达|进入|离开|回到|身处|位于)([^，。！？\n]{2,24})/u);
    return matched?.[1]?.trim() || '';
};

const 是否应切分片段 = (
    currentTurns: 小说导出源回合结构[],
    nextTurn: 小说导出源回合结构,
    targetSize: number
): boolean => {
    if (currentTurns.length <= 0) return false;
    if (currentTurns.length >= targetSize) return true;
    if (currentTurns.length < 4) return false;

    const lastTurn = currentTurns[currentTurns.length - 1];
    if (lastTurn.gameTime && nextTurn.gameTime && lastTurn.gameTime !== nextTurn.gameTime && currentTurns.length >= 5) {
        return true;
    }

    const currentText = currentTurns.map((turn) => turn.assistantText).join('\n');
    const nextText = nextTurn.assistantText || '';
    const currentLocation = 提取地点线索(currentText);
    const nextLocation = 提取地点线索(nextText);
    if (currentLocation && nextLocation && currentLocation !== nextLocation) return true;

    const lastMarkers = new Set(currentTurns.flatMap((turn) => turn.importantMarkers));
    const nextMarkers = new Set(nextTurn.importantMarkers);
    const nextBattle = nextMarkers.has('战斗/伤势');
    const lastBattle = lastMarkers.has('战斗/伤势');
    if (currentTurns.length >= 5 && nextBattle !== lastBattle) return true;

    return false;
};

const 截断句子 = (text: string, maxLen = 80): string => {
    const normalized = 清理空白(text).replace(/\n+/g, ' ');
    if (normalized.length <= maxLen) return normalized;
    return `${normalized.slice(0, maxLen)}...`;
};

const 抽取候选行 = (text: string): string[] => (
    清理空白(text)
        .split(/\n+/)
        .map((line) => line.trim())
        .filter((line) => line.length >= 8)
);

const 过滤关键词行 = (lines: string[], keywords: string[], limit: number): string[] => {
    const result: string[] = [];
    for (const line of lines) {
        if (!文本包含(line, keywords)) continue;
        const item = 截断句子(line, 120);
        if (!result.includes(item)) result.push(item);
        if (result.length >= limit) break;
    }
    return result;
};

const 提取角色名 = (text: string, fallbackName = ''): string[] => {
    const set = new Set<string>();
    if (fallbackName.trim()) set.add(fallbackName.trim());
    const bracketMatches = text.matchAll(/【([^】]{1,16})】/gu);
    for (const match of bracketMatches) {
        const name = match[1]?.trim();
        if (!name) continue;
        if (['判定', '反馈', '态势', '伤害', '消耗', '正文记录', '玩家输入', '短期记忆'].includes(name)) continue;
        set.add(name);
        if (set.size >= 10) break;
    }
    return Array.from(set);
};

export const 构建小说导出事实锁 = (
    turns: 小说导出源回合结构[],
    options?: { characterName?: string }
): 小说导出事实锁结构 => {
    const combined = turns.map((turn) => [
        turn.gameTime ? `时间：${turn.gameTime}` : '',
        turn.playerInput ? `玩家：${turn.playerInput}` : '',
        turn.assistantText,
        turn.shortTerm ? `记忆：${turn.shortTerm}` : ''
    ].filter(Boolean).join('\n')).join('\n\n');
    const lines = 抽取候选行(combined);
    const locations = turns
        .map((turn) => [turn.gameTime, 提取地点线索(turn.assistantText)].filter(Boolean).join(' · '))
        .filter(Boolean);

    return {
        keyEvents: [
            ...过滤关键词行(lines, ['来到', '进入', '发现', '决定', '拒绝', '答应', '开始', '结束', '发生', '出现'], 6),
            ...turns.flatMap((turn) => turn.shortTerm ? [截断句子(turn.shortTerm, 140)] : []).slice(0, 3)
        ].filter(Boolean).slice(0, 8),
        characters: 提取角色名(combined, options?.characterName).slice(0, 12),
        relationships: 过滤关键词行(lines, ['喜欢', '厌恶', '信任', '怀疑', '亲近', '疏离', '关系', '师', '友', '敌'], 6),
        promisesAndDialogues: 过滤关键词行(lines, ['约定', '承诺', '答应', '誓', '说', '问', '告诉', '隐瞒'], 6),
        combatAndResources: 过滤关键词行(lines, ['战', '杀', '伤', '血', '剑', '刀', '拳', '掌', '获得', '失去', '银', '金', '丹', '药', '秘籍', '功法'], 6),
        locationsAndTimeline: [
            ...locations,
            ...turns.map((turn) => turn.gameTime).filter(Boolean)
        ].filter((item, index, arr) => arr.indexOf(item) === index).slice(0, 8),
        unresolvedHooks: 过滤关键词行(lines, ['秘密', '线索', '尚未', '仍未', '以后', '将来', '怀疑', '暗中', '未解'], 6)
    };
};

const 构建片段源文本 = (turns: 小说导出源回合结构[]): string => (
    turns.map((turn) => [
        `### 回合 ${turn.turnIndex + 1}${turn.gameTime ? ` · ${turn.gameTime}` : ''}`,
        turn.playerInput ? `玩家输入：\n${turn.playerInput}` : '',
        turn.assistantText ? `正文记录：\n${turn.assistantText}` : '',
        turn.shortTerm ? `短期记忆：\n${turn.shortTerm}` : ''
    ].filter(Boolean).join('\n\n')).join('\n\n')
);

export const 构建小说导出片段 = (
    sourceTurns: 小说导出源回合结构[],
    options?: { defaultStyle?: 小说导出风格类型; characterName?: string }
): 小说导出片段结构[] => {
    const segments: 小说导出片段结构[] = [];
    const targetSize = 8;
    let current: 小说导出源回合结构[] = [];

    const flush = () => {
        if (current.length <= 0) return;
        const order = segments.length + 1;
        const start = current[0].turnIndex;
        const end = current[current.length - 1].turnIndex;
        const titleTime = current[0].gameTime || current[current.length - 1].gameTime || '';
        const firstLine = current.find((turn) => turn.shortTerm || turn.assistantText);
        const titleHint = firstLine?.shortTerm || firstLine?.assistantText || '';
        segments.push({
            id: 生成小说导出ID('novel_export_segment'),
            order,
            title: `第${order}段${titleTime ? ` · ${titleTime}` : ''}${titleHint ? ` · ${截断句子(titleHint, 24)}` : ''}`,
            sourceTurnStart: start,
            sourceTurnEnd: end,
            status: 'raw',
            style: options?.defaultStyle || 'delicate_novel',
            sourceText: 构建片段源文本(current),
            factLock: 构建小说导出事实锁(current, { characterName: options?.characterName }),
            draftText: '',
            polishedText: '',
            updatedAt: Date.now()
        });
        current = [];
    };

    sourceTurns.forEach((turn) => {
        if (是否应切分片段(current, turn, targetSize)) {
            flush();
        }
        current.push(turn);
    });
    flush();

    return segments;
};

const 构建位置摘要 = (value: string): string => value
    .split(/\s*[-/|·]\s*/u)
    .map((item) => item.trim())
    .filter(Boolean)
    .join(' · ');

export const 创建小说导出项目 = (params: 小说导出创建项目参数) => {
    const sourceTurns = 规范化小说导出源回合((params.history || []) as 聊天记录结构[]);
    const defaultStyle = 读取小说导出风格(params.defaultStyle);
    const titleBase = params.title?.trim()
        || `${params.characterName || '游玩存档'}小说导出`;
    const segments = 构建小说导出片段(sourceTurns, {
        defaultStyle,
        characterName: params.characterName
    });
    return {
        id: 生成小说导出ID('novel_export_project'),
        title: titleBase,
        sourceSaveTitle: params.sourceSaveTitle?.trim() || titleBase,
        sourceCreatedAt: Date.now(),
        updatedAt: Date.now(),
        schemaVersion: 小说导出项目版本,
        defaultStyle,
        customStylePrompt: params.customStylePrompt || '',
        narrationPerson: 'third_person' as const,
        sourceTurns,
        segments,
        tasks: [],
        exportHistory: [],
        sourceSummary: {
            characterName: params.characterName || '',
            location: 构建位置摘要(params.location || ''),
            gameTime: params.gameTime || sourceTurns[sourceTurns.length - 1]?.gameTime || '',
            historyCount: Array.isArray(params.history) ? params.history.length : 0
        }
    };
};

