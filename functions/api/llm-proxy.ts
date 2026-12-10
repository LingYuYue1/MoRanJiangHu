/**
 * 浏览器直连会被 CORS 拦下的模型服务，统一经本站转发。
 *
 * 现状：OpenCode 的 /zen/go/v1/chat/completions 对 OPTIONS 预检返回 404 且不带任何
 * CORS 头，浏览器和 Capacitor WebView 里的 POST 会被直接拦掉，跟请求头无关。
 * 走同源的 Pages Function 转发可以绕开这层限制。
 *
 * 白名单限定到具体服务商，避免这个端点被当成开放代理。
 */

const CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-opencode-session, x-api-key, anthropic-version, anthropic-beta'
};

const ALLOWED_HOSTS = [
    'opencode.ai',
    'open.bigmodel.cn',
    'api.deepseek.com',
    'generativelanguage.googleapis.com',
    // 自建 new-api 中转：VPS 只有 http + 3000 端口，https 页面直接请求属混合内容。
    // Cloudflare 又不允许 Worker fetch 裸 IP（403 / 1003），所以走通配 DNS 给它一个域名。
    // 只放行精确子域，不放整段 sslip.io / nip.io，否则这个端点就成了开放代理。
    '47-77-192-158.sslip.io',
    '47.77.192.158.nip.io'
];

const HOP_HEADERS = [
    'host',
    'origin',
    'referer',
    'cookie',
    'cf-connecting-ip',
    'cf-ipcountry',
    'cf-ray',
    'x-forwarded-for',
    'x-real-ip',
    'accept-encoding',
    'content-length',
    'content-encoding',
    'transfer-encoding',
    'connection',
    'keep-alive'
];

const jsonResponse = (payload: unknown, status = 200): Response => {
    return new Response(JSON.stringify(payload), {
        status,
        headers: {
            'Content-Type': 'application/json',
            ...CORS_HEADERS
        }
    });
};

const 是否允许目标 = (hostname: string): boolean => {
    const host = (hostname || '').toLowerCase();
    return ALLOWED_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
};

export async function onRequestOptions(): Promise<Response> {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequest(context: any): Promise<Response> {
    const request: Request = context.request;
    const requestUrl = new URL(request.url);
    const targetRaw = requestUrl.searchParams.get('target');

    if (!targetRaw) {
        return jsonResponse({ error: '缺少 target 参数' }, 400);
    }

    let target: URL;
    try {
        target = new URL(targetRaw);
    } catch {
        return jsonResponse({ error: 'target 不是合法地址' }, 400);
    }

    // 白名单内允许 http：自建中转只开了 80/3000，没有证书。
    // 明文只发生在 CF 边缘到上游这一段，浏览器侧始终是同源 https。
    if (target.protocol !== 'https:' && target.protocol !== 'http:') {
        return jsonResponse({ error: '只允许 http/https 目标' }, 400);
    }
    if (!是否允许目标(target.hostname)) {
        return jsonResponse({ error: `目标域名不在白名单：${target.hostname}` }, 403);
    }

    const headers = new Headers(request.headers);
    for (const name of HOP_HEADERS) headers.delete(name);

    const method = request.method.toUpperCase();
    const hasBody = method !== 'GET' && method !== 'HEAD';
    // 请求体一次性读出来，比流转发稳定；对话请求体通常在几百 KB 以内
    const body = hasBody ? await request.arrayBuffer() : undefined;

    let upstream: Response;
    try {
        upstream = await fetch(target.toString(), {
            method,
            headers,
            body,
            redirect: 'follow'
        });
    } catch (error: any) {
        return jsonResponse({ error: `上游请求失败：${error?.message || String(error)}` }, 502);
    }

    const responseHeaders = new Headers(upstream.headers);
    for (const name of HOP_HEADERS) responseHeaders.delete(name);
    responseHeaders.set('Access-Control-Allow-Origin', '*');
    responseHeaders.set('Cache-Control', 'no-store');

    return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: responseHeaders
    });
}
