import React from 'react';
import type {
    接口设置结构,
    小说导出事实锁结构,
    小说导出目标层类型,
    小说导出片段结构,
    小说导出项目结构,
    小说导出风格类型,
    聊天记录结构
} from '../../../types';
import { 小说导出风格选项 } from '../../../types';
import { OrnateBorder } from '../../ui/decorations/OrnateBorder';
import {
    删除小说导出项目,
    导入小说导出项目ZIP,
    导出小说导出项目ZIP,
    导出小说项目MarkdownBlob,
    导出小说项目TextBlob,
    记录小说导出历史,
    保存小说导出项目,
    读取小说导出项目列表,
    安全小说导出文件名
} from '../../../services/novelExportStore';
import { 创建小说导出项目 } from '../../../services/novelExportPipeline';
import {
    创建小说导出任务,
    执行小说导出批量任务,
    润色小说导出片段,
    生成小说导出片段草稿
} from '../../../services/novelExportRuntime';

type ToastTone = 'info' | 'success' | 'error';

interface Props {
    open: boolean;
    settings: 接口设置结构;
    history: 聊天记录结构[];
    characterName?: string;
    location?: string;
    gameTime?: string;
    sourceSaveTitle?: string;
    onClose: () => void;
    requestConfirm?: (options: { title?: string; message: string; confirmText?: string; cancelText?: string; danger?: boolean }) => Promise<boolean>;
    onNotify?: (toast: { title: string; message: string; tone?: ToastTone }) => void;
}

type DetailTab = 'source' | 'fact' | 'draft' | 'polished';

const 状态文本: Record<小说导出片段结构['status'], string> = {
    raw: '原始',
    drafting: '草稿中',
    drafted: '已草稿',
    polishing: '润色中',
    polished: '已润色',
    failed: '失败'
};

const 状态样式: Record<小说导出片段结构['status'], string> = {
    raw: 'border-gray-700 text-gray-400',
    drafting: 'border-wuxia-cyan/60 text-wuxia-cyan',
    drafted: 'border-wuxia-gold/50 text-wuxia-gold',
    polishing: 'border-wuxia-cyan/60 text-wuxia-cyan',
    polished: 'border-emerald-400/50 text-emerald-300',
    failed: 'border-wuxia-red/60 text-wuxia-red'
};

const 事实锁字段: Array<{ key: keyof 小说导出事实锁结构; label: string }> = [
    { key: 'keyEvents', label: '关键事件' },
    { key: 'characters', label: '角色与身份' },
    { key: 'relationships', label: '关系状态' },
    { key: 'promisesAndDialogues', label: '承诺与重要对白' },
    { key: 'combatAndResources', label: '战斗、伤势、资源与物品' },
    { key: 'locationsAndTimeline', label: '地点与时间顺序' },
    { key: 'unresolvedHooks', label: '未结线索' }
];

const 格式化时间 = (value: number): string => {
    if (!Number.isFinite(value) || value <= 0) return '未记录';
    return new Date(value).toLocaleString();
};

const 下载Blob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 800);
};

const 读取文本数组 = (value: string): string[] => value
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((item) => item.replace(/^[-*]\s*/, '').trim())
    .filter(Boolean);

const 文本数组转文本 = (items: string[]): string => (Array.isArray(items) ? items : []).join('\n');

const 统计项目 = (project?: 小说导出项目结构 | null) => {
    const segments = project?.segments || [];
    return {
        total: segments.length,
        drafted: segments.filter((item) => item.draftText.trim()).length,
        polished: segments.filter((item) => item.polishedText.trim()).length,
        failed: segments.filter((item) => item.status === 'failed').length
    };
};

const 读取片段正文 = (segment: 小说导出片段结构 | null, tab: DetailTab): string => {
    if (!segment) return '';
    switch (tab) {
        case 'draft':
            return segment.draftText || '尚未生成草稿。';
        case 'polished':
            return segment.polishedText || '尚未生成润色正文。';
        default:
            return segment.sourceText || '无源记录。';
    }
};

