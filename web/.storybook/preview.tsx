import { useLayoutEffect } from 'react';
import type { Preview } from '@storybook/react-vite';
import '../src/styles/base.css';
import '../src/styles/app.css';
import '../src/styles/editor.css';
import '../src/styles/next-studio.css';
import '../src/styles/workspace-theme.css';
import './catalog.css';

function CatalogFrame({ children, theme }: { children: React.ReactNode; theme: string }) {
  useLayoutEffect(() => {
    document.documentElement.dataset.workspaceTheme = theme;
    return () => { delete document.documentElement.dataset.workspaceTheme; };
  }, [theme]);
  return <main className="catalog-frame"><header className="catalog-notice">CustomCharts 组件开发中心 · 全部为合成测试数据，不连接业务数据库</header>{children}</main>;
}
const preview: Preview = {
  globalTypes: { theme: { description: '工作台主题', toolbar: { icon: 'circlehollow', items: ['light', 'dark'], dynamicTitle: true } } },
  initialGlobals: { theme: 'light' },
  parameters: { layout: 'fullscreen', controls: { expanded: true } },
  decorators: [(Story, context) => <CatalogFrame theme={context.globals.theme}><Story /></CatalogFrame>],
};
export default preview;
