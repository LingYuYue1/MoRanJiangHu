import { useCallback, useEffect, useRef, useState } from 'react';

const TOKEN_KEY = 'github_sync_token';
const OAUTH_STATE_KEY = 'github_oauth_pending_state';
const WEB_CALLBACK_PATH = '/oauth/github/callback';
const NATIVE_CALLBACK_URI = 'com.mosejianghu.local://oauth/github/callback';
const GITHUB_OAUTH_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_OAUTH_SCOPE = 'repo';
const GITHUB_CLIENT_ID_ENDPOINT = '/api/auth/github';

type PendingOAuthState = {
    state: string;
    redirectUri: string;
    expectedCallbackUris: string[];
    createdAt: number;
};

const readText = (value: unknown): string => (
    typeof value === 'string' ? value.trim() : ''
);

const isNativeCapacitor = (): boolean => {
    const maybeCapacitor = (window as any)?.Capacitor;
    try {
        if (typeof maybeCapacitor?.isNativePlatform === 'function' && maybeCapacitor.isNativePlatform()) return true;
        if (typeof maybeCapacitor?.getPlatform === 'function') {
            const platform = maybeCapacitor.getPlatform();
            if (platform && platform !== 'web') return true;
        }
    } catch {
        return false;
    }
    return window.location.protocol === 'capacitor:';
};

const getWebCallbackUri = (): string => (
    new URL(WEB_CALLBACK_PATH, window.location.origin).toString()
);

const getBridgeCallbackUri = (): string => (
    readText((import.meta as any).env?.VITE_GITHUB_OAUTH_BRIDGE_REDIRECT_URI) || getWebCallbackUri()
);

const getNativeCallbackUri = (): string => (
    readText((import.meta as any).env?.VITE_GITHUB_OAUTH_NATIVE_REDIRECT_URI) || NATIVE_CALLBACK_URI
);

const createOAuthState = (native: boolean): string => {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        return `${native ? 'native' : 'web'}:${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
    }
    return `${native ? 'native' : 'web'}:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
};

const normalizeCallbackBase = (value: string): string => {
    try {
        const url = new URL(value);
        url.search = '';
        url.hash = '';
        return url.toString().replace(/\/$/, '');
    } catch {
        return '';
    }
};

const isMatchingCallback = (value: string, expected: string[]): boolean => {
    const normalized = normalizeCallbackBase(value);
    if (!normalized) return false;
    if (expected.some((item) => normalized === normalizeCallbackBase(item))) return true;

    try {
        const url = new URL(value);
        if (!isRootOAuthCallbackFallback(url)) return false;
        const webCallbackBase = normalizeCallbackBase(getWebCallbackUri());
        return expected.some((item) => normalizeCallbackBase(item) === webCallbackBase);
    } catch {
        return false;
    }
};

const readPendingOAuthState = (): PendingOAuthState | null => {
    try {
        const parsed = JSON.parse(localStorage.getItem(OAUTH_STATE_KEY) || 'null') as Partial<PendingOAuthState> | null;
        if (!parsed) return null;
        const state = readText(parsed.state);
        const redirectUri = readText(parsed.redirectUri);
        const expectedCallbackUris = Array.isArray(parsed.expectedCallbackUris)
            ? parsed.expectedCallbackUris.map(readText).filter(Boolean)
            : [];
        const createdAt = Number(parsed.createdAt);
        if (!state || !redirectUri || !Number.isFinite(createdAt)) return null;
        return {
            state,
            redirectUri,
            expectedCallbackUris: expectedCallbackUris.length > 0 ? expectedCallbackUris : [redirectUri],
            createdAt
        };
    } catch {
        return null;
    }
};

const writePendingOAuthState = (value: PendingOAuthState): void => {
    localStorage.setItem(OAUTH_STATE_KEY, JSON.stringify(value));
};

const clearPendingOAuthState = (): void => {
    localStorage.removeItem(OAUTH_STATE_KEY);
};

const closeNativeBrowser = async (): Promise<void> => {
    try {
        const { Browser } = await import('@capacitor/browser');
        await Browser.close();
    } catch {
        // Browser.close is best-effort.
    }
};

const openAuthUrl = async (url: string, native: boolean): Promise<void> => {
    if (!native) {
        window.location.assign(url);
        return;
    }
    try {
        const { Browser } = await import('@capacitor/browser');
        await Browser.open({ url, presentationStyle: 'fullscreen' });
    } catch {
        window.open(url, '_blank', 'noopener,noreferrer');
    }
};

