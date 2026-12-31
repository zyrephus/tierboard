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
 * Resolves the dominant brand hue(s) of a company's logo.
 * - For real image logos (`logoUrl`), samples a 20×20 offscreen canvas and caches the result.
 * - For monogram logos (no `logoUrl`), returns the exact deterministic hue used by `logoTint(id)`.
 * - For purely monochrome logos (e.g. black-on-white marks), returns `primaryHue: null` so the
 *   card gracefully falls back to its sector/tier color.
 */
export function useLogoPalette(companyId: string, logoUrl: string | null): LogoPalette {
  const monogramHue = hashStr(companyId) % 360;

  const [palette, setPalette] = useState<LogoPalette>(() => {
    if (!logoUrl) return { primaryHue: monogramHue, secondaryHue: null };
    return paletteCache.get(logoUrl) ?? { primaryHue: null, secondaryHue: null };
  });

  useEffect(() => {
    if (!logoUrl) {
      setPalette({ primaryHue: monogramHue, secondaryHue: null });
      return;
    }

    const cached = paletteCache.get(logoUrl);
    if (cached) {
      setPalette(cached);
      return;
    }

    let cancelled = false;
    const img = new Image();
    if (/^https?:\/\//i.test(logoUrl)) {
      img.crossOrigin = 'anonymous';
    }

    img.onload = () => {
      if (cancelled) return;
      const extracted = extractPaletteFromImage(img);
      paletteCache.set(logoUrl, extracted);
      setPalette(extracted);
    };

    img.onerror = () => {
      if (cancelled) return;
      // When an image fails to load, <Logo> falls back to the monogram chip — match its hue.
      const fallback: LogoPalette = { primaryHue: monogramHue, secondaryHue: null };
      paletteCache.set(logoUrl, fallback);
      setPalette(fallback);
    };

    img.src = logoUrl;
    return () => {
      cancelled = true;
    };
  }, [companyId, logoUrl, monogramHue]);

  return palette;
}
