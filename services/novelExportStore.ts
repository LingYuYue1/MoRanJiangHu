import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type {
    小说导出事实锁结构,
    小说导出片段状态类型,
    小说导出片段结构,
    小说导出目标层类型,
    小说导出项目结构,
    小说导出任务结构,
    小说导出任务状态类型,
    小说导出任务阶段类型,
    小说导出源回合结构,
    小说导出风格类型
} from '../types';
import * as dbService from './dbService';
import { 设置键 } from '../utils/settingsSchema';

export const 小说导出项目版本 = 1;

const 小说导出分享格式标识 = 'wuxia-novel-export-workbench-zip';
const 小说导出分享版本 = 1;
const 清单文件 = 'manifest.json';
const 项目文件 = 'project.json';
const 原始记录文件 = 'raw-records.md';
const 草稿文件 = 'draft.md';
const 润色文件 = 'polished.md';

const 生成ID = (prefix: string): string => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

const 读取文本 = (value: unknown): string => (typeof value === 'string' ? value : '');

const 读取数字 = (value: unknown, fallback: number): number => {
    const num = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(num) ? num : fallback;
};

const 标准化文本数组 = (value: unknown): string[] => (
    Array.isArray(value)
        ? value.map((item) => 读取文本(item).trim()).filter(Boolean)
        : []
);

const 深拷贝 = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export const 生成小说导出ID = 生成ID;

export const 读取小说导出风格 = (value: unknown): 小说导出风格类型 => {
    switch (value) {
        case 'wuxia_web':
        case 'delicate_novel':
        case 'light_novel':
        case 'ensemble':
        case 'custom':
            return value;
        default:
            return 'delicate_novel';
    }
};

const 标准化片段状态 = (value: unknown): 小说导出片段状态类型 => {
    switch (value) {
        case 'drafting':
        case 'drafted':
        case 'polishing':
        case 'polished':
        case 'failed':
        case 'raw':
            return value;
        default:
            return 'raw';
    }
};

const 标准化任务状态 = (value: unknown): 小说导出任务状态类型 => {
    switch (value) {
        case 'queued':
        case 'running':
        case 'paused':
        case 'completed':
        case 'failed':
        case 'cancelled':
        case 'idle':
            return value;
        default:
            return 'idle';
    }
};

const 标准化任务阶段 = (value: unknown): 小说导出任务阶段类型 => {
    switch (value) {
        case 'drafting':
        case 'polishing':
        case 'exporting':
        case 'completed':
        case 'failed':
        case 'idle':
            return value;
        default:
            return 'idle';
    }
};

const 标准化事实锁 = (raw: any): 小说导出事实锁结构 => ({
    keyEvents: 标准化文本数组(raw?.keyEvents),
    characters: 标准化文本数组(raw?.characters),
    relationships: 标准化文本数组(raw?.relationships),
    promisesAndDialogues: 标准化文本数组(raw?.promisesAndDialogues),
    combatAndResources: 标准化文本数组(raw?.combatAndResources),
    locationsAndTimeline: 标准化文本数组(raw?.locationsAndTimeline),
    unresolvedHooks: 标准化文本数组(raw?.unresolvedHooks)
});

export const 构建空事实锁 = (): 小说导出事实锁结构 => ({
    keyEvents: [],
    characters: [],
    relationships: [],
    promisesAndDialogues: [],
    combatAndResources: [],
    locationsAndTimeline: [],
    unresolvedHooks: []
});

const 标准化源回合 = (raw: any, index: number): 小说导出源回合结构 => ({
    turnIndex: Math.max(0, Math.floor(读取数字(raw?.turnIndex, index))),
    gameTime: 读取文本(raw?.gameTime).trim(),
    timestamp: Math.max(0, Math.floor(读取数字(raw?.timestamp, Date.now()))),
    playerInput: 读取文本(raw?.playerInput),
    assistantLogs: Array.isArray(raw?.assistantLogs)
        ? raw.assistantLogs.map((log: any) => ({
            sender: 读取文本(log?.sender).trim(),
            text: 读取文本(log?.text)
        })).filter((log: any) => log.sender || log.text)
        : [],
    assistantText: 读取文本(raw?.assistantText),
    shortTerm: 读取文本(raw?.shortTerm),
    rawMessageIndexes: Array.isArray(raw?.rawMessageIndexes)
        ? raw.rawMessageIndexes.map((item: unknown) => Math.floor(读取数字(item, -1))).filter((item: number) => item >= 0)
        : [],
    importantMarkers: 标准化文本数组(raw?.importantMarkers)
});