const isRootOAuthCallbackFallback = (url: URL): boolean => (
    url.pathname === '/' &&
    Boolean(readText(url.searchParams.get('code')) || readText(url.searchParams.get('error'))) &&
    Boolean(readText(url.searchParams.get('state')))
);

const bridgeWebCallbackToNative = (callbackUrl: string): boolean => {
    let url: URL;
    try {
        url = new URL(callbackUrl);
    } catch {
        return false;
    }

    const state = readText(url.searchParams.get('state'));
    if (!state.startsWith('native:')) return false;
    if (url.pathname !== WEB_CALLBACK_PATH && !isRootOAuthCallbackFallback(url)) return false;

    window.location.assign(`${getNativeCallbackUri()}${url.search}`);
    return true;
};

const resolveGitHubClientId = async (): Promise<string> => {
    const localClientId = readText((import.meta as any).env?.VITE_GITHUB_CLIENT_ID);
    if (localClientId) return localClientId;

    try {
        const response = await fetch(GITHUB_CLIENT_ID_ENDPOINT, {
            method: 'GET',
            headers: { 'Accept': 'application/json' },
            cache: 'no-store'
        });
        const data = await response.json().catch(() => null) as { clientId?: unknown; error?: unknown } | null;
        const remoteClientId = readText(data?.clientId);
        if (remoteClientId) return remoteClientId;
        if (data?.error) {
            throw new Error(readText(data.error) || '无法读取 GitHub OAuth 配置');
        }
    } catch (error) {
        console.error('Failed to resolve GitHub client id:', error);
    }

    return '';
};

const hasOAuthQuery = (callbackUrl: string): boolean => {
    try {
        const url = new URL(callbackUrl);
        return Boolean(readText(url.searchParams.get('code')) || readText(url.searchParams.get('error')))
            && Boolean(readText(url.searchParams.get('state')));
    } catch {
        return false;
    }
};