const NovelExportWorkbenchModal: React.FC<Props> = ({
    open,
    settings,
    history,
    characterName = '',
    location = '',
    gameTime = '',
    sourceSaveTitle = '',
    onClose,
    requestConfirm,
    onNotify
}) => {
    const [projects, setProjects] = React.useState<小说导出项目结构[]>([]);
    const [selectedProjectId, setSelectedProjectId] = React.useState('');
    const [selectedSegmentId, setSelectedSegmentId] = React.useState('');
    const [detailTab, setDetailTab] = React.useState<DetailTab>('source');
    const [loading, setLoading] = React.useState(false);
    const [running, setRunning] = React.useState(false);
    const [runLog, setRunLog] = React.useState('');
    const [factDraft, setFactDraft] = React.useState<小说导出事实锁结构 | null>(null);
    const abortRef = React.useRef<AbortController | null>(null);
    const fileInputRef = React.useRef<HTMLInputElement | null>(null);

    const notify = React.useCallback((title: string, message: string, tone: ToastTone = 'info') => {
        onNotify?.({ title, message, tone });
    }, [onNotify]);

    React.useEffect(() => {
        if (!open) return;
        let cancelled = false;
        setLoading(true);
        读取小说导出项目列表()
            .then((list) => {
                if (cancelled) return;
                setProjects(list);
                const nextProjectId = selectedProjectId && list.some((item) => item.id === selectedProjectId)
                    ? selectedProjectId
                    : (list[0]?.id || '');
                setSelectedProjectId(nextProjectId);
                const project = list.find((item) => item.id === nextProjectId) || list[0];
                setSelectedSegmentId(project?.segments[0]?.id || '');
            })
            .catch((error: any) => notify('读取小说项目失败', error?.message || String(error), 'error'))
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [open, notify]);

    React.useEffect(() => () => {
        abortRef.current?.abort();
    }, []);

    const selectedProject = React.useMemo(() => (
        projects.find((item) => item.id === selectedProjectId) || null
    ), [projects, selectedProjectId]);

    const selectedSegment = React.useMemo(() => (
        selectedProject?.segments.find((item) => item.id === selectedSegmentId)
        || selectedProject?.segments[0]
        || null
    ), [selectedProject, selectedSegmentId]);

    React.useEffect(() => {
        if (selectedSegment && selectedSegment.id !== selectedSegmentId) {
            setSelectedSegmentId(selectedSegment.id);
        }
        setFactDraft(selectedSegment ? selectedSegment.factLock : null);
    }, [selectedSegment, selectedSegmentId]);

    const replaceProject = React.useCallback((project: 小说导出项目结构) => {
        setProjects((prev) => {
            const next = prev.some((item) => item.id === project.id)
                ? prev.map((item) => (item.id === project.id ? project : item))
                : [project, ...prev];
            return next.slice().sort((a, b) => b.updatedAt - a.updatedAt);
        });
        setSelectedProjectId(project.id);
    }, []);

    const handleCreateProject = async () => {
        if (running) return;
        const project = 创建小说导出项目({
            history,
            characterName,
            location,
            gameTime,
            sourceSaveTitle: sourceSaveTitle || `${characterName || '当前存档'} ${gameTime || ''}`.trim(),
            title: `${characterName || '游玩存档'}小说导出`,
            defaultStyle: 'delicate_novel'
        });
        if (project.segments.length <= 0) {
            notify('没有可导出的源记录', '当前历史记录里还没有可整理的正文回合。', 'error');
            return;
        }
        await 保存小说导出项目(project);
        replaceProject(project);
        setSelectedSegmentId(project.segments[0]?.id || '');
        notify('小说项目已创建', `已生成 ${project.segments.length} 个片段。`, 'success');
    };

    const handleDeleteProject = async () => {
        if (!selectedProject || running) return;
        const ok = requestConfirm
            ? await requestConfirm({
                title: '删除小说项目',
                message: `确定删除“${selectedProject.title}”吗？原游戏存档不会受影响。`,
                confirmText: '删除',
                cancelText: '取消',
                danger: true
            })
            : window.confirm(`确定删除“${selectedProject.title}”吗？`);
        if (!ok) return;
        const list = await 删除小说导出项目(selectedProject.id);
        setProjects(list);
        setSelectedProjectId(list[0]?.id || '');
        setSelectedSegmentId(list[0]?.segments[0]?.id || '');
        notify('小说项目已删除', selectedProject.title, 'success');
    };

    const updateProjectAndSave = async (project: 小说导出项目结构) => {
        await 保存小说导出项目(project);
        replaceProject(project);
    };

    const handleProjectPatch = async (patch: Partial<小说导出项目结构>) => {
        if (!selectedProject) return;
        await updateProjectAndSave({
            ...selectedProject,
            ...patch,
            updatedAt: Date.now()
        });
    };

    const handleApplyStyleToAllSegments = async () => {
        if (!selectedProject) return;
        const nextProject = {
            ...selectedProject,
            segments: selectedProject.segments.map((segment) => ({
                ...segment,
                style: selectedProject.defaultStyle,
                updatedAt: Date.now()
            })),
            updatedAt: Date.now()
        };
        await updateProjectAndSave(nextProject);
        notify('风格已应用', '全部片段已切换到项目默认风格。', 'success');
    };

    const handleSegmentStyleChange = async (segmentId: string, style: 小说导出风格类型) => {
        if (!selectedProject) return;
        const nextProject = {
            ...selectedProject,
            segments: selectedProject.segments.map((segment) => (
                segment.id === segmentId
                    ? { ...segment, style, updatedAt: Date.now() }
                    : segment
            )),
            updatedAt: Date.now()
        };
        await updateProjectAndSave(nextProject);
    };

    const handleSaveFactLock = async () => {
        if (!selectedProject || !selectedSegment || !factDraft) return;
        const nextProject = {
            ...selectedProject,
            segments: selectedProject.segments.map((segment) => (
                segment.id === selectedSegment.id
                    ? { ...segment, factLock: factDraft, updatedAt: Date.now() }
                    : segment
            )),
            updatedAt: Date.now()
        };
        await updateProjectAndSave(nextProject);
        notify('事实锁已保存', selectedSegment.title, 'success');
    };

    const runWithController = async (
        runner: (signal: AbortSignal) => Promise<小说导出项目结构>,
        options?: {
            onSuccess?: (project: 小说导出项目结构) => { title: string; message: string; tone?: ToastTone };
        }
    ) => {
        if (running) return;
        const controller = new AbortController();
        abortRef.current = controller;
        setRunning(true);
        setRunLog('');
        try {
            const project = await runner(controller.signal);
            replaceProject(project);
            const notice = options?.onSuccess?.(project) || {
                title: '小说任务完成',
                message: project.title,
                tone: 'success' as const
            };
            notify(notice.title, notice.message, notice.tone || 'success');
            return project;
        } catch (error: any) {
            if (controller.signal.aborted) {
                notify('小说任务已停止', '已保存完成的片段。', 'info');
            } else {
                notify('小说任务失败', error?.message || String(error), 'error');
            }
        } finally {
            if (abortRef.current === controller) abortRef.current = null;
            setRunning(false);
        }
        return null;
    };

    const handleGenerateDraft = async () => {
        if (!selectedProject || !selectedSegment) return;
        await runWithController((signal) => 生成小说导出片段草稿({
            project: selectedProject,
            segmentId: selectedSegment.id,
            settings,
            signal,
            callbacks: {
                onProject: replaceProject
            }
        }));
        setDetailTab('draft');
    };

    const handlePolishSegment = async () => {
        if (!selectedProject || !selectedSegment) return;
        await runWithController((signal) => 润色小说导出片段({
            project: selectedProject,
            segmentId: selectedSegment.id,
            settings,
            signal,
            callbacks: {
                onProject: replaceProject
            }
        }));
        setDetailTab('polished');
    };

    const handleBatch = async (targetLayer: 'draft' | 'polished') => {
        if (!selectedProject) return;
        const ok = requestConfirm
            ? await requestConfirm({
                title: targetLayer === 'draft' ? '批量生成草稿' : '批量润色正文',
                message: `将按片段顺序处理“${selectedProject.title}”。每个片段完成后都会自动保存。`,
                confirmText: '开始',
                cancelText: '取消'
            })
            : true;
        if (!ok) return;
        const task = 创建小说导出任务(selectedProject, targetLayer);
        const projectWithTask = {
            ...selectedProject,
            tasks: [task, ...selectedProject.tasks.filter((item) => item.id !== task.id)],
            updatedAt: Date.now()
        };
        await 保存小说导出项目(projectWithTask);
        replaceProject(projectWithTask);
        await runWithController((signal) => 执行小说导出批量任务({
            project: projectWithTask,
            task,
            settings,
            signal,
            callbacks: {
                onProject: replaceProject,
                onLog: setRunLog
            }
        }), {
            onSuccess: (project) => {
                const latestTask = project.tasks[0];
                if (latestTask?.status === 'failed') {
                    return {
                        title: '批量处理完成但有失败',
                        message: `“${project.title}”的部分片段未完成，已保留断点和错误信息。`,
                        tone: 'error'
                    };
                }
                return {
                    title: '批量处理完成',
                    message: `“${project.title}”已处理完成。`,
                    tone: 'success'
                };
            }
        });
    };

    const handleStop = () => {
        abortRef.current?.abort();
    };

    const handleExportMarkdown = async (target: 小说导出目标层类型) => {
        if (!selectedProject) return;
        const suffix = target === 'raw' ? '原始记录' : target === 'draft' ? '草稿' : '润色正文';
        const filename = `${安全小说导出文件名(selectedProject.title)}-${suffix}.md`;
        下载Blob(导出小说项目MarkdownBlob(selectedProject, target), filename);
        const nextProject = await 记录小说导出历史(selectedProject, target, filename);
        replaceProject(nextProject);
    };

    const handleExportText = async (target: 小说导出目标层类型) => {
        if (!selectedProject) return;
        const suffix = target === 'raw' ? '原始记录' : target === 'draft' ? '草稿' : '润色正文';
        const filename = `${安全小说导出文件名(selectedProject.title)}-${suffix}.txt`;
        下载Blob(导出小说项目TextBlob(selectedProject, target), filename);
        const nextProject = await 记录小说导出历史(selectedProject, target, filename);
        replaceProject(nextProject);
    };

    const handleExportZip = async () => {
        if (!selectedProject) return;
        const filename = `${安全小说导出文件名(selectedProject.title)}-小说项目.zip`;
        const blob = await 导出小说导出项目ZIP(selectedProject);
        下载Blob(blob, filename);
        const nextProject = await 记录小说导出历史(selectedProject, 'zip', filename);
        replaceProject(nextProject);
    };

    const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        try {
            setLoading(true);
            const project = await 导入小说导出项目ZIP(file);
            replaceProject(project);
            setSelectedSegmentId(project.segments[0]?.id || '');
            notify('小说项目已导入', project.title, 'success');
        } catch (error: any) {
            notify('导入失败', error?.message || String(error), 'error');
        } finally {
            setLoading(false);
        }
    };

    if (!open) return null;

    const stats = 统计项目(selectedProject);
    const latestTask = selectedProject?.tasks?.[0] || null;

    return (
        <div className="fixed inset-0 z-[330] bg-black/95 backdrop-blur-sm overflow-hidden animate-fadeIn">
            <div className="flex h-[100dvh] w-full items-stretch justify-center bg-black p-0 md:items-center md:bg-transparent md:p-4">
                <OrnateBorder className="w-full h-[100dvh] md:max-w-7xl md:h-[90vh] md:max-h-[94vh] flex flex-col shadow-[0_0_80px_rgba(0,0,0,0.9)] p-0 overflow-hidden backdrop-blur-md rounded-none md:rounded-2xl">
                    <div className="shrink-0 border-b border-wuxia-gold/10 bg-black/55 px-3 py-2 md:flex md:items-center md:justify-between md:gap-3 md:px-5 md:py-3">
                        <div className="min-w-0 pr-2">
                            <h2 className="text-lg md:text-xl font-serif font-bold text-wuxia-gold tracking-[0.16em]">小说导出工作台</h2>
                            <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-gray-400">
                                <span>项目 {projects.length}</span>
                                <span>片段 {stats.total}</span>
                                <span>草稿 {stats.drafted}</span>
                                <span>润色 {stats.polished}</span>
                                {stats.failed > 0 && <span className="text-wuxia-red">失败 {stats.failed}</span>}
                            </div>
                        </div>
                        <div className="mt-2 flex max-w-full items-center gap-2 overflow-x-auto pb-1 custom-scrollbar md:mt-0 md:flex-wrap md:overflow-visible md:pb-0">
                            {running && (
                                <button
                                    type="button"
                                    onClick={handleStop}
                                    className="shrink-0 rounded border border-wuxia-red/60 bg-wuxia-red/10 px-3 py-2 text-xs text-wuxia-red hover:bg-wuxia-red/20"
                                >
                                    停止
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={handleCreateProject}
                                disabled={running || loading}
                                className="shrink-0 rounded border border-wuxia-gold/50 bg-wuxia-gold/10 px-3 py-2 text-xs text-wuxia-gold hover:bg-wuxia-gold/20 disabled:opacity-50"
                            >
                                从当前存档创建
                            </button>
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={running || loading}
                                className="shrink-0 rounded border border-wuxia-cyan/40 bg-black/40 px-3 py-2 text-xs text-wuxia-cyan hover:bg-wuxia-cyan/10 disabled:opacity-50"
                            >
                                导入项目
                            </button>
                            <button
                                type="button"
                                onClick={onClose}
                                className="shrink-0 rounded-full border border-gray-700 bg-black/50 px-3 py-2 text-xs text-gray-300 hover:border-wuxia-gold/40 hover:text-wuxia-gold"
                            >
                                关闭
                            </button>
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".zip,application/zip"
                                className="hidden"
                                onChange={handleImportFile}
                            />
                        </div>
                    </div>

                    <div className="flex flex-1 min-h-0 flex-col bg-black/20 md:grid md:grid-cols-[280px_minmax(0,1fr)]">
                        <aside className="shrink-0 border-b border-wuxia-gold/10 bg-black/35 md:min-h-0 md:border-b-0 md:border-r md:overflow-y-auto">
                            <div className="flex max-h-[18dvh] flex-col gap-2 overflow-y-auto p-2 custom-scrollbar md:max-h-none md:p-3">
                                {loading && <div className="py-8 text-center text-xs text-gray-500">读取中</div>}
                                {!loading && projects.length === 0 && (
                                    <div className="rounded border border-dashed border-gray-700 px-3 py-6 text-center text-xs text-gray-500">
                                        暂无小说项目
                                    </div>
                                )}
                                {projects.map((project) => {
                                    const itemStats = 统计项目(project);
                                    const active = project.id === selectedProjectId;
                                    return (
                                        <button
                                            key={project.id}
                                            type="button"
                                            onClick={() => {
                                                setSelectedProjectId(project.id);
                                                setSelectedSegmentId(project.segments[0]?.id || '');
                                            }}
                                            className={`rounded border px-3 py-2 text-left transition-colors md:py-3 ${active ? 'border-wuxia-gold/60 bg-wuxia-gold/10' : 'border-gray-800 bg-black/35 hover:border-wuxia-cyan/40'}`}
                                        >
                                            <div className="truncate text-sm font-serif text-gray-100">{project.title}</div>
                                            <div className="mt-2 flex flex-wrap gap-2 text-[10px] text-gray-500">
                                                <span>{project.sourceSummary.characterName || '未命名'}</span>
                                                <span>{itemStats.total} 段</span>
                                                <span>{itemStats.polished} 润色</span>
                                            </div>
                                            <div className="mt-1 truncate text-[10px] text-gray-600">{格式化时间(project.updatedAt)}</div>
                                        </button>
                                    );
                                })}
                            </div>
                        </aside>

                        <main className="min-h-0 flex flex-1 flex-col overflow-hidden">
                            {!selectedProject ? (
                                <div className="flex flex-1 items-center justify-center px-6 text-sm text-gray-500">
                                    创建或导入一个小说项目
                                </div>
                            ) : (
                                <>
                                    <section className="shrink-0 border-b border-wuxia-gold/10 bg-black/25 px-3 py-2 md:px-4 md:py-3">
                                        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
                                            <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_180px]">
                                                <input
                                                    value={selectedProject.title}
                                                    onChange={(event) => {
                                                        const next = { ...selectedProject, title: event.target.value, updatedAt: Date.now() };
                                                        replaceProject(next);
                                                    }}
                                                    onBlur={() => { void 保存小说导出项目(selectedProject); }}
                                                    className="min-w-0 rounded border border-gray-800 bg-black/45 px-3 py-2 text-sm text-gray-100 outline-none focus:border-wuxia-gold/50"
                                                />
                                                <select
                                                    value={selectedProject.defaultStyle}
                                                    onChange={(event) => {
                                                        void handleProjectPatch({ defaultStyle: event.target.value as 小说导出风格类型 });
                                                    }}
                                                    className="rounded border border-gray-800 bg-black/45 px-3 py-2 text-sm text-gray-200 outline-none focus:border-wuxia-gold/50"
                                                >
                                                    {小说导出风格选项.map((item) => (
                                                        <option key={item.value} value={item.value}>{item.label}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div className="flex gap-2 overflow-x-auto pb-1 custom-scrollbar md:flex-wrap md:overflow-visible md:pb-0">
                                                <button type="button" onClick={handleApplyStyleToAllSegments} disabled={running} className="shrink-0 rounded border border-gray-700 px-3 py-2 text-xs text-gray-300 hover:border-wuxia-gold/40 disabled:opacity-50">应用风格</button>
                                                <button type="button" onClick={() => { void handleBatch('draft'); }} disabled={running} className="shrink-0 rounded border border-wuxia-gold/45 px-3 py-2 text-xs text-wuxia-gold hover:bg-wuxia-gold/10 disabled:opacity-50">批量草稿</button>
                                                <button type="button" onClick={() => { void handleBatch('polished'); }} disabled={running} className="shrink-0 rounded border border-emerald-400/45 px-3 py-2 text-xs text-emerald-300 hover:bg-emerald-400/10 disabled:opacity-50">批量润色</button>
                                                <button type="button" onClick={handleDeleteProject} disabled={running} className="shrink-0 rounded border border-wuxia-red/45 px-3 py-2 text-xs text-wuxia-red hover:bg-wuxia-red/10 disabled:opacity-50">删除</button>
                                            </div>
                                        </div>
                                        {selectedProject.defaultStyle === 'custom' && (
                                            <textarea
                                                value={selectedProject.customStylePrompt}
                                                onChange={(event) => {
                                                    const next = { ...selectedProject, customStylePrompt: event.target.value, updatedAt: Date.now() };
                                                    replaceProject(next);
                                                }}
                                                onBlur={() => { void 保存小说导出项目(selectedProject); }}
                                                className="mt-2 h-20 w-full resize-none rounded border border-gray-800 bg-black/45 px-3 py-2 text-xs leading-5 text-gray-200 outline-none focus:border-wuxia-gold/50"
                                            />
                                        )}
                                        <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-gray-500">
                                            <span>{selectedProject.sourceSaveTitle}</span>
                                            <span>{selectedProject.sourceSummary.location || '未记录地点'}</span>
                                            <span>{selectedProject.sourceSummary.gameTime || '未记录时间'}</span>
                                            {latestTask && <span className={latestTask.status === 'failed' ? 'text-wuxia-red' : 'text-wuxia-cyan'}>{latestTask.name} {latestTask.progress.percent}%</span>}
                                            {runLog && <span className="text-wuxia-gold">{runLog}</span>}
                                        </div>
                                    </section>

                                    <div className="flex flex-1 min-h-0 flex-col lg:grid lg:grid-cols-[320px_minmax(0,1fr)]">
                                        <section className="shrink-0 flex flex-col overflow-hidden border-b border-wuxia-gold/10 bg-black/20 lg:min-h-0 lg:border-b-0 lg:border-r">
                                            <div className="flex max-h-[20dvh] min-h-0 flex-col gap-2 overflow-y-auto p-2 custom-scrollbar md:p-3 lg:max-h-none lg:flex-1">
                                                {selectedProject.segments.map((segment) => (
                                                    <button
                                                        key={segment.id}
                                                        type="button"
                                                        onClick={() => setSelectedSegmentId(segment.id)}
                                                        className={`rounded border px-3 py-2 text-left transition-colors ${segment.id === selectedSegment?.id ? 'border-wuxia-cyan/60 bg-wuxia-cyan/10' : 'border-gray-800 bg-black/35 hover:border-wuxia-gold/40'}`}
                                                    >
                                                        <div className="flex items-start justify-between gap-2">
                                                            <div className="min-w-0 truncate text-xs text-gray-100">{segment.title}</div>
                                                            <span className={`shrink-0 rounded border px-2 py-0.5 text-[10px] ${状态样式[segment.status]}`}>{状态文本[segment.status]}</span>
                                                        </div>
                                                        <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-gray-500">
                                                            <span>回合 {segment.sourceTurnStart + 1}-{segment.sourceTurnEnd + 1}</span>
                                                            <span>{小说导出风格选项.find((item) => item.value === segment.style)?.label || '默认'}</span>
                                                        </div>
                                                        {segment.lastError && <div className="mt-1 line-clamp-2 text-[10px] text-wuxia-red">{segment.lastError}</div>}
                                                    </button>
                                                ))}
                                            </div>
                                        </section>

                                        <section className="min-h-0 flex flex-1 flex-col overflow-hidden">
                                            {selectedSegment ? (
                                                <>
                                                    <div className="shrink-0 border-b border-wuxia-gold/10 bg-black/25 p-3">
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <div className="min-w-0">
                                                                <div className="truncate text-sm font-serif text-gray-100">{selectedSegment.title}</div>
                                                                <div className="mt-1 text-[11px] text-gray-500">源回合 {selectedSegment.sourceTurnStart + 1}-{selectedSegment.sourceTurnEnd + 1}</div>
                                                            </div>
                                                            <div className="flex max-w-full items-center gap-2 overflow-x-auto pb-1 custom-scrollbar md:flex-wrap md:overflow-visible md:pb-0">
                                                                <select
                                                                    value={selectedSegment.style}
                                                                    onChange={(event) => { void handleSegmentStyleChange(selectedSegment.id, event.target.value as 小说导出风格类型); }}
                                                                    disabled={running}
                                                                    className="shrink-0 rounded border border-gray-800 bg-black/45 px-2 py-2 text-xs text-gray-200 outline-none focus:border-wuxia-gold/50 disabled:opacity-50"
                                                                >
                                                                    {小说导出风格选项.map((item) => (
                                                                        <option key={item.value} value={item.value}>{item.label}</option>
                                                                    ))}
                                                                </select>
                                                                <button type="button" onClick={handleGenerateDraft} disabled={running} className="shrink-0 rounded border border-wuxia-gold/45 px-3 py-2 text-xs text-wuxia-gold hover:bg-wuxia-gold/10 disabled:opacity-50">生成草稿</button>
                                                                <button type="button" onClick={handlePolishSegment} disabled={running || !selectedSegment.draftText.trim()} className="shrink-0 rounded border border-emerald-400/45 px-3 py-2 text-xs text-emerald-300 hover:bg-emerald-400/10 disabled:opacity-50">润色</button>
                                                            </div>
                                                        </div>
                                                        <div className="mt-3 flex gap-2 overflow-x-auto pb-1 custom-scrollbar md:flex-wrap md:overflow-visible md:pb-0">
                                                            {([
                                                                ['source', '源记录'],
                                                                ['fact', '事实锁'],
                                                                ['draft', '草稿'],
                                                                ['polished', '润色正文']
                                                            ] as Array<[DetailTab, string]>).map(([tab, label]) => (
                                                                <button
                                                                    key={tab}
                                                                    type="button"
                                                                    onClick={() => setDetailTab(tab)}
                                                                    className={`shrink-0 rounded border px-3 py-1.5 text-xs ${detailTab === tab ? 'border-wuxia-gold/60 bg-wuxia-gold/10 text-wuxia-gold' : 'border-gray-800 text-gray-400 hover:border-wuxia-cyan/40 hover:text-wuxia-cyan'}`}
                                                                >
                                                                    {label}
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>

                                                    <div className="min-h-0 flex-1 overflow-y-auto p-3 custom-scrollbar">
                                                        {detailTab === 'fact' ? (
                                                            <div className="grid gap-3 md:grid-cols-2">
                                                                {事实锁字段.map((field) => (
                                                                    <label key={field.key} className="block">
                                                                        <span className="mb-1 block text-xs text-wuxia-gold/80">{field.label}</span>
                                                                        <textarea
                                                                            value={文本数组转文本(factDraft?.[field.key] || [])}
                                                                            onChange={(event) => {
                                                                                setFactDraft((prev) => ({
                                                                                    ...(prev || selectedSegment.factLock),
                                                                                    [field.key]: 读取文本数组(event.target.value)
                                                                                }));
                                                                            }}
                                                                            className="h-28 w-full resize-none rounded border border-gray-800 bg-black/45 px-3 py-2 text-xs leading-5 text-gray-200 outline-none focus:border-wuxia-gold/50 md:h-32"
                                                                        />
                                                                    </label>
                                                                ))}
                                                                <div className="md:col-span-2">
                                                                    <button
                                                                        type="button"
                                                                        onClick={handleSaveFactLock}
                                                                        disabled={running}
                                                                        className="rounded border border-wuxia-gold/45 px-3 py-2 text-xs text-wuxia-gold hover:bg-wuxia-gold/10 disabled:opacity-50"
                                                                    >
                                                                        保存事实锁
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <pre className="whitespace-pre-wrap break-words rounded border border-gray-800 bg-black/35 p-3 text-xs leading-6 text-gray-200 md:p-4 md:text-sm md:leading-7">
                                                                {读取片段正文(selectedSegment, detailTab)}
                                                            </pre>
                                                        )}
                                                    </div>

                                                    <div className="shrink-0 border-t border-wuxia-gold/10 bg-black/25 p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] md:pb-3">
                                                        <div className="flex gap-2 overflow-x-auto pb-1 custom-scrollbar md:flex-wrap md:overflow-visible">
                                                            <button type="button" onClick={() => { void handleExportMarkdown('raw'); }} className="shrink-0 rounded border border-gray-700 px-3 py-2 text-xs text-gray-300 hover:border-wuxia-cyan/40">导出原始 MD</button>
                                                            <button type="button" onClick={() => { void handleExportText('raw'); }} className="shrink-0 rounded border border-gray-700 px-3 py-2 text-xs text-gray-300 hover:border-wuxia-cyan/40">导出原始 TXT</button>
                                                            <button type="button" onClick={() => { void handleExportMarkdown('draft'); }} className="shrink-0 rounded border border-gray-700 px-3 py-2 text-xs text-gray-300 hover:border-wuxia-gold/40">导出草稿 MD</button>
                                                            <button type="button" onClick={() => { void handleExportText('draft'); }} className="shrink-0 rounded border border-gray-700 px-3 py-2 text-xs text-gray-300 hover:border-wuxia-gold/40">导出草稿 TXT</button>
                                                            <button type="button" onClick={() => { void handleExportMarkdown('polished'); }} className="shrink-0 rounded border border-gray-700 px-3 py-2 text-xs text-gray-300 hover:border-emerald-400/40">导出润色 MD</button>
                                                            <button type="button" onClick={() => { void handleExportText('polished'); }} className="shrink-0 rounded border border-gray-700 px-3 py-2 text-xs text-gray-300 hover:border-emerald-400/40">导出润色 TXT</button>
                                                            <button type="button" onClick={handleExportZip} className="shrink-0 rounded border border-wuxia-cyan/45 px-3 py-2 text-xs text-wuxia-cyan hover:bg-wuxia-cyan/10">导出项目 ZIP</button>
                                                        </div>
                                                    </div>
                                                </>
                                            ) : (
                                                <div className="flex flex-1 items-center justify-center text-sm text-gray-500">暂无片段</div>
                                            )}
                                        </section>
                                    </div>
                                </>
                            )}
                        </main>
                    </div>
                </OrnateBorder>
            </div>
        </div>
    );
};

export default NovelExportWorkbenchModal;