export const 规范化小说导出片段 = (raw: any, index = 0): 小说导出片段结构 => {
    const now = Date.now();
    const order = Math.max(1, Math.floor(读取数字(raw?.order, index + 1)));
    return {
        id: 读取文本(raw?.id).trim() || 生成ID('novel_export_segment'),
        order,
        title: 读取文本(raw?.title).trim() || `片段 ${order}`,
        sourceTurnStart: Math.max(0, Math.floor(读取数字(raw?.sourceTurnStart, 0))),
        sourceTurnEnd: Math.max(0, Math.floor(读取数字(raw?.sourceTurnEnd, raw?.sourceTurnStart ?? 0))),
        status: 标准化片段状态(raw?.status),
        style: 读取小说导出风格(raw?.style),
        sourceText: 读取文本(raw?.sourceText),
        factLock: 标准化事实锁(raw?.factLock),
        draftText: 读取文本(raw?.draftText),
        polishedText: 读取文本(raw?.polishedText),
        lastError: 读取文本(raw?.lastError),
        updatedAt: Math.floor(读取数字(raw?.updatedAt, now))
    };
};

const 规范化小说导出任务 = (raw: any, projectId: string): 小说导出任务结构 => {
    const now = Date.now();
    const totalSegments = Math.max(0, Math.floor(读取数字(raw?.progress?.totalSegments, 0)));
    const completedSegments = Math.max(0, Math.floor(读取数字(raw?.progress?.completedSegments, 0)));
    const failedSegments = Math.max(0, Math.floor(读取数字(raw?.progress?.failedSegments, 0)));
    return {
        id: 读取文本(raw?.id).trim() || 生成ID('novel_export_task'),
        projectId: 读取文本(raw?.projectId).trim() || projectId,
        name: 读取文本(raw?.name).trim() || '小说导出任务',
        status: 标准化任务状态(raw?.status),
        stage: 标准化任务阶段(raw?.stage),
        targetLayer: raw?.targetLayer === 'polished' ? 'polished' : 'draft',
        cursor: Math.max(0, Math.floor(读取数字(raw?.cursor, 0))),
        completedSegmentIds: 标准化文本数组(raw?.completedSegmentIds),
        failedSegmentIds: 标准化文本数组(raw?.failedSegmentIds),
        recentLogs: 标准化文本数组(raw?.recentLogs).slice(-80),
        lastError: 读取文本(raw?.lastError),
        progress: {
            totalSegments,
            completedSegments,
            failedSegments,
            cursor: Math.max(0, Math.floor(读取数字(raw?.progress?.cursor, raw?.cursor ?? 0))),
            percent: totalSegments > 0
                ? Math.max(0, Math.min(100, Math.round((completedSegments / totalSegments) * 100)))
                : Math.max(0, Math.min(100, Math.floor(读取数字(raw?.progress?.percent, 0))))
        },
        createdAt: Math.floor(读取数字(raw?.createdAt, now)),
        updatedAt: Math.floor(读取数字(raw?.updatedAt, now)),
        lastRunAt: raw?.lastRunAt ? Math.floor(读取数字(raw?.lastRunAt, now)) : undefined,
        completedAt: raw?.completedAt ? Math.floor(读取数字(raw?.completedAt, now)) : undefined
    };
};

export const 规范化小说导出项目 = (raw: any): 小说导出项目结构 => {
    const now = Date.now();
    const id = 读取文本(raw?.id).trim() || 生成ID('novel_export_project');
    const sourceTurns = Array.isArray(raw?.sourceTurns)
        ? raw.sourceTurns.map((turn: unknown, index: number) => 标准化源回合(turn, index))
        : [];
    const defaultStyle = 读取小说导出风格(raw?.defaultStyle);
    return {
        id,
        title: 读取文本(raw?.title).trim() || '未命名小说导出项目',
        sourceSaveTitle: 读取文本(raw?.sourceSaveTitle).trim() || '当前游玩存档',
        sourceCreatedAt: Math.floor(读取数字(raw?.sourceCreatedAt, now)),
        updatedAt: Math.floor(读取数字(raw?.updatedAt, now)),
        schemaVersion: Math.max(1, Math.floor(读取数字(raw?.schemaVersion, 小说导出项目版本))),
        defaultStyle,
        customStylePrompt: 读取文本(raw?.customStylePrompt),
        narrationPerson: 'third_person',
        sourceTurns,
        segments: Array.isArray(raw?.segments)
            ? raw.segments.map((segment: unknown, index: number) => ({
                ...规范化小说导出片段(segment, index),
                style: 读取小说导出风格((segment as any)?.style || defaultStyle)
            }))
            : [],
        tasks: Array.isArray(raw?.tasks)
            ? raw.tasks.map((task: unknown) => 规范化小说导出任务(task, id))
            : [],
        exportHistory: Array.isArray(raw?.exportHistory)
            ? raw.exportHistory.map((item: any) => ({
                type: item?.type === 'draft' || item?.type === 'polished' || item?.type === 'zip' ? item.type : 'raw',
                filename: 读取文本(item?.filename).trim(),
                exportedAt: Math.floor(读取数字(item?.exportedAt, now))
            })).filter((item: any) => item.filename)
            : [],
        sourceSummary: {
            characterName: 读取文本(raw?.sourceSummary?.characterName).trim(),
            location: 读取文本(raw?.sourceSummary?.location).trim(),
            gameTime: 读取文本(raw?.sourceSummary?.gameTime).trim(),
            historyCount: Math.max(0, Math.floor(读取数字(raw?.sourceSummary?.historyCount, sourceTurns.length)))
        }
    };
};

