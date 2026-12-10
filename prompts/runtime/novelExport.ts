import type { 小说导出事实锁结构, 小说导出片段结构, 小说导出风格类型 } from '../../types';
import { 小说导出风格选项 } from '../../types';

const 风格提示: Record<小说导出风格类型, string> = {
    wuxia_web: [
        '武侠网文：节奏清楚，段落推进利落。',
        '突出冲突、选择、行动后果和江湖气。',
        '战斗与对峙要有动作调度、胜负落点和代价。'
    ].join('\n'),
    delicate_novel: [
        '细腻小说：重视人物感受、气氛、身体语言和关系变化。',
        '长对话要有停顿、视线、动作和环境回响。',
        '不要把含蓄关系直接升级成确定恋情，除非源记录已明确成立。'
    ].join('\n'),
    light_novel: [
        '轻小说：对白自然，叙述轻快但不滑向吐槽堆砌。',
        '适合酒馆闲谈、同行日常、轻松互动和人物性格展示。',
        '保留关键事实，普通对白可改得更顺口。'
    ].join('\n'),
    ensemble: [
        '群像叙事：清楚处理多人物、多势力、多地点和暗线。',
        '强调谁知道什么、谁还不知道、不同角色的行动位置。',
        '不要把读者视角信息偷渡成角色已知事实。'
    ].join('\n'),
    custom: '自定义风格：以用户提供的自定义风格提示为准，但不得违反事实锁与第三人称要求。'
};

export const 获取小说导出风格标签 = (style: 小说导出风格类型): string => (
    小说导出风格选项.find((item) => item.value === style)?.label || '细腻小说'
);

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
        .map(([title, items]) => [
            `【${title}】`,
            ...(items.length > 0 ? items.map((item) => `- ${item}`) : ['- 无'])
        ].join('\n'))
        .join('\n\n');
};

const 构建共同规则 = (params: {
    style: 小说导出风格类型;
    customStylePrompt?: string;
}): string => [
    '你是 WuXia 项目的“游玩记录小说化整理者”。',
    '任务是把玩家的长存档片段整理成可长期反复润色的小说正文。',
    '',
    '硬性边界：',
    '- 必须使用第三人称叙事，不得改成第一人称。',
    '- 不得改名，不得合并角色，不得改变人物关系状态。',
    '- 不得改变谁知道秘密、谁不知道秘密。',
    '- 不得改变战斗胜负、伤势、资源、物品、功法、金钱结果。',
    '- 不得改变地点顺序、时间顺序和事件因果。',
    '- 不得把暧昧、猜测、误会升级成已确认事实。',
    '- 不得新增源记录之外的离屏剧情作为事实。',
    '- 普通对白可以重写得更像小说，但关键承诺、威胁、秘密、关系确认、战斗结果必须保持原意。',
    '',
    '允许的小说化处理：',
    '- 整理段落、场景转场和叙述节奏。',
    '- 压缩重复低价值口水话。',
    '- 增加不改变事实的动作、视线、停顿、感官和环境衔接。',
    '- 让对白更自然，让叙述更像小说。',
    '',
    `当前风格：${获取小说导出风格标签(params.style)}`,
    风格提示[params.style],
    params.style === 'custom' && params.customStylePrompt?.trim()
        ? `\n用户自定义风格：\n${params.customStylePrompt.trim()}`
        : ''
].filter(Boolean).join('\n');

export const 构建小说导出草稿消息 = (params: {
    projectTitle: string;
    segment: 小说导出片段结构;
    style: 小说导出风格类型;
    customStylePrompt?: string;
}) => [
    {
        role: 'system' as const,
        content: 构建共同规则({
            style: params.style,
            customStylePrompt: params.customStylePrompt
        })
    },
    {
        role: 'user' as const,
        content: [
            `项目：${params.projectTitle}`,
            `片段：${params.segment.title}`,
            '',
            '请先生成“忠于源记录的小说草稿”。',
            '草稿阶段目标：完整承接细节，保证事实不丢，不追求华丽辞藻。',
            '只输出正文，不要输出标题、解释、清单、代码块或 JSON。',
            '',
            '【事实锁】',
            格式化事实锁(params.segment.factLock),
            '',
            '【源记录】',
            params.segment.sourceText || '无'
        ].join('\n')
    }
];

export const 构建小说导出润色消息 = (params: {
    projectTitle: string;
    segment: 小说导出片段结构;
    style: 小说导出风格类型;
    customStylePrompt?: string;
}) => [
    {
        role: 'system' as const,
        content: 构建共同规则({
            style: params.style,
            customStylePrompt: params.customStylePrompt
        })
    },
    {
        role: 'user' as const,
        content: [
            `项目：${params.projectTitle}`,
            `片段：${params.segment.title}`,
            '',
            '请在草稿基础上润色成更像小说的正文。',
            '润色目标：更自然的段落、更有画面感的动作与环境、更顺畅的对白和节奏。',
            '仍然必须严格遵守事实锁和源记录，不得新增剧情事实。',
            '只输出润色后的正文，不要输出标题、解释、清单、代码块或 JSON。',
            '',
            '【事实锁】',
            格式化事实锁(params.segment.factLock),
            '',
            '【源记录】',
            params.segment.sourceText || '无',
            '',
            '【草稿】',
            params.segment.draftText || '无'
        ].join('\n')
    }
];

