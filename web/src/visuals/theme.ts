// 配色方案和图表的底色、文字色。分类色的顺序经过色弱可分辨性校验，不要随意打乱。
import type { ReportTheme } from '../../../shared/types.ts';

export interface Palette {
  id: string;
  name: string;
  light: string[];
  dark: string[];
}

// 同一组八个色相，浅色和深色各有一档；几套方案只是起始颜色不同（相邻关系不变）
const HUES_LIGHT = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
const HUES_DARK = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'];
const rotate = (arr: string[], n: number) => arr.map((_v, i) => arr[(i + n) % arr.length]!);

export const PALETTES: Palette[] = [
  { id: 'textile', name: '纺织靛蓝', light: ['#2a78d6', '#eb6834'], dark: ['#3987e5', '#d95926'] },
  { id: 'default', name: '默认', light: HUES_LIGHT, dark: HUES_DARK },
  { id: 'warm', name: '暖橙', light: rotate(HUES_LIGHT, 1), dark: rotate(HUES_DARK, 1) },
  { id: 'aqua', name: '青绿', light: rotate(HUES_LIGHT, 2), dark: rotate(HUES_DARK, 2) },
  { id: 'violet', name: '紫罗兰', light: rotate(HUES_LIGHT, 6), dark: rotate(HUES_DARK, 6) },
  {
    id: 'mono',
    name: '蓝色系（单色）',
    light: ['#2a78d6', '#86b6ef', '#184f95', '#5598e7', '#0d366b', '#9ec5f4', '#256abf', '#6da7ec'],
    dark: ['#3987e5', '#9ec5f4', '#1c5cab', '#6da7ec', '#cde2fb', '#256abf', '#86b6ef', '#5598e7'],
  },
];

export interface ChartTheme {
  mode: 'light' | 'dark';
  colors: string[];
  /** 画布底色 */
  page: string;
  /** 视觉对象底色 */
  surface: string;
  text: string;
  text2: string;
  muted: string;
  grid: string;
  axis: string;
  border: string;
  /** 表头、悬停等的浅底 */
  wash: string;
  accent: string;
  /** 连续色阶（浅→深） */
  ramp: string[];
}

const RAMP = ['#cde2fb', '#b7d3f6', '#9ec5f4', '#86b6ef', '#6da7ec', '#5598e7', '#3987e5', '#2a78d6', '#256abf', '#1c5cab', '#184f95', '#104281', '#0d366b'];

const DESKTOP_READER_SURFACES = {
  page: '#f3f4f4',
  text: '#222a30',
  text2: '#505b63',
  muted: '#606b72',
  grid: '#e5e8e7',
  axis: '#aeb6b9',
  border: '#dce0df',
  wash: '#eef0ef',
};

export function themeOf(theme: ReportTheme | undefined, desktopReader = false): ChartTheme {
  const mode = theme?.mode === 'dark' ? 'dark' : 'light';
  const palette = PALETTES.find((p) => p.id === theme?.palette) ?? PALETTES[0]!;
  if (mode === 'dark' && palette.id === 'textile') {
    return {
      mode, colors: palette.dark, page: '#101D35', surface: '#192B45',
      text: '#EDF3FA', text2: '#A9B9CE', muted: '#A9B9CE',
      grid: '#2A3E58', axis: '#48607C', border: '#30445F',
      wash: '#203650', accent: '#53C7E8', ramp: [...RAMP].reverse(),
    };
  }
  if (mode === 'dark') {
    return {
      mode,
      colors: palette.dark,
      page: '#0d0d0d',
      surface: '#1a1a19',
      text: '#f0efec',
      text2: '#c3c2b7',
      muted: '#898781',
      grid: '#2c2c2a',
      axis: '#383835',
      border: 'rgba(255,255,255,0.10)',
      wash: '#242422',
      accent: '#3987e5',
      ramp: [...RAMP].reverse(),
    };
  }
  return {
    mode,
    colors: palette.light,
    page: '#f4f3f0',
    surface: '#ffffff',
    text: '#0b0b0b',
    text2: '#52514e',
    muted: '#898781',
    grid: '#e9e8e3',
    axis: '#c3c2b7',
    border: 'rgba(11,11,11,0.09)',
    wash: '#f6f5f2',
    accent: '#2a78d6',
    ramp: RAMP,
    ...(desktopReader && theme?.palette !== 'textile' ? DESKTOP_READER_SURFACES : {}),
  };
}

/** 颜色用完后不再生成新色相，而是按顺序循环（同时图例和提示仍然给出名字） */
export const colorAt = (colors: string[], i: number) => colors[i % colors.length]!;

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return [0, 0, 0];
  return [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)];
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const c = (x: number, y: number) => Math.round(x + (y - x) * t);
  return `#${[c(r1, r2), c(g1, g2), c(b1, b2)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** 不改色块本身，在黑白文字中选择对比度更高的一种（不透明 sRGB 背景）。 */
export function inkOn(hex: string): string {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const blackContrast = (lum + 0.05) / 0.05;
  const whiteContrast = 1.05 / (lum + 0.05);
  return blackContrast >= whiteContrast ? '#000000' : '#ffffff';
}
