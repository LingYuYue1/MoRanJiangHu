/**
 * 全局错误捕获：在应用启动时注册 window.onerror 与 unhandledrejection 监听，
 * 将未处理异常写入 console 并尝试持久化最近一条错误信息，
 * 避免在 WebView 中静默白屏（被误认为"闪退"）。
 */

const LAST_ERROR_KEY = '__app_last_error__';

export type CapturedError = {
    type: 'error' | 'unhandledrejection';
    message: string;
    filename?: string;
    lineno?: number;
    colno?: number;
    stack?: string;
    time: string;
};

const recordError = (err: CapturedError) => {
    console.error('[全局错误捕获]', err);
    try {
        localStorage.setItem(LAST_ERROR_KEY, JSON.stringify(err));
    } catch {
        // 忽略存储失败
    }
};

let installed = false;

export const installGlobalErrorHandler = () => {
    if (installed || typeof window === 'undefined') return;
    installed = true;

    window.addEventListener('error', (event: ErrorEvent) => {
        recordError({
            type: 'error',
            message: event.message || '未知错误',
            filename: event.filename,
            lineno: event.lineno,
            colno: event.colno,
            stack: event.error?.stack,
            time: new Date().toISOString()
        });
    });

    window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
        const reason = event.reason;
        recordError({
            type: 'unhandledrejection',
            message: reason?.message || (typeof reason === 'string' ? reason : '未处理的 Promise 拒绝'),
            stack: reason?.stack,
            time: new Date().toISOString()
        });
    });
};

export const getLastCapturedError = (): CapturedError | null => {
    try {
        const raw = localStorage.getItem(LAST_ERROR_KEY);
        return raw ? JSON.parse(raw) as CapturedError : null;
    } catch {
        return null;
    }
};

export const clearLastCapturedError = () => {
    try {
        localStorage.removeItem(LAST_ERROR_KEY);
    } catch {
        // 忽略
    }
};
