import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  stories: ['../src/stories/**/*.stories.tsx'],
  addons: [],
  framework: { name: '@storybook/react-vite', options: {} },
  core: { disableTelemetry: true },
  // The catalog has no API proxy, production authentication or customer data.
  async viteFinal(config) {
    config.server = { ...config.server, proxy: {} };
    return config;
  },
};
export default config;
