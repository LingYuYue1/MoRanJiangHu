import React from 'react';

type ErrorBoundaryProps = {
    children: React.ReactNode;
};

type ErrorBoundaryState = {
    hasError: boolean;
    errorMessage: string;
    errorStack: string;
};

/**
 * 全局错误边界：捕获子树渲染异常，避免整屏白屏被误认为"闪退"。
 * 提供重试与返回首页操作，尽量保留用户当前会话。
 */
class GlobalErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
    constructor(props: ErrorBoundaryProps) {
        super(props);
        this.state = { hasError: false, errorMessage: '', errorStack: '' };
    }

    static getDerivedStateFromError(error: Error): ErrorBoundaryState {
        return {
            hasError: true,
            errorMessage: error?.message || String(error),
            errorStack: error?.stack || ''
        };
    }

    componentDidCatch(error: Error, info: React.ErrorInfo) {
        console.error('[ErrorBoundary] 捕获未处理异常:', error, info);
    }

    private handleReload = () => {
        this.setState({ hasError: false, errorMessage: '', errorStack: '' });
        window.location.reload();
    };

    private handleReset = () => {
        this.setState({ hasError: false, errorMessage: '', errorStack: '' });
    };

    render() {
        if (!this.state.hasError) return this.props.children;

        return (
            <div style={{
                position: 'fixed', inset: 0, zIndex: 99999,
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                background: '#0E0D0B', color: '#E6E6E6',
                fontFamily: 'system-ui, -apple-system, sans-serif',
                padding: '24px', textAlign: 'center', boxSizing: 'border-box', overflow: 'auto'
            }}>
                <div style={{ maxWidth: '560px', width: '100%' }}>
                    <div style={{ fontSize: '48px', marginBottom: '16px' }}>⚠️</div>
                    <h2 style={{ margin: '0 0 8px', fontSize: '20px', color: '#E6C86E' }}>
                        遇到了一点意外
                    </h2>
                    <p style={{ margin: '0 0 20px', fontSize: '14px', color: '#999', lineHeight: 1.6 }}>
                        应用遇到了一个未预期的问题。你可以尝试重新加载页面，通常可以继续游戏。
                    </p>

                    {this.state.errorMessage && (
                        <details style={{
                            margin: '0 0 20px', textAlign: 'left',
                            background: 'rgba(255,255,255,0.04)', borderRadius: '8px', padding: '12px',
                            fontSize: '12px', color: '#888', maxHeight: '200px', overflow: 'auto'
                        }}>
                            <summary style={{ cursor: 'pointer', color: '#aaa' }}>错误详情</summary>
                            <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all', marginTop: '8px' }}>
                                {this.state.errorMessage}
                                {this.state.errorStack ? `\n\n${this.state.errorStack}` : ''}
                            </pre>
                        </details>
                    )}

                    <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
                        <button
                            onClick={this.handleReload}
                            style={{
                                padding: '10px 24px', fontSize: '14px', cursor: 'pointer',
                                background: '#E6C86E', color: '#1A1A1A', border: 'none',
                                borderRadius: '6px', fontWeight: 600
                            }}
                        >
                            重新加载
                        </button>
                        <button
                            onClick={this.handleReset}
                            style={{
                                padding: '10px 24px', fontSize: '14px', cursor: 'pointer',
                                background: 'transparent', color: '#E6E6E6', border: '1px solid #555',
                                borderRadius: '6px'
                            }}
                        >
                            尝试恢复
                        </button>
                    </div>
                </div>
            </div>
        );
    }
}

export default GlobalErrorBoundary;
