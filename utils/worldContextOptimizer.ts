type 世界上下文模式 = 'story' | 'world_evolution';

type 世界上下文限制 = {
    已结算事件上限: number;
    江湖史册上限: number;
};

const 模式限制映射: Record<世界上下文模式, 世界上下文限制> = {
    story: {
        已结算事件上限: 15,
        江湖史册上限: 25
    },
    world_evolution: {
        已结算事件上限: 20,
        江湖史册上限: 40
    }
};

const 取数组 = (value: unknown): any[] => (Array.isArray(value) ? value : []);

const 取文本 = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const 加入关键词 = (target: Set<string>, value: unknown) => {
    if (typeof value === 'string') {
        const text = value.trim();
        if (text.length >= 2) target.add(text);
        return;
    }
    if (Array.isArray(value)) {
        value.forEach((item) => 加入关键词(target, item));
    }
};

const 收集当前世界关键词 = (world: any, env?: any): Set<string> => {
    const keywords = new Set<string>();
    ['大地点', '中地点', '小地点', '具体地点'].forEach((key) => 加入关键词(keywords, env?.[key]));

    取数组(world?.活跃NPC列表).forEach((npc) => {
        加入关键词(keywords, npc?.姓名);
        加入关键词(keywords, npc?.所属势力);
        加入关键词(keywords, npc?.当前位置);
    });

    [...取数组(world?.进行中事件), ...取数组(world?.待执行事件)].forEach((event) => {
        加入关键词(keywords, event?.事件名);
        加入关键词(keywords, event?.标题);
        加入关键词(keywords, event?.关联人物);
        加入关键词(keywords, event?.关联势力);
        加入关键词(keywords, event?.关联地点);
    });

    return keywords;
};

const 条目文本 = (item: unknown): string => {
    if (!item || typeof item !== 'object') return '';
    return JSON.stringify(item);
};

const 条目是否重大 = (item: any): boolean => item?.是否重大事件 === true || item?.是否进入史册 === true;

const 相关性分数 = (item: any, index: number, total: number, keywords: Set<string>): number => {
    const text = 条目文本(item);
    let score = 0;

    keywords.forEach((keyword) => {
        if (!keyword) return;
        if (text.includes(keyword)) score += 4;
    });

    if (条目是否重大(item)) score += 6;

    const recencyRank = total - index;
    if (recencyRank <= 10) score += 5;
    else if (recencyRank <= 25) score += 3;
    else if (recencyRank <= 50) score += 1;

    return score;
};

const 选取相关条目 = (items: any[], limit: number, keywords: Set<string>): any[] => {
    if (limit <= 0) return [];
    if (items.length <= limit) return items;

    return items
        .map((item, index) => ({
            item,
            index,
            score: 相关性分数(item, index, items.length, keywords)
        }))
        .sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            return b.index - a.index;
        })
        .slice(0, limit)
        .sort((a, b) => a.index - b.index)
        .map((entry) => entry.item);
};

const 取最近条目 = (items: any[], limit: number): any[] => {
    if (limit <= 0) return [];
    return items.slice(Math.max(0, items.length - limit));
};

export const 构建世界注入视图 = (
    worldLike: any,
    options?: {
        mode?: 世界上下文模式;
        envData?: any;
    }
) => {
    const world = worldLike && typeof worldLike === 'object' ? worldLike : {};
    const mode = options?.mode || 'story';
    const limits = 模式限制映射[mode] || 模式限制映射.story;
    const keywords = 收集当前世界关键词(world, options?.envData);

    return {
        ...world,
        已结算事件: 取最近条目(取数组(world?.已结算事件), limits.已结算事件上限),
        江湖史册: 选取相关条目(取数组(world?.江湖史册), limits.江湖史册上限, keywords)
    };
};

export const 生成世界注入统计 = (worldLike: any, viewLike: any) => {
    const world = worldLike && typeof worldLike === 'object' ? worldLike : {};
    const view = viewLike && typeof viewLike === 'object' ? viewLike : {};
    return {
        已结算事件: `${取数组(view?.已结算事件).length}/${取数组(world?.已结算事件).length}`,
        江湖史册: `${取数组(view?.江湖史册).length}/${取数组(world?.江湖史册).length}`
    };
};