export const 读取小说导出项目列表 = async (): Promise<小说导出项目结构[]> => {
    const raw = await dbService.读取设置(设置键.小说导出项目);
    if (!Array.isArray(raw)) return [];
    return raw.map((item) => 规范化小说导出项目(item))
        .sort((a, b) => b.updatedAt - a.updatedAt);
};

export const 保存小说导出项目列表 = async (projects: 小说导出项目结构[]): Promise<void> => {
    const list = (Array.isArray(projects) ? projects : []).map((item) => 规范化小说导出项目(item));
    await dbService.保存设置(设置键.小说导出项目, list);
};

export const 保存小说导出项目 = async (project: 小说导出项目结构): Promise<小说导出项目结构[]> => {
    const normalized = 规范化小说导出项目({ ...project, updatedAt: Date.now() });
    const list = await 读取小说导出项目列表();
    const existingIndex = list.findIndex((item) => item.id === normalized.id);
    const nextList = existingIndex >= 0
        ? list.map((item) => (item.id === normalized.id ? normalized : item))
        : [normalized, ...list];
    await 保存小说导出项目列表(nextList);
    return nextList;
};

export const 删除小说导出项目 = async (projectId: string): Promise<小说导出项目结构[]> => {
    const list = await 读取小说导出项目列表();
    const nextList = list.filter((item) => item.id !== projectId);
    await 保存小说导出项目列表(nextList);
    return nextList;
};

