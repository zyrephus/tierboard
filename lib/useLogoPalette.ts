'use client';

import { useEffect, useState } from 'react';
import { hashStr } from './logo';

export interface LogoPalette {
  /** Dominant brand hue in degrees [0..360), or null if the logo is purely monochrome. */
  primaryHue: number | null;
  /** Distinct secondary brand hue in degrees [0..360), if present. */
  secondaryHue: number | null;
}

const paletteCache = new Map<string, LogoPalette>();
const inFlightCache = new Map<string, Promise<LogoPalette>>();

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function circularDist(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function extractPaletteFromImage(img: HTMLImageElement): LogoPalette {
  const size = 20;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { primaryHue: null, secondaryHue: null };

  ctx.drawImage(img, 0, 0, size, size);
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, size, size).data;
  } catch {
    return { primaryHue: null, secondaryHue: null };
  }

  // 36 buckets of 10 degrees each
  const bins = new Float32Array(36);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 120) continue;
    const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    // Ignore near-black, near-white, and neutral gray pixels
    if (s < 0.18 || l < 0.08 || l > 0.94) continue;
    const weight = s * (1 - Math.abs(l - 0.5) * 0.85) * (a / 255);
    const idx = Math.floor(((h % 360) + 360) % 360 / 10) % 36;
    bins[idx] += weight;
  }

  let bestIdx = -1;
  let bestWeight = 0;
  for (let i = 0; i < 36; i++) {
    if (bins[i] > bestWeight) {
      bestWeight = bins[i];
      bestIdx = i;
    }
  }

  if (bestIdx < 0 || bestWeight < 0.45) {
    return { primaryHue: null, secondaryHue: null };
  }

  const primaryHue = bestIdx * 10 + 5;
  let secondIdx = -1;
  let secondWeight = 0;
  for (let i = 0; i < 36; i++) {
    const candidateHue = i * 10 + 5;
    if (circularDist(candidateHue, primaryHue) < 35) continue;
    if (bins[i] > secondWeight) {
      secondWeight = bins[i];
      secondIdx = i;
    }
  }

  const secondaryHue =
    secondIdx >= 0 && secondWeight >= bestWeight * 0.28 ? secondIdx * 10 + 5 : null;

  return { primaryHue, secondaryHue };
}

/**
 * Eagerly preload and cache the dominant brand hue(s) for a company's logo.
 * Deduplicates concurrent requests per `logoUrl` so pre-queued deck cards
 * already have warm palettes in `paletteCache` before promoting to the front.
 */
export function preloadLogoPalette(companyId: string, logoUrl: string | null): Promise<LogoPalette> {
  const monogramHue = hashStr(companyId) % 360;
  if (!logoUrl) {
    return Promise.resolve({ primaryHue: monogramHue, secondaryHue: null });
  }

  const cached = paletteCache.get(logoUrl);
  if (cached) return Promise.resolve(cached);

  const pending = inFlightCache.get(logoUrl);
  if (pending) return pending;

  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve({ primaryHue: null, secondaryHue: null });
  }

  const promise = new Promise<LogoPalette>(resolve => {
    const img = new Image();
    if (/^https?:\/\//i.test(logoUrl)) {
      img.crossOrigin = 'anonymous';
    }

    const finish = (palette: LogoPalette) => {
      paletteCache.set(logoUrl, palette);
      inFlightCache.delete(logoUrl);
      resolve(palette);
    };

    img.onload = () => {
      finish(extractPaletteFromImage(img));
    };

    img.onerror = () => {
      // When an image fails to load, <Logo> falls back to the monogram chip — match its hue.
      finish({ primaryHue: monogramHue, secondaryHue: null });
    };

    img.src = logoUrl;
  });

  inFlightCache.set(logoUrl, promise);
  return promise;
}

/**
 * Resolves the dominant brand hue(s) of a company's logo.
 * - For real image logos (`logoUrl`), samples a 20×20 offscreen canvas and caches the result.
 * - For monogram logos (no `logoUrl`), returns the exact deterministic hue used by `logoTint(id)`.
 * - For purely monochrome logos (e.g. black-on-white marks), returns `primaryHue: null` so the
 *   card gracefully falls back to its sector/tier color.
 */
export function useLogoPalette(companyId: string, logoUrl: string | null): LogoPalette {
  const monogramHue = hashStr(companyId) % 360;
  const cacheKey = `${companyId}::${logoUrl ?? ''}`;

  // Synchronous hit when monogram or already cached (zero-frame flash on deck promotion).
  const syncPalette: LogoPalette | null = !logoUrl
    ? { primaryHue: monogramHue, secondaryHue: null }
    : (paletteCache.get(logoUrl) ?? null);

  const [asyncResult, setAsyncResult] = useState<{ key: string; palette: LogoPalette } | null>(null);

  useEffect(() => {
    if (!logoUrl || paletteCache.has(logoUrl)) return;

    let cancelled = false;
    void preloadLogoPalette(companyId, logoUrl).then(extracted => {
      if (cancelled) return;
      setAsyncResult({ key: cacheKey, palette: extracted });
    });

    return () => {
      cancelled = true;
    };
  }, [companyId, logoUrl, cacheKey]);

  if (syncPalette) return syncPalette;
  if (asyncResult && asyncResult.key === cacheKey) return asyncResult.palette;
  return { primaryHue: null, secondaryHue: null };
}
