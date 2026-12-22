import { applyLimits, LIMITS, REDUCED_LIMITS } from '../engine/limits';

// Belleği az olan cihazda sınırlar yarıya iner: tarayıcı sekmeyi uyarmadan kapatabilir.

interface DeviceInfo {
  userAgent: string;
  maxTouchPoints: number;
  /** GB, tarayıcı yuvarlar. Safari ve Firefox vermez. */
  deviceMemory?: number;
  userAgentData?: { mobile?: boolean };
}

export type DeviceClass = 'mobile' | 'lowMemory' | 'normal';

const LOW_MEMORY_GB = 4;

export function classifyDevice(device: DeviceInfo): DeviceClass {
  // iPadOS kendini Mac olarak tanıtır; Mac'te dokunmatik ekran yoktur.
  const tablet = /Macintosh/.test(device.userAgent) && device.maxTouchPoints > 1;
  if (device.userAgentData?.mobile || tablet || /Android|iPhone|iPad|iPod|Mobile/i.test(device.userAgent)) return 'mobile';
  return device.deviceMemory !== undefined && device.deviceMemory <= LOW_MEMORY_GB ? 'lowMemory' : 'normal';
}

/** Cihaza göre sınırları seçer. Sihirbaz açılırken, dosya seçilmeden önce çağrılır. */
export function applyDeviceLimits(): DeviceClass {
  const device = classifyDevice(navigator as unknown as DeviceInfo);
  applyLimits(device === 'normal' ? LIMITS : REDUCED_LIMITS);
  return device;
}
