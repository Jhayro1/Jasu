export type ThemeId = 'mono' | 'night' | 'canopy' | 'nebula' | 'doko' | 'doko-night' | 'custom';

export interface ThemeValues {
  '--bg-900': string;
  '--bg-850': string;
  '--bg-800': string;
  '--bg-700': string;
  '--bg-600': string;
  '--bg-500': string;
  '--accent': string;
  '--accent-dim': string;
  '--accent-strong': string;
  '--success': string;
  '--warning': string;
  '--error': string;
  '--info': string;
  '--text-primary': string;
  '--text-secondary': string;
  '--text-tertiary': string;
  '--text-code': string;
  '--border-soft': string;
  '--border-strong': string;
  '--shadow-soft': string;
  '--overlay': string;
  '--row-border': string;
  '--control-text': string;
  '--grid-line': string;
  '--node-connected': string;
}

export interface ThemePreset {
  id: Exclude<ThemeId, 'custom'>;
  name: string;
  description: string;
  scheme: 'light' | 'dark';
  swatches: string[];
  values: ThemeValues;
}

export interface CustomThemeInput {
  canvas: string;
  shell: string;
  surface: string;
  raised: string;
  text: string;
  muted: string;
  accent: string;
  code: string;
  success: string;
  warning: string;
  error: string;
  info: string;
}

export interface CustomColorField {
  key: keyof CustomThemeInput;
  label: string;
  help: string;
}

const themeStorageKey = 'jasu.theme';
const legacyThemeStorageKey = 'pgvault.theme';
const customStorageKey = 'jasu.theme.custom';
export const themeChangedEvent = 'jasu:theme-changed';

export const customColorFields: CustomColorField[] = [
  { key: 'canvas', label: 'Canvas', help: 'Fondo principal' },
  { key: 'shell', label: 'Shell', help: 'Barras y base' },
  { key: 'surface', label: 'Surface', help: 'Paneles' },
  { key: 'raised', label: 'Raised', help: 'Hover y capas' },
  { key: 'text', label: 'Text', help: 'Texto principal' },
  { key: 'muted', label: 'Muted', help: 'Texto secundario' },
  { key: 'accent', label: 'Accent', help: 'Acciones y foco' },
  { key: 'code', label: 'Code', help: 'SQL y valores' },
  { key: 'success', label: 'Success', help: 'Estados OK' },
  { key: 'warning', label: 'Warning', help: 'Alertas' },
  { key: 'error', label: 'Error', help: 'Errores' },
  { key: 'info', label: 'Info', help: 'Datos auxiliares' },
];

export const defaultCustomTheme: CustomThemeInput = {
  canvas: '#101214',
  shell: '#15191d',
  surface: '#1b2126',
  raised: '#263039',
  text: '#f3f6f7',
  muted: '#a9b4b9',
  accent: '#32d3a2',
  code: '#f4c95d',
  success: '#5ee2a0',
  warning: '#f4c95d',
  error: '#ff6b7a',
  info: '#9eb7ff',
};

