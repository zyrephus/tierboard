// node --experimental-strip-types --test lib/badge.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  badgeTierFor,
  buildBadgeUrl,
  buildHtmlSnippet,
  buildMarkdownSnippet,
  escapeXml,
  estimateTextWidth,
  formatBadgeDelta,
  isValidCompanyId,
  parseBadgeOptions,
  renderNotFoundBadge,
  renderPrestigeBadge,
  type BadgeCompanyData,
} from './badge.ts';

const openai: BadgeCompanyData = {
  id: 'openai',
  name: 'OpenAI',
  elo: 1920,
  rank: 2,
  delta24h: 14,
};

const unranked: BadgeCompanyData = {
  id: 'new_startup',
  name: 'New Startup',
  elo: 1500,
  rank: null,
  delta24h: 0,
};

test('escapeXml escapes all XML special characters', () => {
  assert.equal(
    escapeXml(`AT&T <Labs> "Alpha" 'Beta'`),
    'AT&amp;T &lt;Labs&gt; &quot;Alpha&quot; &#39;Beta&#39;',
  );
});

test('isValidCompanyId accepts hyphens and underscores and rejects unsafe ids', () => {
  assert.equal(isValidCompanyId('openai'), true);
  assert.equal(isValidCompanyId('jane_street'), true);
  assert.equal(isValidCompanyId('hudson-river'), true);
  assert.equal(isValidCompanyId('a1_b2-c3'), true);

  assert.equal(isValidCompanyId(''), false);
  assert.equal(isValidCompanyId('OpenAI'), false);
  assert.equal(isValidCompanyId('../etc/passwd'), false);
  assert.equal(isValidCompanyId('foo bar'), false);
  assert.equal(isValidCompanyId('a'.repeat(81)), false);
});

test('badgeTierFor maps rank bands accurately', () => {
  assert.equal(badgeTierFor(1), 'S');
  assert.equal(badgeTierFor(20), 'S');
  assert.equal(badgeTierFor(21), 'A');
  assert.equal(badgeTierFor(50), 'A');
  assert.equal(badgeTierFor(51), 'B');
  assert.equal(badgeTierFor(100), 'B');
  assert.equal(badgeTierFor(101), 'C');
  assert.equal(badgeTierFor(200), 'C');
  assert.equal(badgeTierFor(201), 'D');
});

test('estimateTextWidth scales deterministically with length and font size', () => {
  const shortW = estimateTextWidth('OpenAI', 12);
  const longW = estimateTextWidth('Hudson River Trading', 12);
  assert.ok(shortW > 0);
  assert.ok(longW > shortW);
  assert.equal(estimateTextWidth('OpenAI', 12), shortW);
});

test('formatBadgeDelta respects 0.5 threshold and formats arrows', () => {
  assert.equal(formatBadgeDelta(null), null);
  assert.equal(formatBadgeDelta(undefined), null);
  assert.equal(formatBadgeDelta(0), null);
  assert.equal(formatBadgeDelta(0.5), null);
  assert.equal(formatBadgeDelta(-0.4), null);
  assert.deepEqual(formatBadgeDelta(14), { text: '▲ +14', direction: 'up' });
  assert.deepEqual(formatBadgeDelta(-4.2), { text: '▼ -4', direction: 'down' });
});

test('renderPrestigeBadge produces valid sRGB-only SVG across all styles and themes', () => {
  const styles = ['editorial', 'flat', 'compact'] as const;
  const themes = ['light', 'dark'] as const;
  const shows = ['full', 'rank', 'aura', 'tier'] as const;

  for (const style of styles) {
    for (const theme of themes) {
      for (const show of shows) {
        const svg = renderPrestigeBadge(openai, { style, theme, show, delta: true });
        assert.ok(svg.startsWith('<svg '), `expected <svg for ${style}/${theme}/${show}`);
        assert.ok(svg.endsWith('</svg>'));
        assert.ok(!svg.includes('oklch('), `oklch() forbidden in SVG (${style}/${theme}/${show})`);
        assert.ok(svg.includes('▲ +14'), `expected positive delta in ${style}/${theme}/${show}`);
      }
    }
  }
});

test('renderPrestigeBadge escapes company names safely', () => {
  const svg = renderPrestigeBadge(
    { id: 'x', name: 'A&B <Corp> "1"', elo: 1800, rank: 10 },
    { style: 'editorial' },
  );
  assert.ok(svg.includes('A&amp;B &lt;Corp&gt; &quot;1&quot;'));
  assert.ok(!svg.includes('<Corp>'));
});

test('renderPrestigeBadge handles unranked companies gracefully', () => {
  const editorial = renderPrestigeBadge(unranked, { style: 'editorial', delta: true });
  const flat = renderPrestigeBadge(unranked, { style: 'flat' });
  const compact = renderPrestigeBadge(unranked, { style: 'compact' });

  for (const svg of [editorial, flat, compact]) {
    assert.ok(svg.includes('Unranked'));
    assert.ok(!svg.includes('oklch('));
    assert.ok(!svg.includes('▲'));
  }
});

test('renderNotFoundBadge renders clean 404 SVG without oklch', () => {
  const light = renderNotFoundBadge({ theme: 'light' });
  const dark = renderNotFoundBadge({ theme: 'dark' });
  for (const svg of [light, dark]) {
    assert.ok(svg.startsWith('<svg '));
    assert.ok(svg.includes('TierBoard'));
    assert.ok(svg.includes('not found'));
    assert.ok(!svg.includes('oklch('));
  }
});

test('parseBadgeOptions falls back to safe defaults for invalid params', () => {
  const params = new URLSearchParams('style=bogus&theme=neon&show=invalid&delta=0');
  assert.deepEqual(parseBadgeOptions(params), {
    style: 'editorial',
    theme: 'light',
    show: 'full',
    delta: false,
  });

  const valid = new URLSearchParams('style=flat&theme=dark&show=aura&delta=1');
  assert.deepEqual(parseBadgeOptions(valid), {
    style: 'flat',
    theme: 'dark',
    show: 'aura',
    delta: true,
  });
});

test('snippet builders omit default query params and encode custom options', () => {
  assert.equal(
    buildBadgeUrl('openai'),
    'https://tierboard.xyz/api/badge/openai',
  );
  assert.equal(
    buildBadgeUrl('jane_street', { style: 'flat', theme: 'dark', show: 'rank', delta: true }),
    'https://tierboard.xyz/api/badge/jane_street?style=flat&theme=dark&show=rank&delta=1',
  );

  const md = buildMarkdownSnippet({ id: 'openai', name: 'OpenAI' }, { style: 'flat', delta: true });
  assert.equal(
    md,
    '[![OpenAI on TierBoard](https://tierboard.xyz/api/badge/openai?style=flat&delta=1)](https://tierboard.xyz/company/openai)',
  );

  const html = buildHtmlSnippet({ id: 'openai', name: 'OpenAI & Co' }, { theme: 'dark' });
  assert.equal(
    html,
    '<a href="https://tierboard.xyz/company/openai" target="_blank" rel="noopener noreferrer"><img src="https://tierboard.xyz/api/badge/openai?theme=dark" alt="OpenAI &amp; Co on TierBoard" /></a>',
  );
});
