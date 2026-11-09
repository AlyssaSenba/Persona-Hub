import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// vitest 的 globals 关闭时，Testing Library 不会自动注册 cleanup；显式清掉 DOM。
afterEach(cleanup);
