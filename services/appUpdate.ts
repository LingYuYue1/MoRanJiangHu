import { App as CapacitorApp } from '@capacitor/app';
import { NativeApkUpdater, type NativeApkUpdateProgress } from './nativeApkUpdater';

const UPDATE_MANIFEST_URL = '/apk/latest.json';
const CURRENT_WEB_VERSION = { versionCode: 7, versionName: '1.0.6' };

export type UpdateManifest = {
    versionCode: number;
    versionName: string;
    apkUrl: string;
    apkSha256?: string;
    apkSize?: number;
    changes?: string[];
};

type UpdateManifestDocument = {
    latest?: UpdateManifest;
};

export type AppUpdateProgressState = NativeApkUpdateProgress & {
    visible: boolean;
};

const listeners = new Set<(progress: AppUpdateProgressState | null) => void>();

const emitProgress = (progress: AppUpdateProgressState | null): void => {
    listeners.forEach((listener) => {
        try {
            listener(progress);
        } catch (error) {
            console.warn('App update listener failed:', error);
        }
    });
};

export const subscribeAppUpdateProgress = (
    listener: (progress: AppUpdateProgressState | null) => void
): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

const readText = (value: unknown): string => (
    typeof value === 'string' ? value.trim() : ''
);

export const isNativeCapacitorEnvironment = (): boolean => {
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

const formatBytes = (bytes?: number): string => {
    const value = Number(bytes || 0);
    if (!Number.isFinite(value) || value <= 0) return '';
    if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
    if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`;
    return `${value} B`;
};

const formatChanges = (changes?: string[]): string => {
    if (!Array.isArray(changes) || changes.length === 0) return '本次更新未填写详细说明。';
    return changes.map((item, index) => `${index + 1}. ${item}`).join('\n');
};

const resolveUrl = (rawUrl: string): string => {
    return new URL(rawUrl, window.location.href).toString();
};

export const getCurrentAppRelease = async (): Promise<{ versionCode: number; versionName: string }> => {
    if (!isNativeCapacitorEnvironment()) return CURRENT_WEB_VERSION;
    try {
        const info = await CapacitorApp.getInfo();
        return {
            versionCode: Number(info.build || CURRENT_WEB_VERSION.versionCode) || CURRENT_WEB_VERSION.versionCode,
            versionName: info.version || CURRENT_WEB_VERSION.versionName
        };
    } catch {
        return CURRENT_WEB_VERSION;
    }
};

const getCurrentApkFingerprint = async (): Promise<{ sha256?: string; fileSize?: number } | null> => {
    if (!isNativeCapacitorEnvironment()) return null;
    try {
        const info = await NativeApkUpdater.getInstalledApkInfo();
        return {
            sha256: readText(info?.sha256).toLowerCase(),
            fileSize: Number(info?.fileSize || 0) || undefined
        };
    } catch {
        return null;
    }
};

export const fetchLatestUpdateManifest = async (): Promise<UpdateManifest | null> => {
    try {
        const url = new URL(UPDATE_MANIFEST_URL, window.location.href);
        url.searchParams.set('t', String(Date.now()));
        const response = await fetch(url.toString(), {
            cache: 'no-store',
            headers: { 'Cache-Control': 'no-cache' }
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json() as UpdateManifestDocument | UpdateManifest;
        if ('latest' in payload && payload.latest) return payload.latest;
        return payload as UpdateManifest;
    } catch (error) {
        console.warn('Failed to fetch update manifest:', error);
        return null;
    }
};

const hasNewerRelease = (
    current: { versionCode: number; versionName: string },
    manifest: UpdateManifest,
    fingerprint: { sha256?: string; fileSize?: number } | null
): boolean => {
    if (Number(manifest.versionCode || 0) > Number(current.versionCode || 0)) return true;
    if (Number(manifest.versionCode || 0) < Number(current.versionCode || 0)) return false;

    const currentSha = readText(fingerprint?.sha256).toLowerCase();
    const manifestSha = readText(manifest.apkSha256).toLowerCase();
    if (currentSha && manifestSha) return currentSha !== manifestSha;

    return false;
};

const installUpdateInNativeApp = async (manifest: UpdateManifest): Promise<void> => {
    const apkUrl = readText(manifest.apkUrl);
    if (!apkUrl) throw new Error('更新清单缺少 APK 下载地址。');
    const versionName = readText(manifest.versionName) || 'latest';
    const listenerHandle = await NativeApkUpdater.addListener('updateProgress', (progress) => {
        emitProgress({ visible: true, ...progress });
    });

    emitProgress({
        visible: true,
        stage: 'preparing',
        message: '正在准备下载更新包...',
        versionName
    });

    try {
        await NativeApkUpdater.downloadAndInstall({
            url: resolveUrl(apkUrl),
            versionName,
            apkSha256: manifest.apkSha256,
            apkSize: manifest.apkSize
        });
    } finally {
        window.setTimeout(() => emitProgress(null), 2400);
        void listenerHandle.remove();
    }
};

export const checkForAppUpdate = async (): Promise<void> => {
    const current = await getCurrentAppRelease();
    const fingerprint = await getCurrentApkFingerprint();
    const manifest = await fetchLatestUpdateManifest();

    if (!manifest) {
        window.alert('暂时无法获取更新信息，请稍后再试。');
        return;
    }

    if (!hasNewerRelease(current, manifest, fingerprint)) {
        window.alert(`当前已经是最新版本 v${current.versionName}。`);
        return;
    }

    const sizeText = formatBytes(manifest.apkSize);
    const confirmed = window.confirm(
        `检测到新版本 v${manifest.versionName}（当前 v${current.versionName}）。${sizeText ? `\n安装包大小：${sizeText}` : ''}\n\n更新内容：\n${formatChanges(manifest.changes)}\n\n是否立即下载并安装？`
    );
    if (!confirmed) return;

    if (isNativeCapacitorEnvironment()) {
        await installUpdateInNativeApp(manifest);
        return;
    }

    window.open(resolveUrl(manifest.apkUrl), '_blank', 'noopener,noreferrer');
};
