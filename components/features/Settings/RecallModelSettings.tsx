import React, { useEffect, useMemo, useState } from 'react';
import { 接口设置结构, 单接口配置结构, 功能模型占位配置结构 } from '../../../types';
import GameButton from '../../ui/GameButton';
import ToggleSwitch from '../../ui/ToggleSwitch';
import InlineSelect from '../../ui/InlineSelect';
import { 规范化接口设置 } from '../../../utils/apiConfig';
import { 构建拉列表请求头, 应用本站中转 } from '../../../utils/requestHeaders';

interface Props {
    settings: 接口设置结构;
    onSave: (settings: 接口设置结构) => void;
}

const RecallModelSettings: React.FC<Props> = ({ settings, onSave }) => {
    const [form, setForm] = useState<接口设置结构>(() => 规范化接口设置(settings));
    const [modelOptions, setModelOptions] = useState<string[]>([]);
    const [loadingModels, setLoadingModels] = useState(false);
    const [message, setMessage] = useState('');
    const [showSuccess, setShowSuccess] = useState(false);

    useEffect(() => {
        const normalized = 规范化接口设置(settings);
        setForm(normalized);
        setModelOptions([]);
    }, [settings]);

    const activeConfig = useMemo<单接口配置结构 | null>(() => {
        if (!form.configs.length) return null;
        const selected = form.configs.find((cfg) => cfg.id === form.activeConfigId);
        return selected || form.configs[0] || null;
    }, [form.activeConfigId, form.configs]);

    const 主剧情解析模型 = useMemo(() => {
        return (form.功能模型占位.主剧情使用模型 || '').trim();
    }, [form.功能模型占位.主剧情使用模型]);

    const 独立模型开启 = Boolean(form.功能模型占位.剧情回忆独立模型开关);
    const 独立API地址 = (form.功能模型占位.剧情回忆API地址 || '').trim();
    const 独立API密钥 = (form.功能模型占位.剧情回忆API密钥 || '').trim();
    const 方案ID = (form.功能模型占位.剧情回忆方案ID || '').trim();
    const 选中方案 = 方案ID ? form.configs.find((cfg) => cfg.id === 方案ID) || null : null;

    const updatePlaceholder = <K extends keyof 功能模型占位配置结构>(key: K, value: 功能模型占位配置结构[K]) => {
        setForm(prev => ({
            ...prev,
            功能模型占位: {
                ...prev.功能模型占位,
                [key]: value
            }
        }));
    };

    const fetchModelsFromCurrentConfig = async (): Promise<string[] | null> => {
        const resolvedBaseUrl = 选中方案?.baseUrl || (独立模型开启 && 独立API地址
            ? 独立API地址
            : (activeConfig?.baseUrl || ''));
        const resolvedApiKey = 选中方案?.apiKey || (独立模型开启 && 独立API密钥
            ? 独立API密钥
            : (activeConfig?.apiKey || ''));
        if (!resolvedApiKey || !resolvedBaseUrl) {
            setMessage('请先填写可用的 API Key 与 Base URL（支持独立密钥）。');
            return null;
        }
        let 拉列表失败原因 = '';
        try {
            const base = resolvedBaseUrl.replace(/\/+$/, '');
            const normalized = base.replace(/\/v1$/i, '');
            const candidateUrls = Array.from(new Set([
                `${normalized}/v1/models`,
                `${normalized}/models`,
                `${base}/models`
            ]));
            for (const url of candidateUrls) {
                const res = await fetch(应用本站中转(url), {
                    headers: 构建拉列表请求头(settings, resolvedBaseUrl, resolvedApiKey, 选中方案?.自定义请求头 || form.功能模型占位.剧情回忆自定义请求头 || '')
                });
                if (!res.ok) {
                    const errBody = await res.text().catch(() => '');
                    拉列表失败原因 = `HTTP ${res.status}${errBody ? `：${errBody.slice(0, 200)}` : ''}`;
                    continue;
                }
                const data = await res.json();
                if (data && Array.isArray(data.data)) {
                    return data.data.map((m: any) => m?.id).filter(Boolean);
                }
            }
            setMessage(`获取失败：${拉列表失败原因 || '返回格式里没有 data 数组'}`);
            return null;
        } catch (e: any) {
            setMessage(`获取失败：网络错误 ${e?.message || e}${拉列表失败原因 ? `（末次：${拉列表失败原因}）` : ''}`);
            return null;
        }
    };

    const handleFetchModels = async () => {
        setLoadingModels(true);
        setMessage('');
        const models = await fetchModelsFromCurrentConfig();
        if (models) {
            setModelOptions(models);
            setMessage('剧情回忆模型列表获取成功。');
        }
        setLoadingModels(false);
    };

    const handleToggleIndependent = (checked: boolean) => {
        setForm(prev => {
            const currentModel = (prev.功能模型占位.剧情回忆使用模型 || '').trim();
            return {
                ...prev,
                功能模型占位: {
                    ...prev.功能模型占位,
                    剧情回忆独立模型开关: checked,
                    剧情回忆使用模型: checked ? (currentModel || 主剧情解析模型 || '') : ''
                }
            };
        });
    };

    const handleSave = () => {
        if (独立模型开启 && !(form.功能模型占位.剧情回忆使用模型 || '').trim()) {
            setMessage('已开启剧情回忆独立模型，请先获取列表并选择模型。');
            return;
        }
        const normalized = 规范化接口设置(form);
        onSave(normalized);
        setForm(normalized);
        setShowSuccess(true);
        setTimeout(() => setShowSuccess(false), 2000);
    };

    const recallModelValue = (form.功能模型占位.剧情回忆使用模型 || '').trim();
    const recallModelDisplay = 独立模型开启 ? recallModelValue : 主剧情解析模型;
    const selectOptions = Array.from(
        new Set(
            [
                ...modelOptions,
                recallModelValue,
                主剧情解析模型
            ]
                .map(item => (item || '').trim())
                .filter(Boolean)
        )
    );

    return (
        <div className="space-y-6 text-sm animate-fadeIn">
            <div className="flex justify-between items-center border-b border-wuxia-gold/30 pb-3 mb-6">
                <h3 className="text-wuxia-gold font-serif font-bold text-xl">剧情回忆模型</h3>
            </div>

            <div className="rounded-md border border-wuxia-gold/20 bg-black/25 p-4 space-y-4">
                <div className="text-[11px] text-gray-400">
                    当前启用接口配置：{activeConfig?.名称 || '未配置'}。可为剧情回忆单独指定 Base URL 与 API Key；留空时复用主配置。
                </div>

                <label className="flex items-center justify-between gap-3 text-xs text-gray-300">
                    <span>开启剧情回忆独立模型</span>
                    <ToggleSwitch
                        checked={独立模型开启}
                        onChange={handleToggleIndependent}
                        ariaLabel="切换剧情回忆独立模型"
                    />
                </label>

                <div className="flex gap-3 items-end">
                    <div className="flex-1 space-y-1">
                        <label className="text-xs text-gray-300">剧情回忆使用模型</label>
                        <InlineSelect
                            value={recallModelDisplay}
                            options={selectOptions.map((model) => ({
                                value: model,
                                label: model
                            }))}
                            onChange={(model) => updatePlaceholder('剧情回忆使用模型', model)}
                            disabled={!独立模型开启 || selectOptions.length === 0}
                            placeholder={!独立模型开启
                                ? `跟随主剧情模型：${主剧情解析模型 || '未设置'}`
                                : (selectOptions.length ? '请选择模型' : '请先点击获取列表')}
                            buttonClassName={独立模型开启
                                ? 'bg-black/50 border-gray-600 py-2.5'
                                : 'bg-black/30 border-gray-700 py-2.5'}
                        />
                    </div>
                    <GameButton
                        onClick={handleFetchModels}
                        variant="secondary"
                        className="px-4 py-2 text-xs"
                        disabled={loadingModels}
                    >
                        {loadingModels ? '...' : '获取列表'}
                    </GameButton>
                </div>
                <div className="space-y-1">
                    <label className="text-xs text-gray-300">接口方案</label>
                    <InlineSelect
                        value={方案ID}
                        options={[
                            { value: '', label: `跟随主剧情（${activeConfig?.名称 || '未配置'}）` },
                            ...form.configs.map((cfg) => ({ value: cfg.id, label: cfg.名称 }))
                        ]}
                        onChange={(value) => updatePlaceholder('剧情回忆方案ID', value)}
                        disabled={!独立模型开启}
                        placeholder="选择接口方案"
                        buttonClassName={独立模型开启
                            ? 'bg-black/50 border-gray-600 py-2.5'
                            : 'bg-black/30 border-gray-700 py-2.5'}
                        />
                    <div className="text-[11px] text-gray-500">
                        选中方案后自动用它的地址、密钥与请求头，下面两栏留空即可。
                    </div>
                </div>
                <div className="space-y-1">
                    <label className="text-xs text-gray-300">剧情回忆独立 API 地址（可选）</label>
                    <input
                        type="text"
                        value={form.功能模型占位.剧情回忆API地址 || ''}
                        onChange={(e) => updatePlaceholder('剧情回忆API地址', e.target.value)}
                        placeholder={activeConfig?.baseUrl || '留空则复用主剧情 Base URL'}
                        disabled={!独立模型开启}
                        className={`w-full border p-2 text-white rounded-md outline-none ${
                            独立模型开启
                                ? 'bg-black/50 border-gray-700 focus:border-wuxia-gold'
                                : 'bg-black/30 border-gray-800 text-gray-400'
                        }`}
                    />
                    <div className="text-[11px] text-gray-500">
                        留空则复用主剧情 Base URL；填写后仅剧情回忆请求改用此地址。
                    </div>
                </div>
                <div className="space-y-1">
                    <label className="text-xs text-gray-300">剧情回忆独立 API 密钥（可选）</label>
                    <input
                        type="password"
                        value={form.功能模型占位.剧情回忆API密钥 || ''}
                        onChange={(e) => updatePlaceholder('剧情回忆API密钥', e.target.value)}
                        placeholder={activeConfig?.apiKey ? '留空则复用主剧情 API Key' : 'sk-...'}
                        disabled={!独立模型开启}
                        className={`w-full border p-2 text-white rounded-md outline-none ${
                            独立模型开启
                                ? 'bg-black/50 border-gray-700 focus:border-wuxia-gold'
                                : 'bg-black/30 border-gray-800 text-gray-400'
                        }`}
                    />
                    <div className="text-[11px] text-gray-500">
                        留空则复用主剧情 API Key；填写后剧情回忆请求优先使用该密钥。
                    </div>
                </div>

                <div className="space-y-1">
                    <label className="text-xs text-gray-300">剧情回忆独立自定义请求头（可选）</label>
                    <textarea
                        value={form.功能模型占位.剧情回忆自定义请求头 || ''}
                        onChange={(e) => updatePlaceholder('剧情回忆自定义请求头', e.target.value)}
                        placeholder={'一行一条，格式 Key: Value\n例如  x-api-key: sk-xxx'}
                        rows={2}
                        disabled={!独立模型开启}
                        className={`w-full border p-2 text-white rounded-md outline-none resize-y font-mono text-xs ${
                            独立模型开启
                                ? 'bg-black/50 border-gray-700 focus:border-cyan-400'
                                : 'bg-black/30 border-gray-800 text-gray-400'
                        }`}
                    />
                    <div className="text-[11px] text-gray-500">
                        一行一条 Key: Value。留空则按同域名接口配置自动继承；OpenCode 的会话头会自动补齐，不用手填。
                    </div>
                </div>

                {!独立模型开启 && (
                    <div className="text-[11px] text-gray-400">
                        当前状态：剧情回忆检索关闭
                    </div>
                )}
            </div>

            <div className="rounded-md border border-wuxia-cyan/25 bg-black/20 p-4 space-y-4">
                <div className="text-xs text-wuxia-cyan font-bold">剧情回忆检索策略（本地设置）</div>

                <label className="flex items-center justify-between gap-3 text-xs text-gray-300">
                    <span>静默操作（不弹确认，自动附加回忆）</span>
                    <ToggleSwitch
                        checked={Boolean(form.功能模型占位.剧情回忆静默确认)}
                        onChange={(next) => updatePlaceholder('剧情回忆静默确认', next)}
                        ariaLabel="切换剧情回忆静默操作"
                    />
                </label>

                <div className="space-y-1">
                    <label className="text-xs text-gray-300">完整原文回忆条数（最近 N 条）</label>
                    <input
                        type="number"
                        min={1}
                        max={100}
                        value={Number(form.功能模型占位.剧情回忆完整原文条数N || 20)}
                        onChange={(e) => updatePlaceholder('剧情回忆完整原文条数N', Math.max(1, Number(e.target.value) || 20))}
                        className="w-full bg-black/50 border border-gray-700 p-2 text-white rounded-md outline-none focus:border-wuxia-gold"
                    />
                </div>

                <div className="space-y-1">
                    <label className="text-xs text-gray-300">在第几回合前不触发剧情回忆检索</label>
                    <input
                        type="number"
                        min={1}
                        max={9999}
                        value={Number(form.功能模型占位.剧情回忆最早触发回合 || 10)}
                        onChange={(e) => updatePlaceholder('剧情回忆最早触发回合', Math.max(1, Number(e.target.value) || 10))}
                        className="w-full bg-black/50 border border-gray-700 p-2 text-white rounded-md outline-none focus:border-wuxia-gold"
                    />
                    <div className="text-[11px] text-gray-500">
                        例如填写 6，则回合 1-5 不调用剧情回忆 API，从第 6 回合开始启用。
                    </div>
                </div>
            </div>

            {message && <p className="text-xs text-wuxia-cyan animate-pulse">{message}</p>}

            <div className="pt-6 border-t border-wuxia-gold/20 mt-8">
                <GameButton onClick={handleSave} variant="primary" className="w-full">
                    {showSuccess ? '✔ 配置已保存' : '保存设置'}
                </GameButton>
            </div>
        </div>
    );
};

export default RecallModelSettings;
