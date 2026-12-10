import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/tailwind.css';
import App from './App';
import GlobalErrorBoundary from './components/ui/GlobalErrorBoundary';
import { installGlobalErrorHandler } from './utils/globalErrorHandler';

// 在渲染前安装全局错误捕获，尽早接管未处理异常
installGlobalErrorHandler();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <GlobalErrorBoundary>
      <App />
    </GlobalErrorBoundary>
  </React.StrictMode>
);
