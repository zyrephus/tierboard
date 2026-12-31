// node --experimental-strip-types --test lib/cardTheme.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCardMetadataRows, resolveCardTheme } from './cardTheme.ts';
import { SECTORS } from './data.ts';

test('resolveCardTheme ignores tier when showTier is false (unbiased voting mode)', () => {
  const sTierHidden = resolveCardTheme({
    companyId: 'openai',
    sectors: ['ai'],
    showTier: false,
    tier: 'S',
  });
  const dTierHidden = resolveCardTheme({
    companyId: 'openai',
    sectors: ['ai'],
    showTier: false,
    tier: 'D',
  });

  assert.deepEqual(sTierHidden, dTierHidden);
  assert.equal(sTierHidden.hue, 290); // AI sector hue
});

test('resolveCardTheme uses tier metallic hue when showTier is true', () => {
  const sCard = resolveCardTheme({
    companyId: 'openai',
    sectors: ['ai'],
    showTier: true,
    tier: 'S',
  });
  const aCard = resolveCardTheme({
    companyId: 'openai',
    sectors: ['ai'],
    showTier: true,
    tier: 'A',
  });

  assert.equal(sCard.hue, 18); // S-tier rose-gold finish
  assert.equal(aCard.hue, 70); // A-tier amber finish
  assert.equal(sCard.secondaryHue, 290); // Retains sector secondary hue for foil depth
});

test('buildCardMetadataRows returns all 6 ordered rows with graceful fallbacks', () => {
  const full = buildCardMetadataRows(
    {
      sectors: ['fintech', 'unicorn'],
      stage: 'Late',
      hqCity: 'South San Francisco, CA',
      foundedYear: 2010,
      employeeBand: '1k–10k',
      employeeCount: 8000,
      valuation: '$91.5B',
    },
    SECTORS,
  );

  assert.deepEqual(
    full.map(r => [r.label, r.value]),
    [
      ['Sector', 'Fintech · Unicorn'],
      ['Stage', 'Late'],
      ['Based', 'South San Francisco, CA'],
      ['Founded', '2010'],
      ['Employees', '1k–10k'],
      ['Valuation', '$91.5B'],
    ],
  );

  const sparse = buildCardMetadataRows(
    {
      sectors: [],
      stage: null,
      hqCity: null,
      foundedYear: null,
      employeeBand: null,
      employeeCount: null,
      valuation: null,
    },
    SECTORS,
  );
  assert.ok(sparse.every(r => r.value === '—'));
});