export const themePresets: ThemePreset[] = [
  // Los dos temas `doko` existen para que Jasu no parezca una aplicación
  // prestada cuando se sirve dentro de ese panel. Son su paleta: neutros puros,
  // sin tinte de color, y el acento es el mismo contraste invertido que usa en
  // sus botones primarios.
  {
    id: 'doko',
    name: 'Doko',
    description: 'Neutros claros, a juego con el panel de Doko.',
    scheme: 'light',
    swatches: ['#ffffff', '#252525', '#343434'],
    values: {
      '--bg-900': '#ffffff',
      '--bg-850': '#fafafa',
      '--bg-800': '#ffffff',
      '--bg-700': '#f7f7f7',
      '--bg-600': '#ededed',
      '--bg-500': '#e0e0e0',
      '--accent': '#343434',
      '--accent-dim': 'rgba(37, 37, 37, 0.08)',
      '--accent-strong': '#111111',
      '--success': '#177d5a',
      '--warning': '#a16207',
      '--error': '#c33a3a',
      '--info': '#2f5fb5',
      '--text-primary': '#252525',
      '--text-secondary': '#606060',
      '--text-tertiary': '#8e8e8e',
      '--text-code': '#252525',
      '--border-soft': 'rgba(37, 37, 37, 0.12)',
      '--border-strong': 'rgba(37, 37, 37, 0.28)',
      '--shadow-soft': 'rgba(37, 37, 37, 0.10)',
      '--overlay': 'rgba(37, 37, 37, 0.45)',
      '--row-border': 'rgba(37, 37, 37, 0.06)',
      '--control-text': '#ffffff',
      '--grid-line': 'rgba(37, 37, 37, 0.07)',
      '--node-connected': 'rgba(37, 37, 37, 0.35)',
    },
  },
  {
    id: 'doko-night',
    name: 'Doko oscuro',
    description: 'Neutros oscuros, a juego con el panel de Doko.',
    scheme: 'dark',
    swatches: ['#252525', '#fafafa', '#434343'],
    values: {
      '--bg-900': '#252525',
      '--bg-850': '#2b2b2b',
      '--bg-800': '#343434',
      '--bg-700': '#3b3b3b',
      '--bg-600': '#434343',
      '--bg-500': '#525252',
      '--accent': '#eaeaea',
      '--accent-dim': 'rgba(250, 250, 250, 0.10)',
      '--accent-strong': '#ffffff',
      '--success': '#4ade80',
      '--warning': '#fbbf24',
      '--error': '#f87171',
      '--info': '#7ea6f0',
      '--text-primary': '#fafafa',
      '--text-secondary': '#b4b4b4',
      '--text-tertiary': '#8e8e8e',
      '--text-code': '#fafafa',
      '--border-soft': 'rgba(250, 250, 250, 0.12)',
      '--border-strong': 'rgba(250, 250, 250, 0.28)',
      '--shadow-soft': 'rgba(0, 0, 0, 0.45)',
      '--overlay': 'rgba(0, 0, 0, 0.60)',
      '--row-border': 'rgba(250, 250, 250, 0.07)',
      '--control-text': '#252525',
      '--grid-line': 'rgba(250, 250, 250, 0.08)',
      '--node-connected': 'rgba(250, 250, 250, 0.35)',
    },
  },
  {
    id: 'mono',
    name: 'Mono Ledger',
    description: 'Blanco y negro con una linea verde de ejecucion.',
    scheme: 'light',
    swatches: ['#f8f8f5', '#111111', '#19a974'],
    values: {
      '--bg-900': '#f8f8f5',
      '--bg-850': '#f1f1ed',
      '--bg-800': '#ffffff',
      '--bg-700': '#ecece8',
      '--bg-600': '#dfdfda',
      '--bg-500': '#d2d2cc',
      '--accent': '#168f63',
      '--accent-dim': 'rgba(22, 143, 99, 0.12)',
      '--accent-strong': '#0f6f4c',
      '--success': '#12805c',
      '--warning': '#a16207',
      '--error': '#c2414b',
      '--info': '#315fb8',
      '--text-primary': '#111111',
      '--text-secondary': '#4a4a45',
      '--text-tertiary': '#77776f',
      '--text-code': '#0f6f4c',
      '--border-soft': 'rgba(17, 17, 17, 0.13)',
      '--border-strong': 'rgba(22, 143, 99, 0.46)',
      '--shadow-soft': 'rgba(17, 17, 17, 0.14)',
      '--overlay': 'rgba(12, 12, 11, 0.42)',
      '--row-border': 'rgba(17, 17, 17, 0.065)',
      '--control-text': '#ffffff',
      '--grid-line': 'rgba(17, 17, 17, 0.08)',
      '--node-connected': 'rgba(18, 128, 92, 0.42)',
    },
  },
  {
    id: 'night',
    name: 'Night Console',
    description: 'Modo oscuro frio para sesiones largas.',
    scheme: 'dark',
    swatches: ['#080b12', '#141a24', '#63d7ff'],
    values: {
      '--bg-900': '#080b12',
      '--bg-850': '#0d111a',
      '--bg-800': '#121823',
      '--bg-700': '#192332',
      '--bg-600': '#223044',
      '--bg-500': '#2d4058',
      '--accent': '#63d7ff',
      '--accent-dim': 'rgba(99, 215, 255, 0.14)',
      '--accent-strong': '#a7ebff',
      '--success': '#69e3a7',
      '--warning': '#f1c86b',
      '--error': '#ff7185',
      '--info': '#a9a7ff',
      '--text-primary': '#eef6ff',
      '--text-secondary': '#aab8c8',
      '--text-tertiary': '#6d7a8d',
      '--text-code': '#b8e7ff',
      '--border-soft': 'rgba(238, 246, 255, 0.1)',
      '--border-strong': 'rgba(99, 215, 255, 0.46)',
      '--shadow-soft': 'rgba(0, 0, 0, 0.42)',
      '--overlay': 'rgba(4, 6, 10, 0.7)',
      '--row-border': 'rgba(238, 246, 255, 0.045)',
      '--control-text': '#061019',
      '--grid-line': 'rgba(238, 246, 255, 0.055)',
      '--node-connected': 'rgba(105, 227, 167, 0.42)',
    },
  },
  {
    id: 'canopy',
    name: 'Canopy',
    description: 'Verde mineral con acentos de cobre apagado.',
    scheme: 'dark',
    swatches: ['#0d120f', '#1f2c24', '#d0a65f'],
    values: {
      '--bg-900': '#0d120f',
      '--bg-850': '#121913',
      '--bg-800': '#172119',
      '--bg-700': '#1f2c24',
      '--bg-600': '#2a3b2f',
      '--bg-500': '#354b3b',
      '--accent': '#d0a65f',
      '--accent-dim': 'rgba(208, 166, 95, 0.14)',
      '--accent-strong': '#efc97d',
      '--success': '#79d99a',
      '--warning': '#d0a65f',
      '--error': '#f06d6d',
      '--info': '#8bc7d8',
      '--text-primary': '#eef4e9',
      '--text-secondary': '#b4c2b0',
      '--text-tertiary': '#768875',
      '--text-code': '#efc97d',
      '--border-soft': 'rgba(238, 244, 233, 0.1)',
      '--border-strong': 'rgba(208, 166, 95, 0.48)',
      '--shadow-soft': 'rgba(0, 0, 0, 0.36)',
      '--overlay': 'rgba(7, 10, 8, 0.7)',
      '--row-border': 'rgba(238, 244, 233, 0.046)',
      '--control-text': '#11130d',
      '--grid-line': 'rgba(238, 244, 233, 0.05)',
      '--node-connected': 'rgba(121, 217, 154, 0.42)',
    },
  },
  {
    id: 'nebula',
    name: 'Nebula',
    description: 'Tinta violeta, menta y coral para exploracion visual.',
    scheme: 'dark',
    swatches: ['#100b1c', '#231733', '#ff8b6b'],
    values: {
      '--bg-900': '#100b1c',
      '--bg-850': '#161022',
      '--bg-800': '#1d142b',
      '--bg-700': '#291b3b',
      '--bg-600': '#36234f',
      '--bg-500': '#442f62',
      '--accent': '#ff8b6b',
      '--accent-dim': 'rgba(255, 139, 107, 0.14)',
      '--accent-strong': '#ffc2a6',
      '--success': '#79e4bb',
      '--warning': '#ffd166',
      '--error': '#ff6b8a',
      '--info': '#a89cff',
      '--text-primary': '#f7f0ff',
      '--text-secondary': '#c2b3d8',
      '--text-tertiary': '#837394',
      '--text-code': '#ffc2a6',
      '--border-soft': 'rgba(247, 240, 255, 0.1)',
      '--border-strong': 'rgba(255, 139, 107, 0.5)',
      '--shadow-soft': 'rgba(0, 0, 0, 0.42)',
      '--overlay': 'rgba(8, 4, 14, 0.72)',
      '--row-border': 'rgba(247, 240, 255, 0.045)',
      '--control-text': '#170b12',
      '--grid-line': 'rgba(247, 240, 255, 0.052)',
      '--node-connected': 'rgba(121, 228, 187, 0.42)',
    },
  },
];

