const JSON_HEADERS = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store'
};

const buildJsonResponse = (payload: unknown, status = 200): Response => {
    return new Response(JSON.stringify(payload), {
        status,
        headers: JSON_HEADERS
    });
};

const readText = (value: unknown): string => (
    typeof value === 'string' ? value.trim() : ''
);

export async function onRequestGet({ env }: any): Promise<Response> {
    const clientId = readText(env?.GITHUB_CLIENT_ID);
    if (!clientId) {
        return buildJsonResponse({ error: 'Missing GITHUB_CLIENT_ID env variable in Cloudflare' }, 500);
    }

    return buildJsonResponse({ clientId });
}

export async function onRequestPost({ request, env }: any) {
    try {
        const { code, redirectUri } = await request.json();

        if (!code) {
            return buildJsonResponse({ error: 'Missing authorization code' }, 400);
        }

        const { GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET } = env;

        if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) {
            return buildJsonResponse({ error: 'Missing GITHUB_CLIENT_ID or GITHUB_CLIENT_SECRET env variables in Cloudflare' }, 500);
        }

        const tokenBody: Record<string, string> = {
            client_id: GITHUB_CLIENT_ID,
            client_secret: GITHUB_CLIENT_SECRET,
            code
        };
        if (typeof redirectUri === 'string' && redirectUri.trim()) {
            tokenBody.redirect_uri = redirectUri.trim();
        }

        const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
            method: 'POST',
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(tokenBody)
        });

        const tokenData = await tokenResponse.json();

        if (tokenData.error) {
            return buildJsonResponse({ error: tokenData.error_description || tokenData.error }, 400);
        }

        return buildJsonResponse({ access_token: tokenData.access_token });
    } catch (error: any) {
        return buildJsonResponse({ error: error.message }, 500);
    }
}
