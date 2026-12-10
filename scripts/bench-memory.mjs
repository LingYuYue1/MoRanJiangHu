// 记忆检索基准：复现 memoryRecall.ts 的核心逻辑，测 2000 楼时的耗时与体积
const 格式化回忆名称 = (n) => `【回忆${String(n).padStart(3, '0')}】`;

const 提取检索词 = (raw) => {
  const text = (raw || '').trim().toLowerCase();
  if (!text) return [];
  const terms = new Set();
  (text.match(/[a-z0-9_]+/g) || []).forEach((i) => { if (i.length >= 2) terms.add(i); });
  const hanBlocks = text.match(/[\u4e00-\u9fff]{2,}/g) || [];
  hanBlocks.forEach((block) => {
    terms.add(block);
    if (block.length >= 3) for (let i = 0; i < block.length - 1; i++) terms.add(block.slice(i, i + 2));
    if (block.length >= 4) for (let i = 0; i < block.length - 2; i++) terms.add(block.slice(i, i + 3));
  });
  return Array.from(terms).filter((i) => i.length >= 2);
};

const 计算候选相关度 = (query, queryTerms, candidateText, index, total) => {
  const text = candidateText.toLowerCase();
  if (!text.trim()) return 0;
  let score = 0;
  const nq = query.trim().toLowerCase();
  if (nq && text.includes(nq)) score += 12;
  queryTerms.forEach((term) => {
    if (!term || !text.includes(term)) return;
    score += term.length >= 4 ? 5 : term.length === 3 ? 3 : 1.5;
  });
  const recencyBoost = total > 0 ? ((index + 1) / total) * 3 : 0;
  return score + recencyBoost;
};

const 预筛 = (playerInput, archives, fullCount, options = {}) => {
  const sorted = [...archives].sort((a, b) => (a.回合 || 0) - (b.回合 || 0));
  const fullN = Math.max(1, Math.floor(fullCount || 20));
  const fullStartIndex = Math.max(0, sorted.length - fullN);
  const queryTerms = 提取检索词(playerInput);
  const topK = Math.max(4, Math.floor(options.topK || 24));
  const recentReserve = Math.max(2, Math.floor(options.recentReserve || 6));
  const scored = sorted.map((item, idx) => {
    const name = item.名称 || 格式化回忆名称(item.回合 || idx + 1);
    const summary = (item.概括 || '').trim();
    const raw = (item.原文 || '').trim();
    const searchable = [name, summary, raw].filter(Boolean).join('\n');
    return {
      id: name, 回合: item.回合 || idx + 1, 概括: summary, 原文: raw,
      是否完整原文: idx >= fullStartIndex, 排序值: idx,
      相关度: 计算候选相关度(playerInput, queryTerms, searchable, idx, sorted.length)
    };
  });
  const topScored = [...scored].sort((a, b) => b.相关度 - a.相关度 || b.排序值 - a.排序值).slice(0, topK);
  const recentTail = scored.slice(-recentReserve);
  return Array.from(new Map([...topScored, ...recentTail].sort((a, b) => a.排序值 - b.排序值).map((i) => [i.id, i])).values());
};

const 构建上下文 = (archives, fullCount, candidateIds) => {
  const sorted = [...archives].sort((a, b) => (a.回合 || 0) - (b.回合 || 0));
  const fullN = Math.max(1, Math.floor(fullCount || 20));
  const fullStartIndex = Math.max(0, sorted.length - fullN);
  const set = candidateIds && candidateIds.length ? new Set(candidateIds) : null;
  const head = set ? `【本地预筛可能相关】\n${Array.from(set).join(' | ')}` : '';
  const body = sorted.map((item, idx) => {
    const name = item.名称 || 格式化回忆名称(item.回合 || idx + 1);
    const marker = set?.has(name) ? '\n本地预筛：可能相关' : '';
    if (idx >= fullStartIndex) return `${name}：${marker}\n原文：\n${(item.原文 || '').trim() || '（无原文）'}`;
    return `${name}：${marker}\n短期记忆：${(item.概括 || '').trim() || '（无概括）'}`;
  }).filter(Boolean).join('\n\n');
  return [head, body].filter(Boolean).join('\n\n');
};

// ---- 造数据：2000 楼，原文 1200 字/条，概括 90 字/条 ----
const 造 = (n) => {
  const 填充 = '他站在桥头看着江水东去，心里想着那年冬天在长安城外的那场雪，剑上的血还没干。';
  return Array.from({ length: n }, (_, i) => ({
    名称: 格式化回忆名称(i + 1), 回合: i + 1,
    概括: (填充.repeat(4) + '第' + (i + 1) + '回要点').slice(0, 90),
    原文: (填充.repeat(40) + `第${i + 1}回原文`).slice(0, 1200),
    记录时间: '未知时间', 时间戳: '未知时间'
  }));
};

// 模拟真实玩家输入（含专名 + 指代）
const 查询 = '我想问一下之前在长安城外遇到的那个女剑客，她后来是不是说过要来找我？她还欠我一坛酒。';

for (const n of [200, 800, 2000, 5000]) {
  const archives = 造(n);
  const totalChars = archives.reduce((s, a) => s + a.概括.length + a.原文.length, 0);

  const t0 = performance.now();
  const cands = 预筛(查询, archives, 20, { topK: 24, recentReserve: 6 });
  const t1 = performance.now();

  const ctx = 构建上下文(archives, 20, cands.map((c) => c.id));
  const t2 = performance.now();

  const 估算token = Math.round(ctx.length / 1.6);
  console.log(
    `${String(n).padStart(5)} 楼 | 存档 ${(totalChars / 10000).toFixed(1)} 万字 | ` +
    `预筛 ${(t1 - t0).toFixed(0)}ms | 拼上下文 ${(t2 - t1).toFixed(0)}ms | ` +
    `注入 ${(ctx.length / 10000).toFixed(1)} 万字 ≈ ${估算token} token | 命中候选 ${cands.length}`
  );
}

// 检索质量抽样：2000 楼下，问"女剑客/酒"能否召回
const archives = 造(2000);
// 在第 300 楼埋一条真正的相关内容
archives[299].概括 = '【关键】长安城外遇见女剑客雪见，她说三个月后携酒来寻，欠我一坛女儿红。';
archives[299].原文 = '【关键情节】' + '雪见收剑入鞘，说三个月后带一坛女儿红来找你，算是还那晚的救命之恩。'.repeat(10);
const cands = 预筛('那个女剑客后来是不是说过要来找我？她还欠我一坛酒', archives, 20, { topK: 24 });
const rank = cands.findIndex((c) => c.回合 === 300);
console.log(`\n召回测试：第300楼在候选里排第 ${rank >= 0 ? rank + 1 : '未命中'} 位（共 ${cands.length} 条候选）`);
console.log('候选前三：', cands.slice(0, 3).map((c) => `${c.回合}楼(${c.相关度.toFixed(1)})`).join(', '));