export const 安全小说导出文件名 = (value: string, fallback = 'novel-export'): string => {
    const normalized = (value || '').trim()
        .replace(/[\\/:*?"<>|]/g, '_')
        .replace(/\s+/g, '_')
        .replace(/_+/g, '_')
        .slice(0, 80)
        .replace(/^_+|_+$/g, '');
    return normalized || fallback;
};

const 格式化事实锁 = (factLock: 小说导出事实锁结构): string => {
    const sections: Array<[string, string[]]> = [
        ['关键事件', factLock.keyEvents],
        ['角色与身份', factLock.characters],
        ['关系状态', factLock.relationships],
        ['承诺与重要对白', factLock.promisesAndDialogues],
        ['战斗、伤势、资源与物品', factLock.combatAndResources],
        ['地点与时间顺序', factLock.locationsAndTimeline],
        ['未结线索', factLock.unresolvedHooks]
    ];
    return sections
        .map(([title, items]) => [`### ${title}`, ...(items.length > 0 ? items.map((item) => `- ${item}`) : ['- 无'])].join('\n'))
        .join('\n\n');
};

const 构建源记录Markdown = (project: 小说导出项目结构): string => {
    const lines: string[] = [
        `# ${project.title} 原始游玩记录`,
        '',
        `- 来源存档：${project.sourceSaveTitle}`,
        `- 主角：${project.sourceSummary.characterName || '未记录'}`,
        `- 当前地点：${project.sourceSummary.location || '未记录'}`,
        `- 当前时间：${project.sourceSummary.gameTime || '未记录'}`,
        `- 源回合数：${project.sourceTurns.length}`,
        ''
    ];

    project.sourceTurns.forEach((turn) => {
        lines.push(`## 回合 ${turn.turnIndex + 1}${turn.gameTime ? ` · ${turn.gameTime}` : ''}`);
        if (turn.playerInput.trim()) {
            lines.push('', '### 玩家输入', turn.playerInput.trim());
        }
        if (turn.assistantText.trim()) {
            lines.push('', '### 正文记录', turn.assistantText.trim());
        }
        if (turn.shortTerm.trim()) {
            lines.push('', '### 短期记忆', turn.shortTerm.trim());
        }
        if (turn.importantMarkers.length > 0) {
            lines.push('', '### 自动标记', ...turn.importantMarkers.map((item) => `- ${item}`));
        }
        lines.push('');
    });

    return lines.join('\n').replace(/\n{4,}/g, '\n\n\n').trim() + '\n';
};

const 构建片段Markdown = (project: 小说导出项目结构, target: Exclude<小说导出目标层类型, 'raw'>): string => {
    const label = target === 'draft' ? '草稿' : '润色正文';
    const lines: string[] = [
        `# ${project.title} ${label}`,
        '',
        `- 来源存档：${project.sourceSaveTitle}`,
        `- 风格：${project.defaultStyle}`,
        `- 人称：第三人称`,
        ''
    ];

    project.segments
        .slice()
        .sort((a, b) => a.order - b.order)
        .forEach((segment) => {
            const content = target === 'draft' ? segment.draftText : (segment.polishedText || segment.draftText);
            lines.push(`## ${segment.title}`);
            lines.push('');
            if (content.trim()) {
                lines.push(content.trim());
            } else {
                lines.push('> 该片段尚未生成。');
            }
            lines.push('');
        });

    return lines.join('\n').replace(/\n{4,}/g, '\n\n\n').trim() + '\n';
};

export const 构建小说导出Markdown = (project: 小说导出项目结构, target: 小说导出目标层类型): string => {
    if (target === 'raw') return 构建源记录Markdown(project);
    return 构建片段Markdown(project, target);
};

const 构建源记录Text = (project: 小说导出项目结构): string => {
    const lines: string[] = [
        `${project.title} 原始游玩记录`,
        '',
        `来源存档：${project.sourceSaveTitle}`,
        `主角：${project.sourceSummary.characterName || '未记录'}`,
        `当前地点：${project.sourceSummary.location || '未记录'}`,
        `当前时间：${project.sourceSummary.gameTime || '未记录'}`,
        `源回合数：${project.sourceTurns.length}`,
        ''
    ];

    project.sourceTurns.forEach((turn) => {
        lines.push(`回合 ${turn.turnIndex + 1}${turn.gameTime ? ` · ${turn.gameTime}` : ''}`);
        if (turn.playerInput.trim()) {
            lines.push('', '玩家输入', turn.playerInput.trim());
        }
        if (turn.assistantText.trim()) {
            lines.push('', '正文记录', turn.assistantText.trim());
        }
        if (turn.shortTerm.trim()) {
            lines.push('', '短期记忆', turn.shortTerm.trim());
        }
        if (turn.importantMarkers.length > 0) {
            lines.push('', '自动标记', ...turn.importantMarkers);
        }
        lines.push('', '------------------------------', '');
    });

    return lines.join('\n').replace(/\n{4,}/g, '\n\n\n').trim() + '\n';
};

const 构建片段Text = (project: 小说导出项目结构, target: Exclude<小说导出目标层类型, 'raw'>): string => {
    const label = target === 'draft' ? '草稿' : '润色正文';
    const lines: string[] = [
        `${project.title} ${label}`,
        '',
        `来源存档：${project.sourceSaveTitle}`,
        `人称：第三人称`,
        ''
    ];

    project.segments
        .slice()
        .sort((a, b) => a.order - b.order)
        .forEach((segment) => {
            const content = target === 'draft' ? segment.draftText : (segment.polishedText || segment.draftText);
            lines.push(segment.title, '');
            lines.push(content.trim() || '该片段尚未生成。');
            lines.push('');
        });

    return lines.join('\n').replace(/\n{4,}/g, '\n\n\n').trim() + '\n';
};

export const 构建小说导出Text = (project: 小说导出项目结构, target: 小说导出目标层类型): string => {
    if (target === 'raw') return 构建源记录Text(project);
    return 构建片段Text(project, target);
};

export const 构建片段校对Markdown = (segment: 小说导出片段结构): string => [
    `# ${segment.title}`,
    '',
    `- 源回合：${segment.sourceTurnStart + 1} - ${segment.sourceTurnEnd + 1}`,
    `- 状态：${segment.status}`,
    `- 风格：${segment.style}`,
    '',
    '## 事实锁',
    '',
    格式化事实锁(segment.factLock),
    '',
    '## 源记录',
    '',
    segment.sourceText || '无',
    '',
    '## 草稿',
    '',
    segment.draftText || '未生成',
    '',
    '## 润色正文',
    '',
    segment.polishedText || '未生成'
].join('\n');

export const 导出小说项目MarkdownBlob = (
    project: 小说导出项目结构,
    target: 小说导出目标层类型
): Blob => new Blob([构建小说导出Markdown(project, target)], { type: 'text/markdown;charset=utf-8' });

export const 导出小说项目TextBlob = (
    project: 小说导出项目结构,
    target: 小说导出目标层类型
): Blob => new Blob([构建小说导出Text(project, target)], { type: 'text/plain;charset=utf-8' });

export const 导出小说导出项目ZIP = async (project: 小说导出项目结构): Promise<Blob> => {
    const exportedAt = new Date().toISOString();
    const normalized = 规范化小说导出项目(project);
    const manifest = {
        format: 小说导出分享格式标识,
        version: 小说导出分享版本,
        exportedAt,
        projectFile: 项目文件,
        rawFile: 原始记录文件,
        draftFile: 草稿文件,
        polishedFile: 润色文件
    };
    const files: Record<string, Uint8Array> = {
        [清单文件]: strToU8(JSON.stringify(manifest, null, 2)),
        [项目文件]: strToU8(JSON.stringify(normalized, null, 2)),
        [原始记录文件]: strToU8(构建小说导出Markdown(normalized, 'raw')),
        [草稿文件]: strToU8(构建小说导出Markdown(normalized, 'draft')),
        [润色文件]: strToU8(构建小说导出Markdown(normalized, 'polished'))
    };
    return new Blob([zipSync(files)], { type: 'application/zip' });
};

export const 导入小说导出项目ZIP = async (file: Blob): Promise<小说导出项目结构> => {
    const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
    const manifestEntry = entries[清单文件];
    if (!manifestEntry) {
        throw new Error('导入失败：ZIP 包内缺少 manifest.json。');
    }

    let manifest: any;
    try {
        manifest = JSON.parse(strFromU8(manifestEntry));
    } catch (error: any) {
        throw new Error(`导入失败：manifest 解析失败：${error?.message || '格式错误'}`);
    }

    if (manifest?.format !== 小说导出分享格式标识) {
        throw new Error(`导入失败：不支持的项目包类型“${读取文本(manifest?.format) || '未知类型'}”。`);
    }
    if (Math.max(1, Math.floor(读取数字(manifest?.version, 1))) > 小说导出分享版本) {
        throw new Error(`导入失败：分享包版本 ${manifest.version} 高于当前支持版本 ${小说导出分享版本}。`);
    }

    const projectEntry = entries[manifest.projectFile || 项目文件];
    if (!projectEntry) {
        throw new Error('导入失败：ZIP 包内缺少 project.json。');
    }

    let parsed: any;
    try {
        parsed = JSON.parse(strFromU8(projectEntry));
    } catch (error: any) {
        throw new Error(`导入失败：project.json 解析失败：${error?.message || '格式错误'}`);
    }

    const sourceProject = 规范化小说导出项目(parsed);
    const nextId = 生成ID('novel_export_project');
    const segmentIdMap = new Map<string, string>();
    const nextSegments = sourceProject.segments.map((segment) => {
        const nextSegmentId = 生成ID('novel_export_segment');
        segmentIdMap.set(segment.id, nextSegmentId);
        return {
            ...segment,
            id: nextSegmentId,
            updatedAt: Date.now()
        };
    });
    const nextProject = 规范化小说导出项目({
        ...sourceProject,
        id: nextId,
        title: `${sourceProject.title}（导入）`,
        sourceCreatedAt: Date.now(),
        updatedAt: Date.now(),
        segments: nextSegments,
        tasks: [],
        exportHistory: []
    });

    const list = await 读取小说导出项目列表();
    await 保存小说导出项目列表([nextProject, ...list]);
    return nextProject;
};

export const 记录小说导出历史 = async (
    project: 小说导出项目结构,
    type: 小说导出目标层类型 | 'zip',
    filename: string
): Promise<小说导出项目结构> => {
    const nextProject = 规范化小说导出项目({
        ...project,
        exportHistory: [
            {
                type,
                filename,
                exportedAt: Date.now()
            },
            ...(project.exportHistory || [])
        ].slice(0, 40),
        updatedAt: Date.now()
    });
    await 保存小说导出项目(nextProject);
    return nextProject;
};

export const 克隆小说导出项目 = (project: 小说导出项目结构): 小说导出项目结构 => 深拷贝(project);