export function getStoredThemeId(): ThemeId {
  if (!canUseStorage()) return 'night';
  const raw = localStorage.getItem(themeStorageKey) ?? localStorage.getItem(legacyThemeStorageKey);
  if (isThemeId(raw)) return raw;
  return 'night';
}

export function getStoredCustomTheme(): CustomThemeInput {
  if (!canUseStorage()) return defaultCustomTheme;
  const raw = localStorage.getItem(customStorageKey);
  if (!raw) return defaultCustomTheme;
  try {
    const parsed = JSON.parse(raw) as Partial<CustomThemeInput>;
    return normalizeCustomTheme(parsed);
  } catch {
    return defaultCustomTheme;
  }
}

export function applyStoredTheme(): ThemeId {
  const id = getStoredThemeId();
  applyTheme(id, id === 'custom' ? getStoredCustomTheme() : undefined, { persist: false });
  return id;
}

export function applyTheme(
  id: ThemeId,
  customTheme?: CustomThemeInput,
  options: { persist?: boolean } = {},
): void {
  if (typeof document === 'undefined') return;
  const normalizedCustom = customTheme ? normalizeCustomTheme(customTheme) : getStoredCustomTheme();
  const preset = themePresets.find(theme => theme.id === id);
  const fallbackPreset = themePresets[1] ?? themePresets[0]!;
  const values = id === 'custom' ? buildCustomThemeValues(normalizedCustom) : (preset ?? fallbackPreset).values;
  const scheme = id === 'custom' ? schemeFor(normalizedCustom.canvas) : preset?.scheme ?? 'dark';
  const root = document.documentElement;
  root.dataset.theme = id;
  root.style.colorScheme = scheme;
  for (const [key, value] of Object.entries(values)) {
    root.style.setProperty(key, value);
  }
  if (canUseStorage() && options.persist !== false) {
    localStorage.setItem(themeStorageKey, id);
    if (id === 'custom') {
      localStorage.setItem(customStorageKey, JSON.stringify(normalizedCustom));
    }
  }
  window.dispatchEvent(new CustomEvent(themeChangedEvent, { detail: { id } }));
}

