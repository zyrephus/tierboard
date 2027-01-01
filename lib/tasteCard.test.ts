// node --experimental-strip-types --test lib/tasteCard.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatTasteSummaryText,
  renderTasteCardToCanvas,
  TASTE_CARD_HEIGHT,
  TASTE_CARD_WIDTH,
} from './tasteCard.ts';
import type { TasteCardInput } from './tasteCard.ts';

function makeSampleInput(overrides: Partial<TasteCardInput> = {}): TasteCardInput {
  return {
    totalVotes: 12,
    uniqueCompanies: 10,
    crowdAgreementPct: 75.0,
    upsetCount: 3,
    topSectorLabel: 'AI Lab',
    topSectorWinRate: 1.0,
    topPicks: [
      { rank: 1, name: 'OpenAI', tier: 'S', wins: 3, losses: 0, sectorLabel: 'AI Lab' },
      { rank: 2, name: 'Anthropic', tier: 'S', wins: 2, losses: 0, sectorLabel: 'AI Lab' },
      { rank: 3, name: 'Jane Street', tier: 'A', wins: 2, losses: 1, sectorLabel: 'Quant' },
      { rank: 4, name: 'Vercel', tier: 'B', wins: 1, losses: 1, sectorLabel: 'Dev Tools' },
      { rank: 5, name: 'Stripe', tier: 'C', wins: 1, losses: 2, sectorLabel: 'Fintech' },
      { rank: 6, name: 'Meta', tier: 'D', wins: 0, losses: 2, sectorLabel: 'Big Tech' },
    ],
    tierCounts: { S: 2, A: 1, B: 1, C: 1, D: 1 },
    ...overrides,
  };
}

test('taste card canvas dimensions are 1200x675', () => {
  assert.equal(TASTE_CARD_WIDTH, 1200);
  assert.equal(TASTE_CARD_HEIGHT, 675);
});

test('formatTasteSummaryText formats populated tiers, stats, and footer', () => {
  const input = makeSampleInput();
  const text = formatTasteSummaryText(input, {
    S: [
      { name: 'OpenAI', wins: 3, losses: 0 },
      { name: 'Anthropic', wins: 2, losses: 0 },
    ],
    A: [{ name: 'Jane Street', wins: 2, losses: 1 }],
    B: [],
    C: [{ name: 'Stripe', wins: 1, losses: 2 }],
    D: [{ name: 'Meta', wins: 0, losses: 2 }],
  });

  assert.match(text, /^My TierBoard Ranking \(12 votes · 75\.0% crowd agreement · 3 upsets · Top sector: AI Lab\)/);
  assert.match(text, /\nS: OpenAI \(3-0\), Anthropic \(2-0\)/);
  assert.match(text, /\nA: Jane Street \(2-1\)/);
  assert.doesNotMatch(text, /\nB:/);
  assert.match(text, /\nC: Stripe \(1-2\)/);
  assert.match(text, /\nD: Meta \(0-2\)/);
  assert.ok(text.endsWith('tierboard.xyz/my-list'));
});

test('formatTasteSummaryText handles singular upset and nullable stats cleanly', () => {
  const input = makeSampleInput({
    totalVotes: 3,
    crowdAgreementPct: null,
    upsetCount: 1,
    topSectorLabel: null,
    topSectorWinRate: null,
  });
  const text = formatTasteSummaryText(input, {
    S: [{ name: 'OpenAI', wins: 1, losses: 0 }],
    A: [],
    B: [],
    C: [],
    D: [],
  });

  assert.match(text, /^My TierBoard Ranking \(3 votes · 1 upset\)/);
  assert.doesNotMatch(text, /crowd agreement/);
  assert.doesNotMatch(text, /Top sector/);
  assert.match(text, /\nS: OpenAI \(1-0\)/);
});

test('renderTasteCardToCanvas draws 1200x675 card with top 5 picks, stats, and tierboard.xyz watermark', () => {
  const drawnText: string[] = [];
  const fakeCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetY: 0,
    fillRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    arc() {},
    closePath() {},
    fill() {},
    stroke() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    createLinearGradient() {
      return { addColorStop() {} };
    },
    measureText(s: string) {
      return { width: s.length * 8 };
    },
    fillText(s: string) {
      drawnText.push(String(s));
    },
  };

  const fakeCanvas = {
    width: 0,
    height: 0,
    getContext(type: string) {
      return type === '2d' ? fakeCtx : null;
    },
  };

  const prevDocument = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement(tag: string) {
      assert.equal(tag, 'canvas');
      return fakeCanvas;
    },
  };

  try {
    const canvas = renderTasteCardToCanvas(makeSampleInput());
    assert.equal(canvas.width, 1200);
    assert.equal(canvas.height, 675);

    // Top 5 picks rendered, 6th excluded
    assert.ok(drawnText.includes('OpenAI'));
    assert.ok(drawnText.includes('Anthropic'));
    assert.ok(drawnText.includes('Jane Street'));
    assert.ok(drawnText.includes('Vercel'));
    assert.ok(drawnText.includes('Stripe'));
    assert.ok(!drawnText.includes('Meta'));

    // Key stats & watermark rendered
    assert.ok(drawnText.includes('75.0%'));
    assert.ok(drawnText.includes('AI Lab'));
    assert.ok(drawnText.includes('tierboard.xyz'));
  } finally {
    if (prevDocument === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDocument;
    }
  }
});
