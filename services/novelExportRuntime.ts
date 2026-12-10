import type {
    接口设置结构,
    小说导出片段结构,
    小说导出项目结构,
    小说导出任务结构,
    小说导出风格类型
} from '../types';
import {
    获取小说导出接口配置,
    接口配置是否可用
} from '../utils/apiConfig';
import { 请求模型文本 } from './ai/chatCompletionClient';
import {
    生成小说导出ID,
    保存小说导出项目,
    规范化小说导出项目
} from './novelExportStore';
import {
    构建小说导出草稿消息,
    构建小说导出润色消息
} from '../prompts/runtime/novelExport';

type 运行回调 = {
    onProject?: (project: 小说导出项目结构) => void;
    onLog?: (message: string) => void;
};

const 读取错误 = (error: unknown): string => {
    if (!error) return '未知错误';
    if (error instanceof Error) return error.message || '未知错误';
    return String(error);
};

const 去除代码块外壳 = (text: string): string => {
    const source = (text || '').trim();
    const matched = source.match(/^```(?:markdown|md|text)?\s*([\s\S]*?)\s*```$/i);
    return (matched?.[1] || source).trim();
};

const 更新片段 = (
    project: 小说导出项目结构,
    segmentId: string,
    updater: (segment: 小说导出片段结构) => 小说导出片段结构
): 小说导出项目结构 => 规范化小说导出项目({
    ...project,
    updatedAt: Date.now(),
    segments: project.segments.map((segment) => (
        segment.id === segmentId ? updater(segment) : segment
    ))
});

const 计算任务进度 = (
    project: 小说导出项目结构,
    task: 小说导出任务结构
): 小说导出任务结构['progress'] => {
    const target = task.targetLayer;
    const completedSegments = project.segments.filter((segment) => (
        target === 'draft'
            ? Boolean(segment.draftText.trim())
            : Boolean(segment.polishedText.trim())
    )).length;
    const failedSegments = project.segments.filter((segment) => segment.status === 'failed').length;
    const totalSegments = project.segments.length;
    return {
        totalSegments,
        completedSegments,
        failedSegments,
        cursor: task.cursor,
        percent: totalSegments > 0 ? Math.round((completedSegments / totalSegments) * 100) : 0
    };
};

const 追加任务日志 = (task: 小说导出任务结构, message: string): 小说导出任务结构 => ({
    ...task,
    recentLogs: [
        ...(task.recentLogs || []),
        `${new Date().toLocaleTimeString()} ${message}`
    ].slice(-80),
    updatedAt: Date.now()
});

export const 创建小说导出任务 = (
    project: 小说导出项目结构,
    targetLayer: 'draft' | 'polished'
): 小说导出任务结构 => {
    const task: 小说导出任务结构 = {
        id: 生成小说导出ID('novel_export_task'),
        projectId: project.id,
        name: targetLayer === 'draft' ? '批量生成草稿' : '批量润色正文',
        status: 'queued',
        stage: targetLayer === 'draft' ? 'drafting' : 'polishing',
        targetLayer,
        cursor: 0,
        completedSegmentIds: [],
        failedSegmentIds: [],
        recentLogs: [],
        progress: {
            totalSegments: project.segments.length,
            completedSegments: 0,
            failedSegments: 0,
            cursor: 0,
            percent: 0
        },
        createdAt: Date.now(),
        updatedAt: Date.now()
    };
    return {
        ...task,
        progress: 计算任务进度(project, task)
    };
};

export const 生成小说导出片段草稿 = async (params: {
    project: 小说导出项目结构;
    segmentId: string;
    settings: 接口设置结构;
    signal?: AbortSignal;
    callbacks?: 运行回调;
}): Promise<小说导出项目结构> => {
    const apiConfig = 获取小说导出接口配置(params.settings);
    if (!apiConfig) throw new Error('缺少可用的导出小说接口、文章优化接口或主接口配置。');

    const segment = params.project.segments.find((item) => item.id === params.segmentId);
    if (!segment) throw new Error('找不到要生成草稿的片段。');

    let project = 更新片段(params.project, segment.id, (item) => ({
        ...item,
        status: 'drafting',
        lastError: '',
        updatedAt: Date.now()
    }));
    params.callbacks?.onProject?.(project);
    await 保存小说导出项目(project);

    try {
        const style = (segment.style || project.defaultStyle) as 小说导出风格类型;
        const text = await 请求模型文本(apiConfig, 构建小说导出草稿消息({
            projectTitle: project.title,
            segment,
            style,
            customStylePrompt: project.customStylePrompt
        }), {
            temperature: 0.62,
            signal: params.signal,
            errorDetailLimit: 1000
        });
        const draftText = 去除代码块外壳(text);
        if (!draftText) throw new Error('模型返回为空，未生成草稿。');
        project = 更新片段(project, segment.id, (item) => ({
            ...item,
            status: 'drafted',
            draftText,
            lastError: '',
            updatedAt: Date.now()
        }));
        params.callbacks?.onProject?.(project);
        await 保存小说导出项目(project);
        return project;
    } catch (error) {
        project = 更新片段(project, segment.id, (item) => ({
            ...item,
            status: 'failed',
            lastError: 读取错误(error),
            updatedAt: Date.now()
        }));
        params.callbacks?.onProject?.(project);
        await 保存小说导出项目(project);
        throw error;
    }
};

