import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { createWebLab } from './webLab';
import './styles.css';

window.lab = createWebLab();

// 本地单用户应用：失败不自动重试（重试只会让“服务没起来”更慢），
// 窗口聚焦也不主动重拉，避免切回窗口时把表单上的草稿打乱。
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 0,
      refetchOnWindowFocus: false,
      staleTime: 10_000,
    },
  },
});

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