export function buildCustomThemeValues(input: CustomThemeInput): ThemeValues {
  const custom = normalizeCustomTheme(input);
  const light = schemeFor(custom.canvas) === 'light';
  const raisedHover = adjustHex(custom.raised, light ? -0.1 : 0.12);
  const accentStrong = adjustHex(custom.accent, light ? -0.12 : 0.16);
  return {
    '--bg-900': custom.canvas,
    '--bg-850': custom.shell,
    '--bg-800': custom.surface,
    '--bg-700': custom.raised,
    '--bg-600': raisedHover,
    '--bg-500': adjustHex(raisedHover, light ? -0.08 : 0.1),
    '--accent': custom.accent,
    '--accent-dim': toRgba(custom.accent, 0.14),
    '--accent-strong': accentStrong,
    '--success': custom.success,
    '--warning': custom.warning,
    '--error': custom.error,
    '--info': custom.info,
    '--text-primary': custom.text,
    '--text-secondary': custom.muted,
    '--text-tertiary': toRgba(custom.text, light ? 0.48 : 0.5),
    '--text-code': custom.code,
    '--border-soft': toRgba(custom.text, light ? 0.13 : 0.1),
    '--border-strong': toRgba(custom.accent, 0.48),
    '--shadow-soft': light ? 'rgba(17, 17, 17, 0.14)' : 'rgba(0, 0, 0, 0.42)',
    '--overlay': light ? 'rgba(12, 12, 11, 0.42)' : 'rgba(4, 5, 7, 0.7)',
    '--row-border': toRgba(custom.text, light ? 0.065 : 0.045),
    '--control-text': schemeFor(custom.accent) === 'light' ? '#121212' : '#ffffff',
    '--grid-line': toRgba(custom.text, light ? 0.08 : 0.052),
    '--node-connected': toRgba(custom.success, 0.42),
  };
}

export function normalizeCustomTheme(input: Partial<CustomThemeInput>): CustomThemeInput {
  return {
    canvas: normalizeHex(input.canvas, defaultCustomTheme.canvas),
    shell: normalizeHex(input.shell, defaultCustomTheme.shell),
    surface: normalizeHex(input.surface, defaultCustomTheme.surface),
    raised: normalizeHex(input.raised, defaultCustomTheme.raised),
    text: normalizeHex(input.text, defaultCustomTheme.text),
    muted: normalizeHex(input.muted, defaultCustomTheme.muted),
    accent: normalizeHex(input.accent, defaultCustomTheme.accent),
    code: normalizeHex(input.code, defaultCustomTheme.code),
    success: normalizeHex(input.success, defaultCustomTheme.success),
    warning: normalizeHex(input.warning, defaultCustomTheme.warning),
    error: normalizeHex(input.error, defaultCustomTheme.error),
    info: normalizeHex(input.info, defaultCustomTheme.info),
  };
}

export function isHexColor(value: string): boolean {
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim());
}

function isThemeId(value: string | null): value is ThemeId {
  return (
    value === 'mono' ||
    value === 'night' ||
    value === 'canopy' ||
    value === 'nebula' ||
    value === 'doko' ||
    value === 'doko-night' ||
    value === 'custom'
  );
}

function canUseStorage(): boolean {
  return typeof window !== 'undefined' && typeof localStorage !== 'undefined';
}

function normalizeHex(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  if (!trimmed || !isHexColor(trimmed)) return fallback;
  if (trimmed.length === 4) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return trimmed.toLowerCase();
}

function schemeFor(hex: string): 'light' | 'dark' {
  return luminance(hex) > 0.55 ? 'light' : 'dark';
}

function luminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const [red, green, blue] = [r, g, b].map(value => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function toRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function adjustHex(hex: string, amount: number): string {
  const { r, g, b } = hexToRgb(hex);
  const adjust = (value: number) => {
    const target = amount >= 0 ? 255 : 0;
    return Math.round(value + (target - value) * Math.abs(amount));
  };
  return rgbToHex(adjust(r), adjust(g), adjust(b));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = normalizeHex(hex, '#000000').slice(1);
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map(value => value.toString(16).padStart(2, '0')).join('')}`;
}
