export type 小说导出风格类型 = 'wuxia_web' | 'delicate_novel' | 'light_novel' | 'ensemble' | 'custom';

export type 小说导出人称类型 = 'third_person';

export type 小说导出片段状态类型 = 'raw' | 'drafting' | 'drafted' | 'polishing' | 'polished' | 'failed';

export type 小说导出任务状态类型 = 'idle' | 'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';

export type 小说导出任务阶段类型 = 'idle' | 'drafting' | 'polishing' | 'exporting' | 'completed' | 'failed';

export type 小说导出目标层类型 = 'raw' | 'draft' | 'polished';

export interface 小说导出日志结构 {
    sender: string;
    text: string;
}

export interface 小说导出源回合结构 {
    turnIndex: number;
    gameTime: string;
    timestamp: number;
    playerInput: string;
    assistantLogs: 小说导出日志结构[];
    assistantText: string;
    shortTerm: string;
    rawMessageIndexes: number[];
    importantMarkers: string[];
}

export interface 小说导出事实锁结构 {
    keyEvents: string[];
    characters: string[];
    relationships: string[];
    promisesAndDialogues: string[];
    combatAndResources: string[];
    locationsAndTimeline: string[];
    unresolvedHooks: string[];
}

export interface 小说导出片段结构 {
    id: string;
    order: number;
    title: string;
    sourceTurnStart: number;
    sourceTurnEnd: number;
    status: 小说导出片段状态类型;
    style: 小说导出风格类型;
    sourceText: string;
    factLock: 小说导出事实锁结构;
    draftText: string;
    polishedText: string;
    lastError?: string;
    updatedAt: number;
}

export interface 小说导出任务进度结构 {
    totalSegments: number;
    completedSegments: number;
    failedSegments: number;
    cursor: number;
    percent: number;
}

export interface 小说导出任务结构 {
    id: string;
    projectId: string;
    name: string;
    status: 小说导出任务状态类型;
    stage: 小说导出任务阶段类型;
    targetLayer: Exclude<小说导出目标层类型, 'raw'>;
    cursor: number;
    completedSegmentIds: string[];
    failedSegmentIds: string[];
    recentLogs: string[];
    lastError?: string;
    progress: 小说导出任务进度结构;
    createdAt: number;
    updatedAt: number;
    lastRunAt?: number;
    completedAt?: number;
}

export interface 小说导出记录结构 {
    type: 小说导出目标层类型 | 'zip';
    filename: string;
    exportedAt: number;
}

export interface 小说导出项目结构 {
    id: string;
    title: string;
    sourceSaveTitle: string;
    sourceCreatedAt: number;
    updatedAt: number;
    schemaVersion: number;
    defaultStyle: 小说导出风格类型;
    customStylePrompt: string;
    narrationPerson: 小说导出人称类型;
    sourceTurns: 小说导出源回合结构[];
    segments: 小说导出片段结构[];
    tasks: 小说导出任务结构[];
    exportHistory: 小说导出记录结构[];
    sourceSummary: {
        characterName: string;
        location: string;
        gameTime: string;
        historyCount: number;
    };
}

export interface 小说导出创建项目参数 {
    title?: string;
    sourceSaveTitle?: string;
    characterName?: string;
    location?: string;
    gameTime?: string;
    history: any[];
    defaultStyle?: 小说导出风格类型;
    customStylePrompt?: string;
}

export const 小说导出风格选项: Array<{ value: 小说导出风格类型; label: string; description: string }> = [
    {
        value: 'wuxia_web',
        label: '武侠网文',
        description: '节奏更利落，冲突、转折和江湖行动更清楚。'
    },
    {
        value: 'delicate_novel',
        label: '细腻小说',
        description: '更重情绪、氛围、动作细节和关系变化。'
    },
    {
        value: 'light_novel',
        label: '轻小说',
        description: '对白自然轻快，适合日常互动和长酒馆对话。'
    },
    {
        value: 'ensemble',
        label: '群像叙事',
        description: '更强调多人物、多势力和暗线并行。'
    },
    {
        value: 'custom',
        label: '自定义',
        description: '使用项目里的自定义风格提示。'
    }
];