export const 润色小说导出片段 = async (params: {
    project: 小说导出项目结构;
    segmentId: string;
    settings: 接口设置结构;
    signal?: AbortSignal;
    callbacks?: 运行回调;
}): Promise<小说导出项目结构> => {
    const apiConfig = 获取小说导出接口配置(params.settings);
    if (!apiConfig) throw new Error('缺少可用的导出小说接口、文章优化接口或主接口配置。');

    const segment = params.project.segments.find((item) => item.id === params.segmentId);
    if (!segment) throw new Error('找不到要润色的片段。');
    if (!segment.draftText.trim()) throw new Error('该片段还没有草稿，请先生成草稿。');

    let project = 更新片段(params.project, segment.id, (item) => ({
        ...item,
        status: 'polishing',
        lastError: '',
        updatedAt: Date.now()
    }));
    params.callbacks?.onProject?.(project);
    await 保存小说导出项目(project);

    try {
        const style = (segment.style || project.defaultStyle) as 小说导出风格类型;
        const text = await 请求模型文本(apiConfig, 构建小说导出润色消息({
            projectTitle: project.title,
            segment,
            style,
            customStylePrompt: project.customStylePrompt
        }), {
            temperature: 0.72,
            signal: params.signal,
            errorDetailLimit: 1000
        });
        const polishedText = 去除代码块外壳(text);
        if (!polishedText) throw new Error('模型返回为空，未生成润色正文。');
        project = 更新片段(project, segment.id, (item) => ({
            ...item,
            status: 'polished',
            polishedText,
            lastError: '',
            updatedAt: Date.now()
        }));
        params.callbacks?.onProject?.(project);
        await 保存小说导出项目(project);
        return project;
    } catch (error) {
        project = 更新片段(project, segment.id, (item) => ({
            ...item,
            status: 'failed',
            lastError: 读取错误(error),
            updatedAt: Date.now()
        }));
        params.callbacks?.onProject?.(project);
        await 保存小说导出项目(project);
        throw error;
    }
};

export const 执行小说导出批量任务 = async (params: {
    project: 小说导出项目结构;
    task: 小说导出任务结构;
    settings: 接口设置结构;
    signal?: AbortSignal;
    callbacks?: 运行回调;
}): Promise<小说导出项目结构> => {
    let project = 规范化小说导出项目({
        ...params.project,
        tasks: [
            {
                ...params.task,
                status: 'running',
                lastRunAt: Date.now(),
                updatedAt: Date.now()
            },
            ...params.project.tasks.filter((task) => task.id !== params.task.id)
        ]
    });
    await 保存小说导出项目(project);
    params.callbacks?.onProject?.(project);

    let task = project.tasks.find((item) => item.id === params.task.id) || params.task;
    const startIndex = Math.max(0, task.cursor || 0);

    for (let index = startIndex; index < project.segments.length; index += 1) {
        if (params.signal?.aborted) {
            task = 追加任务日志(task, '任务已取消');
            task = {
                ...task,
                status: 'cancelled',
                cursor: index,
                progress: 计算任务进度(project, { ...task, cursor: index }),
                updatedAt: Date.now()
            };
            project = 规范化小说导出项目({
                ...project,
                tasks: [task, ...project.tasks.filter((item) => item.id !== task.id)]
            });
            await 保存小说导出项目(project);
            params.callbacks?.onProject?.(project);
            return project;
        }

        const segment = project.segments[index];
        const alreadyDone = task.targetLayer === 'draft'
            ? Boolean(segment.draftText.trim())
            : Boolean(segment.polishedText.trim());
        if (alreadyDone) {
            task = {
                ...追加任务日志(task, `跳过已完成片段：${segment.title}`),
                cursor: index + 1
            };
            continue;
        }

        try {
            params.callbacks?.onLog?.(`处理片段 ${index + 1}/${project.segments.length}：${segment.title}`);
            project = task.targetLayer === 'draft'
                ? await 生成小说导出片段草稿({
                    project,
                    segmentId: segment.id,
                    settings: params.settings,
                    signal: params.signal,
                    callbacks: params.callbacks
                })
                : await 润色小说导出片段({
                    project,
                    segmentId: segment.id,
                    settings: params.settings,
                    signal: params.signal,
                    callbacks: params.callbacks
                });
            task = {
                ...追加任务日志(task, `完成片段：${segment.title}`),
                cursor: index + 1,
                completedSegmentIds: Array.from(new Set([...task.completedSegmentIds, segment.id])),
                failedSegmentIds: task.failedSegmentIds.filter((id) => id !== segment.id)
            };
        } catch (error) {
            const message = 读取错误(error);
            task = {
                ...追加任务日志(task, `失败片段：${segment.title}｜${message}`),
                cursor: index + 1,
                failedSegmentIds: Array.from(new Set([...task.failedSegmentIds, segment.id])),
                lastError: message
            };
        }

        task = {
            ...task,
            progress: 计算任务进度(project, task),
            updatedAt: Date.now()
        };
        project = 规范化小说导出项目({
            ...project,
            tasks: [task, ...project.tasks.filter((item) => item.id !== task.id)]
        });
        await 保存小说导出项目(project);
        params.callbacks?.onProject?.(project);
    }

    task = {
        ...追加任务日志(task, '任务完成'),
        status: task.failedSegmentIds.length > 0 ? 'failed' : 'completed',
        stage: task.failedSegmentIds.length > 0 ? 'failed' : 'completed',
        completedAt: Date.now(),
        progress: 计算任务进度(project, task),
        updatedAt: Date.now()
    };
    project = 规范化小说导出项目({
        ...project,
        tasks: [task, ...project.tasks.filter((item) => item.id !== task.id)]
    });
    await 保存小说导出项目(project);
    params.callbacks?.onProject?.(project);
    return project;
};
