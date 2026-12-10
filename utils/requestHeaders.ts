/**
 * 请求头装配。
 *
 * 背景：
 * - OpenCode Go 网关自 2026-09-06 起强制要求 `x-opencode-session` 请求头，
 *   值是同一会话内稳定的 UUID，用于把同会话请求路由到同一缓存节点；缺失直接 400。
 * - 部分中转站要求自定义鉴权头（如 x-api-key）或额外标识头。
 *
 * 这里统一把「自定义请求头文本」和「供应商自动补齐头」合并到一处，
 * 避免每个请求点各写一份。
 */

const 会话存储前缀 = 'moran.opencode.session.';

/** 会话 ID 的内存兜底，localStorage 不可用时（隐私模式、Node 环境）仍能保持同源稳定。 */
const 内存会话表 = new Map<string, string>();

const 生成UUID = (): string => {
    const cryptoApi = (globalThis as any)?.crypto;
    if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
        try {
            return String(cryptoApi.randomUUID());
        } catch {
            // 落到下面的兜底实现
        }
    }
    const bytes = new Uint8Array(16);
    if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
        cryptoApi.getRandomValues(bytes);
    } else {
        for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

/**
 * 取该配置对应的 OpenCode 会话 ID。首次调用生成并持久化，之后复用，
 * 这样同一配置的连续请求能命中同一缓存节点，也让 prompt cache 生效。
 */
export const 读取或创建OpenCode会话ID = (seed: string): string => {
    const key = `${会话存储前缀}${seed || 'default'}`;
    try {
        const stored = globalThis.localStorage?.getItem(key);
        if (stored && stored.trim()) return stored.trim();
        const created = 生成UUID();
        globalThis.localStorage?.setItem(key, created);
        return created;
    } catch {
        const cached = 内存会话表.get(key);
        if (cached) return cached;
        const created = 生成UUID();
        内存会话表.set(key, created);
        return created;
    }
};

export const 是否OpenCodeGo地址 = (baseUrlRaw: string): boolean => {
    const baseUrl = (baseUrlRaw || '').toLowerCase();
    if (!baseUrl) return false;
    return baseUrl.includes('opencode.ai');
};

/**
 * 解析「自定义请求头」文本框。
 * 一行一条，形如 `Key: Value`；空行与 `#` 开头的行忽略。
 * 重复的键以后出现的为准。
 */
export const 解析自定义请求头文本 = (text?: string): Record<string, string> => {
    const result: Record<string, string> = {};
    const source = typeof text === 'string' ? text : '';
    if (!source.trim()) return result;

    for (const rawLine of source.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#') || line.startsWith('//')) continue;
        const colonIndex = line.indexOf(':');
        if (colonIndex <= 0) continue;
        const key = line.slice(0, colonIndex).trim();
        const value = line.slice(colonIndex + 1).trim();
        if (!key || !value) continue;
        result[key] = value;
    }
    return result;
};

const 查找同名键 = (headers: Record<string, string>, name: string): string | undefined => {
    const target = name.toLowerCase();
    return Object.keys(headers).find((key) => key.toLowerCase() === target);
};

/** 组装请求头所需的最小字段，方便「只有 baseUrl + key」的场景（如拉模型列表）复用。 */
export type 请求头来源 = {
    id?: string;
    baseUrl?: string;
    apiKey?: string;
    自定义请求头?: string;
};

/**
 * 组装最终请求头。顺序：基础头 → 自定义头（可覆盖）→ 供应商必需头（仅在缺失时补）。
 *
 * 补供应商头默认开启，只给对话请求用。拉取模型列表这类 GET 必须关掉：
 * OpenCode 的 /models 预检只放行 Content-Type / Authorization，
 * 多带一个 x-opencode-session 会被浏览器判为预检失败，请求根本发不出去。
 */
export const 构建请求头 = (
    source: 请求头来源,
    options?: { 含ContentType?: boolean; 补供应商头?: boolean }
): Record<string, string> => {
    const headers: Record<string, string> = {};

    if (options?.含ContentType !== false) {
        headers['Content-Type'] = 'application/json';
    }

    if (source.apiKey) {
        headers['Authorization'] = `Bearer ${source.apiKey}`;
    }

    const customHeaders = 解析自定义请求头文本(source.自定义请求头);
    for (const [key, value] of Object.entries(customHeaders)) {
        const existing = 查找同名键(headers, key);
        if (existing && existing !== key) delete headers[existing];
        headers[key] = value;
    }

    if (
        options?.补供应商头 !== false
        && 是否OpenCodeGo地址(source.baseUrl || '')
        && !查找同名键(headers, 'x-opencode-session')
    ) {
        headers['x-opencode-session'] = 读取或创建OpenCode会话ID(source.id || 'default');
    }

    return headers;
};

/** 供「拉取模型列表」这类 GET 请求复用：只要鉴权头 + 自定义头，不补供应商专用头。 */
export const 构建鉴权请求头 = (source: 请求头来源): Record<string, string> => {
    return 构建请求头(source, { 含ContentType: false, 补供应商头: false });
};

/**
 * 浏览器直连会被 CORS 拦掉的服务商。判据只有一条：预检不返回 CORS 头。
 * OpenCode 的对话接口对 OPTIONS 直接 404，WebView 里发不出去，只能走同源转发。
 * 自建 new-api 中转（47.77.192.158:3000）只有 http，https 页面请求它是混合内容，
 * 浏览器连请求都不会发，同样只能走同源转发。
 */
const 需经本站中转的主机 = [
    'opencode.ai',
    // 自建 new-api 中转（47.77.192.158:3000）只有 http，从 https 页面请求必被混合内容拦掉。
    // 经通配 DNS 换到域名后同样要转发：CF 不允许 Worker 直接 fetch 裸 IP。
    '47-77-192-158.sslip.io',
    '47.77.192.158.nip.io'
];

/** 兜底中转源：部分 WebView 的 origin 是 capacitor:// 或 https://localhost，拼不出可用 URL。 */
const 生产中转源 = 'https://mose-jianghu-local-20260613.pages.dev';

/** 本次请求该用的中转源；空字符串表示不走中转（本地 dev）。 */
export const 解析中转源 = (): string => {
    const origin = String((globalThis as any)?.location?.origin || '');
    if (!origin) return '';
    // 本地 dev server 没有 Pages Functions，直连（会被 CORS 拦，属预期）
    if (/^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(origin)) return '';
    if (/^https?:\/\//i.test(origin) && !/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])/i.test(origin)) return origin;
    // capacitor://localhost、file:// 之类，退回部署好的生产源
    return 生产中转源;
};

export const 是否需经本站中转 = (targetUrl: string): boolean => {
    if (typeof window === 'undefined') return false;
    let host = '';
    try {
        host = new URL(targetUrl).hostname.toLowerCase();
    } catch {
        return false;
    }
    if (!host) return false;
    const matched = 需经本站中转的主机.some((item) => host === item || host.endsWith(`.${item}`));
    if (!matched) return false;
    return 解析中转源() !== '';
};

/** 命中受限主机时改写成站内 `/api/llm-proxy?target=...`，否则原样返回。 */
export const 应用本站中转 = (endpoint: string): string => {
    if (!endpoint || !是否需经本站中转(endpoint)) return endpoint;
    const source = 解析中转源();
    if (!source) return endpoint;
    return `${source}/api/llm-proxy?target=${encodeURIComponent(endpoint)}`;
};

const 提取主机 = (urlRaw: string): string => {
    const url = (urlRaw || '').trim();
    if (!url) return '';
    try {
        return new URL(url).host.toLowerCase();
    } catch {
        return '';
    }
};

/**
 * 设置页「获取模型列表」用的请求头。
 * 优先用该副模型自己填的请求头；没填则按域名匹配已有接口配置的自定义头；
 * 再退回当前激活配置的头，保证副模型走另一家服务商时不会被主配置的头带偏。
 */
export const 构建拉列表请求头 = (
    settings: {
        configs?: Array<{ id?: string; baseUrl?: string; 自定义请求头?: string }>;
        activeConfigId?: string;
    } | null | undefined,
    baseUrl: string,
    apiKey: string,
    自身请求头?: string
): Record<string, string> => {
    const own = (自身请求头 || '').trim();
    if (own) {
        return 构建鉴权请求头({ baseUrl, apiKey, 自定义请求头: own });
    }

    const configs = Array.isArray(settings?.configs) ? settings!.configs! : [];
    const host = 提取主机(baseUrl);
    const 同源配置 = host
        ? configs.find((cfg) => (cfg?.自定义请求头 || '').trim() && 提取主机(cfg?.baseUrl || '') === host)
        : undefined;
    const 激活配置 = configs.find((cfg) => cfg?.id && cfg.id === settings?.activeConfigId) || configs[0];
    // 换域名且配置表里没有同源条目时，不带任何自定义头，避免把 A 家的头发给 B 家
    const 激活配置同域 = !!host && 提取主机(激活配置?.baseUrl || '') === host;
    const 生效配置 = 同源配置 || (激活配置同域 ? 激活配置 : undefined);

    return 构建鉴权请求头({
        baseUrl,
        apiKey,
        id: 生效配置?.id,
        自定义请求头: 生效配置?.自定义请求头
    });
};
