import { optionalStorage } from '@/lib/browser-preferences';

const POSITION_KEY = 'babylexit_assistant_bubble_position_v2';
const WIDE_KEY = 'babylexit_assistant_panel_mode_v1';
export const SETTINGS_KEY = 'babylexit_assistant_settings_v1';

const EDGE_GAP = 12;
const MOBILE_BOTTOM = 88;
// Sayfanın alt boşluğuna sığar; en alta kaydırılınca hiçbir düğmeyi örtmez.
const DESKTOP_BOTTOM = 12;

export const BUBBLE_SIZES = { small: 56, medium: 72, large: 88 } as const;

export type AssistantSettings = {
  size: keyof typeof BUBBLE_SIZES;
  motion: boolean;
  alerts: boolean;
};
export const DEFAULT_SETTINGS: AssistantSettings = { size: 'small', motion: true, alerts: true };

type Point = { x: number; y: number };
type Screen = { width: number; height: number };

function bounds(size: number, screen: Screen) {
  const bottom = screen.width < 768 ? MOBILE_BOTTOM : DESKTOP_BOTTOM;
  return {
    maxX: Math.max(EDGE_GAP, screen.width - size - EDGE_GAP),
    maxY: Math.max(EDGE_GAP, screen.height - size - bottom),
  };
}

export function clampBubble(point: Point, size: number, screen: Screen): Point {
  const { maxX, maxY } = bounds(size, screen);
  return { x: Math.min(maxX, Math.max(EDGE_GAP, point.x)), y: Math.min(maxY, Math.max(EDGE_GAP, point.y)) };
}

/** Bırakılan ahtapot en yakın köşeye oturur. */
export function snapBubble(point: Point, size: number, screen: Screen): Point {
  const { maxX, maxY } = bounds(size, screen);
  return {
    x: point.x > (EDGE_GAP + maxX) / 2 ? maxX : EDGE_GAP,
    y: point.y > (EDGE_GAP + maxY) / 2 ? maxY : EDGE_GAP,
  };
}

/** Pencere boyutu değişince ahtapot aynı köşede kalır; sağdaki sola geçmez. */
export function keepCorner(point: Point, from: Screen, size: number, to: Screen): Point {
  return snapBubble(
    { x: point.x + size / 2 > from.width / 2 ? Infinity : 0, y: point.y + size / 2 > from.height / 2 ? Infinity : 0 },
    size,
    to,
  );
}

function read(key: string): unknown {
  try {
    return JSON.parse(optionalStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function loadPosition(size: number, screen: Screen): Point {
  const saved = read(POSITION_KEY) as Partial<Point & Screen> | null;
  return typeof saved?.x === 'number' && typeof saved.y === 'number'
    ? keepCorner({ x: saved.x, y: saved.y }, { width: saved.width ?? screen.width, height: saved.height ?? screen.height }, size, screen)
    : clampBubble({ x: Infinity, y: Infinity }, size, screen);
}
export const savePosition = (point: Point, screen: Screen) => optionalStorage.setItem(POSITION_KEY, JSON.stringify({ ...point, ...screen }));

export const loadWide = () => optionalStorage.getItem(WIDE_KEY) === 'expanded';
export const saveWide = (wide: boolean) => optionalStorage.setItem(WIDE_KEY, wide ? 'expanded' : 'split');

export function loadSettings(): AssistantSettings {
  const saved = (read(SETTINGS_KEY) ?? {}) as Partial<AssistantSettings>;
  return {
    size: saved.size && saved.size in BUBBLE_SIZES ? saved.size : DEFAULT_SETTINGS.size,
    motion: typeof saved.motion === 'boolean' ? saved.motion : DEFAULT_SETTINGS.motion,
    alerts: typeof saved.alerts === 'boolean' ? saved.alerts : DEFAULT_SETTINGS.alerts,
  };
}
export const saveSettings = (settings: AssistantSettings) =>
  optionalStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