export function useGitHubOAuth() {
    const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
    const [isLoggingIn, setIsLoggingIn] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const hasFetched = useRef(false);

    const finishWithToken = useCallback((nextToken: string) => {
        localStorage.setItem(TOKEN_KEY, nextToken);
        clearPendingOAuthState();
        setToken(nextToken);
        setError(null);
        void closeNativeBrowser();
    }, []);

    const handleOAuthCallback = useCallback((callbackUrl: string) => {
        if (!callbackUrl || hasFetched.current || !hasOAuthQuery(callbackUrl)) return;
        const pending = readPendingOAuthState();

        if (!pending) {
            if (bridgeWebCallbackToNative(callbackUrl)) return;
            let callback: URL;
            try {
                callback = new URL(callbackUrl);
            } catch {
                return;
            }

            const code = readText(callback.searchParams.get('code'));
            const state = readText(callback.searchParams.get('state'));
            const callbackError = readText(callback.searchParams.get('error_description')) || readText(callback.searchParams.get('error'));

            hasFetched.current = true;
            setIsLoggingIn(true);

            if (callbackError) {
                setError(callbackError);
                alert(`授权失败: ${callbackError}`);
                setIsLoggingIn(false);
                return;
            }

            if (!code || !state) {
                const message = !code ? '授权回调缺少 code。' : 'GitHub OAuth state 缺失，请重新登录。';
                setError(message);
                alert(`授权失败: ${message}`);
                setIsLoggingIn(false);
                return;
            }

            fetch('/api/auth/github', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    code,
                    redirectUri: new URL(WEB_CALLBACK_PATH, callback.origin).toString()
                })
            })
                .then(async res => {
                    let data;
                    try {
                        data = await res.json();
                    } catch {
                        throw new Error(`HTTP Error ${res.status}`);
                    }

                    if (!res.ok) {
                        throw new Error(data.error || 'Failed to get token from Cloudflare API');
                    }
                    return data;
                })
                .then(data => {
                    if (data.access_token) {
                        finishWithToken(data.access_token);
                    } else if (data.error) {
                        throw new Error(data.error);
                    }
                })
                .catch(err => {
                    console.error('GitHub OAuth Error:', err);
                    const message = err.message || '登录失败';
                    setError(message);
                    alert(`授权失败: ${message}`);
                })
                .finally(() => {
                    setIsLoggingIn(false);
                    if (window.location.protocol !== 'capacitor:') {
                        window.history.replaceState({}, document.title, '/');
                    }
                });
            return;
        }

        if (bridgeWebCallbackToNative(callbackUrl)) return;
        if (!isMatchingCallback(callbackUrl, pending.expectedCallbackUris)) return;

        let callback: URL;
        try {
            callback = new URL(callbackUrl);
        } catch {
            return;
        }

        const code = readText(callback.searchParams.get('code'));
        const state = readText(callback.searchParams.get('state'));
        const callbackError = readText(callback.searchParams.get('error_description')) || readText(callback.searchParams.get('error'));

        hasFetched.current = true;
        setIsLoggingIn(true);

        if (callbackError) {
            clearPendingOAuthState();
            setError(callbackError);
            alert(`授权失败: ${callbackError}`);
            setIsLoggingIn(false);
            return;
        }

        if (!code || state !== pending.state) {
            const message = !code ? '授权回调缺少 code。' : 'GitHub OAuth state 校验失败，请重新登录。';
            clearPendingOAuthState();
            setError(message);
            alert(`授权失败: ${message}`);
            setIsLoggingIn(false);
            return;
        }

        fetch('/api/auth/github', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code, redirectUri: pending.redirectUri })
        })
            .then(async res => {
                let data;
                try {
                    data = await res.json();
                } catch {
                    throw new Error(`HTTP Error ${res.status}`);
                }

                if (!res.ok) {
                    throw new Error(data.error || 'Failed to get token from Cloudflare API');
                }
                return data;
            })
            .then(data => {
                if (data.access_token) {
                    finishWithToken(data.access_token);
                } else if (data.error) {
                    throw new Error(data.error);
                }
            })
            .catch(err => {
                console.error('GitHub OAuth Error:', err);
                const message = err.message || '登录失败';
                clearPendingOAuthState();
                setError(message);
                alert(`授权失败: ${message}`);
            })
            .finally(() => {
                setIsLoggingIn(false);
                if (window.location.protocol !== 'capacitor:') {
                    window.history.replaceState({}, document.title, '/');
                }
            });
    }, [finishWithToken]);

    useEffect(() => {
        void handleOAuthCallback(window.location.href);
    }, [handleOAuthCallback]);

    useEffect(() => {
        if (!isNativeCapacitor()) return;
        let removeListener: (() => void) | undefined;

        const bind = async () => {
            const { App } = await import('@capacitor/app');
            const listener = await App.addListener('appUrlOpen', (event) => {
                void handleOAuthCallback(event.url);
            });
            removeListener = () => {
                void listener.remove();
            };
            const launchUrl = await App.getLaunchUrl();
            if (launchUrl?.url) {
                void handleOAuthCallback(launchUrl.url);
            }
        };

        void bind();
        return () => {
            removeListener?.();
        };
    }, [handleOAuthCallback]);

    const login = async () => {
        const clientId = await resolveGitHubClientId();
        if (!clientId) {
            alert('未获取到 GitHub OAuth Client ID，请检查 Cloudflare Pages 的 GITHUB_CLIENT_ID 配置');
            return;
        }

        const native = isNativeCapacitor();
        const redirectUri = native ? getBridgeCallbackUri() : getWebCallbackUri();
        const expectedCallbackUris = native ? [redirectUri, getNativeCallbackUri()] : [redirectUri];
        const state = createOAuthState(native);
        const authorizationUrl = new URL(GITHUB_OAUTH_AUTHORIZE_URL);
        authorizationUrl.searchParams.set('client_id', clientId);
        authorizationUrl.searchParams.set('redirect_uri', redirectUri);
        authorizationUrl.searchParams.set('scope', GITHUB_OAUTH_SCOPE);
        authorizationUrl.searchParams.set('state', state);
        authorizationUrl.searchParams.set('allow_signup', 'true');

        hasFetched.current = false;
        writePendingOAuthState({
            state,
            redirectUri,
            expectedCallbackUris,
            createdAt: Date.now()
        });

        await openAuthUrl(authorizationUrl.toString(), native);
    };

    const logout = () => {
        localStorage.removeItem(TOKEN_KEY);
        clearPendingOAuthState();
        setToken(null);
    };

    return { token, isLoggingIn, error, login, logout, setError };
}
