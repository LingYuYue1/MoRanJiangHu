import React from 'react';
import { subscribeAppUpdateProgress, type AppUpdateProgressState } from '../../services/appUpdate';

const formatBytes = (bytes?: number): string => {
    const value = Number(bytes || 0);
    if (!Number.isFinite(value) || value <= 0) return '0 B';
    if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
    if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`;
    return `${value} B`;
};

const AppUpdateProgressModal: React.FC = () => {
    const [progress, setProgress] = React.useState<AppUpdateProgressState | null>(null);

    React.useEffect(() => subscribeAppUpdateProgress(setProgress), []);

    if (!progress?.visible) return null;

    const percent = Number(progress.percent || 0);
    const clampedPercent = Math.max(0, Math.min(100, percent));
    const title = progress.stage === 'error'
        ? '更新失败'
        : progress.stage === 'completed'
            ? '安装器已打开'
            : '正在更新 APK';

    return (
        <div className="fixed inset-0 z-[500] flex items-center justify-center bg-black/70 px-5 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-xl border border-wuxia-gold/35 bg-black/95 p-5 shadow-[0_0_48px_rgba(0,0,0,0.75)]">
                <div className="mb-3 flex items-center justify-between">
                    <div className="font-serif text-sm font-bold tracking-[0.24em] text-wuxia-gold">{title}</div>
                    <div className="font-mono text-[10px] text-wuxia-gold/60">{progress.versionName || ''}</div>
                </div>
                <div className="mb-3 text-xs leading-relaxed text-gray-300">
                    {progress.message || '准备中...'}
                </div>
                <div className="h-2 overflow-hidden rounded-full border border-wuxia-gold/15 bg-black">
                    <div
                        className="h-full bg-gradient-to-r from-wuxia-gold/40 via-wuxia-gold to-wuxia-gold/50 transition-all duration-300"
                        style={{ width: `${clampedPercent}%` }}
                    />
                </div>
                <div className="mt-2 flex justify-between font-mono text-[10px] text-gray-500">
                    <span>{clampedPercent ? `${clampedPercent.toFixed(1)}%` : progress.stage}</span>
                    <span>{formatBytes(progress.downloadedBytes)} / {formatBytes(progress.totalBytes)}</span>
                </div>
            </div>
        </div>
    );
};

export default AppUpdateProgressModal;
