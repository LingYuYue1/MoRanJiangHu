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

const NovelExportApiSettings: React.FC<Props> = ({ settings, onSave }) => {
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
        return (activeConfig?.model || '').trim() || (form.功能模型占位.主剧情使用模型 || '').trim();
    }, [activeConfig?.model, form.功能模型占位.主剧情使用模型]);

    const 独立接口开启 = Boolean(form.功能模型占位.小说导出独立模型开关);
    const 独立API地址 = (form.功能模型占位.小说导出API地址 || '').trim();
    const 独立API密钥 = (form.功能模型占位.小说导出API密钥 || '').trim();
    const 方案ID = (form.功能模型占位.小说导出方案ID || '').trim();
    const 选中方案 = 方案ID ? form.configs.find((cfg) => cfg.id === 方案ID) || null : null;
    const modelValue = (form.功能模型占位.小说导出使用模型 || '').trim();

    const updatePlaceholder = <K extends keyof 功能模型占位配置结构>(key: K, value: 功能模型占位配置结构[K]) => {
        setForm((prev) => ({
            ...prev,
            功能模型占位: {
                ...prev.功能模型占位,
                [key]: value
            }
        }));
    };

    const fetchModelsFromResolvedConfig = async (): Promise<string[] | null> => {
        const resolvedBaseUrl = 选中方案?.baseUrl || 独立API地址 || (activeConfig?.baseUrl || '');
        const resolvedApiKey = 选中方案?.apiKey || 独立API密钥 || (activeConfig?.apiKey || '');
        if (!resolvedBaseUrl || !resolvedApiKey) {
            setMessage('请先填写主接口或导出小说独立接口的 API 地址和密钥。');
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
                    headers: 构建拉列表请求头(settings, resolvedBaseUrl, resolvedApiKey, 选中方案?.自定义请求头 || form.功能模型占位.小说导出自定义请求头 || '')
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
            setMessage('获取失败：返回格式错误。也可以直接手填模型名。');
            return null;
        } catch (e: any) {
            setMessage(`获取失败：${e.message}。也可以直接手填模型名。`);
            return null;
        }
    };

    const handleFetchModels = async () => {
        setLoadingModels(true);
        setMessage('');
        const models = await fetchModelsFromResolvedConfig();
        if (models) {
            setModelOptions(models);
            setMessage('导出小说模型列表获取成功。');
        }
        setLoadingModels(false);
    };

    const handleToggleIndependent = (checked: boolean) => {
        setForm((prev) => {
            const currentModel = (prev.功能模型占位.小说导出使用模型 || '').trim();
            return {
                ...prev,
                功能模型占位: {
                    ...prev.功能模型占位,
                    小说导出独立模型开关: checked,
                    小说导出使用模型: checked ? (currentModel || 主剧情解析模型 || '') : currentModel
                }
            };
        });
    };

    const handleSave = () => {
        if (独立接口开启) {
            if (!modelValue) {
                setMessage('请填写或选择导出小说使用模型。');
                return;
            }
        }
        const normalized = 规范化接口设置(form);
        onSave(normalized);
        setForm(normalized);
        setShowSuccess(true);
        window.setTimeout(() => setShowSuccess(false), 2000);
    };

    const selectOptions = Array.from(new Set([...modelOptions, modelValue].map((item) => (item || '').trim()).filter(Boolean)));

    return (
        <div className="space-y-6 text-sm animate-fadeIn">
            <div className="flex items-center justify-between border-b border-wuxia-gold/30 pb-3 mb-6">
                <div>
                    <h3 className="text-wuxia-gold font-serif font-bold text-xl">导出小说接口</h3>
                    <div className="mt-1 text-xs text-gray-400">
                        草稿生成与润色优先使用这里的独立 API；未启用时回退到文章优化接口，再回退到主接口。
                    </div>
                </div>
            </div>

            <div className="rounded-md border border-wuxia-gold/20 bg-black/25 p-4 space-y-4">
                <div className="text-[11px] text-gray-400">
                    当前主接口：{activeConfig?.名称 || '未配置'}。建议给导出小说单独配置长上下文或高输出上限模型。
                </div>
                <div className="text-[11px] text-gray-500">
                    独立 API 地址和密钥都可以留空，留空时会自动复用主接口的 Base URL 和 API Key。
                </div>

                <label className="flex items-center justify-between gap-3 text-xs text-gray-300">
                    <span>启用导出小说独立接口</span>
                    <ToggleSwitch
                        checked={独立接口开启}
                        onChange={handleToggleIndependent}
                        ariaLabel="切换导出小说独立接口"
                    />
                </label>

                <div className="space-y-1">
                    <label className="text-xs text-gray-300">接口方案</label>
                    <InlineSelect
                        value={方案ID}
                        options={[
                            { value: '', label: `跟随主剧情（${activeConfig?.名称 || '未配置'}）` },
                            ...form.configs.map((cfg) => ({ value: cfg.id, label: cfg.名称 }))
                        ]}
                        onChange={(value) => updatePlaceholder('小说导出方案ID', value)}
                        disabled={!独立接口开启}
                        placeholder="选择接口方案"
                        buttonClassName={独立接口开启
                            ? 'bg-black/50 border-gray-600 py-2.5'
                            : 'bg-black/30 border-gray-700 py-2.5'}
                        />
                    <div className="text-[11px] text-gray-500">
                        选中方案后自动用它的地址、密钥与请求头，下面两栏留空即可。
                    </div>
                </div>
                <div className="space-y-1">
                    <label className="text-xs text-gray-300">导出小说独立 API 地址</label>
                    <input
                        type="text"
                        value={form.功能模型占位.小说导出API地址 || ''}
                        onChange={(e) => updatePlaceholder('小说导出API地址', e.target.value)}
                        placeholder={activeConfig?.baseUrl || 'https://your-endpoint/v1'}
                        disabled={!独立接口开启}
                        className={`w-full border p-2 text-white rounded-md outline-none ${
                            独立接口开启
                                ? 'bg-black/50 border-gray-700 focus:border-wuxia-gold'
                                : 'bg-black/30 border-gray-800 text-gray-400'
                        }`}
                    />
                    <div className="text-[11px] text-gray-500">
                        留空则复用主接口 Base URL。
                    </div>
                </div>

                <div className="space-y-1">
                    <label className="text-xs text-gray-300">导出小说独立 API 密钥</label>
                    <input
                        type="password"
                        value={form.功能模型占位.小说导出API密钥 || ''}
                        onChange={(e) => updatePlaceholder('小说导出API密钥', e.target.value)}
                        placeholder="sk-..."
                        disabled={!独立接口开启}
                        className={`w-full border p-2 text-white rounded-md outline-none ${
                            独立接口开启
                                ? 'bg-black/50 border-gray-700 focus:border-wuxia-gold'
                                : 'bg-black/30 border-gray-800 text-gray-400'
                        }`}
                        />
                    <div className="text-[11px] text-gray-500">
                        留空则复用主接口 API Key。
                    </div>
                </div>

                <div className="space-y-1">
                    <label className="text-xs text-gray-300">小说导出独立自定义请求头（可选）</label>
                    <textarea
                        value={form.功能模型占位.小说导出自定义请求头 || ''}
                        onChange={(e) => updatePlaceholder('小说导出自定义请求头', e.target.value)}
                        placeholder={'一行一条，格式 Key: Value\n例如  x-api-key: sk-xxx'}
                        rows={2}
                        disabled={!独立接口开启}
                        className={`w-full border p-2 text-white rounded-md outline-none resize-y font-mono text-xs ${
                            独立接口开启
                                ? 'bg-black/50 border-gray-700 focus:border-cyan-400'
                                : 'bg-black/30 border-gray-800 text-gray-400'
                        }`}
                    />
                    <div className="text-[11px] text-gray-500">
                        一行一条 Key: Value。留空则按同域名接口配置自动继承；OpenCode 的会话头会自动补齐，不用手填。
                    </div>
                </div>

                <div className="space-y-2">
                    <div className="flex gap-3 items-end">
                        <div className="flex-1 space-y-1">
                            <label className="text-xs text-gray-300">导出小说使用模型</label>
                            <input
                                type="text"
                                value={form.功能模型占位.小说导出使用模型 || ''}
                                onChange={(e) => updatePlaceholder('小说导出使用模型', e.target.value)}
                                placeholder={主剧情解析模型 || '例如 gpt-4.1 / deepseek-chat'}
                                disabled={!独立接口开启}
                                className={`w-full border p-2 text-white rounded-md outline-none ${
                                    独立接口开启
                                        ? 'bg-black/50 border-gray-700 focus:border-wuxia-gold'
                                        : 'bg-black/30 border-gray-800 text-gray-400'
                                }`}
                            />
                        </div>
                        <GameButton
                            onClick={handleFetchModels}
                            variant="secondary"
                            className="px-4 py-2 text-xs"
                            disabled={loadingModels || !独立接口开启}
                        >
                            {loadingModels ? '...' : '获取列表'}
                        </GameButton>
                    </div>
                    {selectOptions.length > 0 && (
                        <InlineSelect
                            value={modelValue}
                            options={selectOptions.map((model) => ({ value: model, label: model }))}
                            onChange={(model) => updatePlaceholder('小说导出使用模型', model)}
                            disabled={!独立接口开启}
                            placeholder="从已获取列表选择模型"
                            buttonClassName="bg-black/40 border-gray-700 py-2.5"
                        />
                    )}
                </div>

                {!独立接口开启 && (
                    <div className="rounded border border-gray-800 bg-black/30 px-3 py-2 text-[11px] leading-6 text-gray-500">
                        当前状态：导出小说将使用文章优化接口；文章优化未启用时使用主接口。
                    </div>
                )}
            </div>

            {message && (
                <div className="rounded-md border border-wuxia-cyan/20 bg-wuxia-cyan/10 px-3 py-2 text-xs text-wuxia-cyan">
                    {message}
                </div>
            )}

            <div className="pt-6 border-t border-wuxia-gold/20 mt-8">
                <GameButton onClick={handleSave} variant="primary" className="w-full">
                    {showSuccess ? '✔ 配置已保存' : '保存导出小说接口'}
                </GameButton>
            </div>
        </div>
    );
};

export default NovelExportApiSettings;
