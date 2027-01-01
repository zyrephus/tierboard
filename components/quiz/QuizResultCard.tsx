'use client';

import { Fragment, useCallback, useState } from 'react';
import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { TierEmblem } from '@/components/TierEmblem';
import { tierFor } from '@/lib/tier';
import {
  buildCompareSlug,
  formatQuizShareText,
  getQuizTitleInfo,
  getUtcDateKey,
  type QuizRoundResult,
  type QuizStats,
} from '@/lib/quiz';
import styles from './quiz.module.css';

export interface QuizResultCardProps {
  finalStreak: number;
  isNewBest: boolean;
  stats: QuizStats;
  rounds: readonly QuizRoundResult[];
  endedRound: QuizRoundResult;
  ranks: Record<string, number>;
  sameSectorOnly: boolean;
  onPlayAgain: () => void;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function renderQuizCardPng(params: {
  finalStreak: number;
  bestStreak: number;
  dailyBest: number;
  title: string;
  rounds: readonly QuizRoundResult[];
  endedRound: QuizRoundResult;
  ranks: Record<string, number>;
  sameSectorOnly: boolean;
}): string | null {
  if (typeof document === 'undefined') return null;

  const W = 1200;
  const H = 675;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const SANS = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

  // Light off-white background matching TierBoard
  ctx.fillStyle = '#fcfbfd';
  ctx.fillRect(0, 0, W, H);

  // Subtle architectural grid lines
  ctx.strokeStyle = '#efedf4';
  ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, H);
    ctx.stroke();
  }
  for (let y = 0; y <= H; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(W, y + 0.5);
    ctx.stroke();
  }

  // Main elevated editorial card
  const cardX = 56;
  const cardY = 44;
  const cardW = W - 112;
  const cardH = H - 88;

  ctx.save();
  ctx.shadowColor = 'rgba(20, 16, 36, 0.08)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 16);
  ctx.strokeStyle = '#d7d3e0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Top header band
  const padX = cardX + 44;
  const headY = cardY + 38;

  // Brand mark (dark square with rotated diamond)
  drawRoundedRect(ctx, padX, headY, 30, 30, 7);
  ctx.fillStyle = '#1f1d26';
  ctx.fill();
  ctx.save();
  ctx.translate(padX + 15, headY + 15);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#fcfbfd';
  ctx.fillRect(-6, -6, 12, 12);
  ctx.restore();

  ctx.fillStyle = '#1f1d26';
  ctx.font = `600 20px ${SANS}`;
  ctx.fillText('TierBoard', padX + 42, headY + 21);

  ctx.fillStyle = '#807b8c';
  ctx.font = `500 13px ${MONO}`;
  ctx.fillText('/ HIGHER OR LOWER', padX + 148, headY + 20);

  // Mode pill on top right
  const modeLabel = params.sameSectorOnly ? 'SAME-SECTOR HARD MODE' : 'STANDARD MODE';
  ctx.font = `600 11px ${MONO}`;
  const modeW = ctx.measureText(modeLabel).width + 24;
  const modeX = cardX + cardW - 44 - modeW;
  drawRoundedRect(ctx, modeX, headY + 2, modeW, 26, 6);
  ctx.fillStyle = params.sameSectorOnly ? '#f3effd' : '#f5f4f8';
  ctx.fill();
  ctx.strokeStyle = params.sameSectorOnly ? '#c8b8f5' : '#dfdbe8';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = params.sameSectorOnly ? '#5b3cc4' : '#656072';
  ctx.fillText(modeLabel, modeX + 12, headY + 19);

  // Divider
  ctx.strokeStyle = '#ece9f2';
  ctx.beginPath();
  ctx.moveTo(padX, headY + 48);
  ctx.lineTo(cardX + cardW - 44, headY + 48);
  ctx.stroke();

  // Hero metrics row
  const heroY = headY + 76;

  ctx.fillStyle = '#807b8c';
  ctx.font = `600 12px ${MONO}`;
  ctx.fillText('FINAL STREAK', padX, heroY);

  ctx.fillStyle = '#1f1d26';
  ctx.font = `700 72px ${MONO}`;
  ctx.fillText(String(params.finalStreak), padX, heroY + 74);

  // Title pill next to streak
  const streakWidth = ctx.measureText(String(params.finalStreak)).width;
  const titleX = padX + streakWidth + 24;
  ctx.font = `600 16px ${MONO}`;
  const titleW = ctx.measureText(params.title).width + 28;
  drawRoundedRect(ctx, titleX, heroY + 28, titleW, 38, 999);
  ctx.fillStyle = '#f3effd';
  ctx.fill();
  ctx.strokeStyle = '#c8b8f5';
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.fillStyle = '#5335b8';
  ctx.fillText(params.title, titleX + 14, heroY + 53);

  // Secondary stat boxes on the right
  const statBoxW = 165;
  const statBoxH = 78;
  const statGap = 14;
  const statRight = cardX + cardW - 44;

  const statBoxes = [
    { label: 'PERSONAL BEST', value: String(params.bestStreak), x: statRight - statBoxW * 2 - statGap },
    { label: "TODAY'S BEST", value: String(params.dailyBest), x: statRight - statBoxW },
  ];

  for (const box of statBoxes) {
    drawRoundedRect(ctx, box.x, heroY + 4, statBoxW, statBoxH, 10);
    ctx.fillStyle = '#f8f7fb';
    ctx.fill();
    ctx.strokeStyle = '#e5e2ec';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#807b8c';
    ctx.font = `600 10px ${MONO}`;
    ctx.fillText(box.label, box.x + 16, heroY + 26);

    ctx.fillStyle = '#1f1d26';
    ctx.font = `600 30px ${MONO}`;
    ctx.fillText(box.value, box.x + 16, heroY + 64);
  }

  // Round trail tiles
  const trailY = heroY + 114;
  ctx.fillStyle = '#807b8c';
  ctx.font = `600 11px ${MONO}`;
  ctx.fillText(
    `ROUND TRAIL (${params.rounds.length} ${params.rounds.length === 1 ? 'ROUND' : 'ROUNDS'})`,
    padX,
    trailY,
  );

  const tileSize = 30;
  const tileGap = 8;
  const maxTilesPerRow = 25;
  const visibleRounds = params.rounds.slice(-maxTilesPerRow);
  visibleRounds.forEach((r, idx) => {
    const tx = padX + idx * (tileSize + tileGap);
    const ty = trailY + 12;
    drawRoundedRect(ctx, tx, ty, tileSize, tileSize, 6);
    ctx.fillStyle = r.correct ? '#e8f7ee' : '#fdecec';
    ctx.fill();
    ctx.strokeStyle = r.correct ? '#8bd3ad' : '#f1a3a3';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.fillStyle = r.correct ? '#22804d' : '#c23636';
    ctx.font = `700 15px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText(r.correct ? '✓' : '✗', tx + tileSize / 2, ty + 20);
    ctx.textAlign = 'left';
  });

  // Ended-by matchup box
  const endedY = trailY + 72;
  ctx.fillStyle = '#807b8c';
  ctx.font = `600 11px ${MONO}`;
  ctx.fillText('RUN ENDED BY', padX, endedY);

  const boxW = (cardW - 88 - 32) / 2;
  const boxH = 120;
  const boxTop = endedY + 14;
  const { a, b, winnerId, pickedId, pctA, pctB } = params.endedRound;
  const cards = [
    { company: a, pct: pctA, x: padX },
    { company: b, pct: pctB, x: padX + boxW + 32 },
  ];

  for (const item of cards) {
    const isHigher = item.company.id === winnerId;
    const isMissPick = item.company.id === pickedId && !isHigher;
    const rank = params.ranks[item.company.id] ?? item.company.rank ?? 1;
    const tier = tierFor(rank);

    drawRoundedRect(ctx, item.x, boxTop, boxW, boxH, 10);
    ctx.fillStyle = isHigher ? '#f0faf4' : isMissPick ? '#fef3f3' : '#f8f7fb';
    ctx.fill();
    ctx.strokeStyle = isHigher ? '#7bc99f' : isMissPick ? '#e79999' : '#e2dfe9';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Tag
    ctx.font = `600 11px ${MONO}`;
    ctx.fillStyle = isHigher ? '#22804d' : isMissPick ? '#c23636' : '#807b8c';
    ctx.fillText(
      isHigher ? 'HIGHER AURA' : isMissPick ? 'YOUR PICK (MISS)' : 'LOWER AURA',
      item.x + 18,
      boxTop + 26,
    );

    // Company name
    ctx.fillStyle = '#1f1d26';
    ctx.font = `600 22px ${SANS}`;
    const nameText = truncateText(ctx, item.company.name, boxW - 36);
    ctx.fillText(nameText, item.x + 18, boxTop + 60);

    // Rank + Tier + Aura + Consensus
    ctx.fillStyle = '#5c576b';
    ctx.font = `500 14px ${MONO}`;
    ctx.fillText(
      `#${rank} · Tier ${tier} · Aura ${Math.round(item.company.elo).toLocaleString()} · ${item.pct}%`,
      item.x + 18,
      boxTop + 94,
    );
  }

  // VS label between cards
  ctx.fillStyle = '#8d879b';
  ctx.font = `600 12px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText('VS', padX + boxW + 16, boxTop + boxH / 2 + 4);
  ctx.textAlign = 'left';

  // Footer
  const footY = cardY + cardH - 28;
  ctx.fillStyle = '#6342cc';
  ctx.font = `600 14px ${MONO}`;
  ctx.fillText('tierboard.xyz/quiz', padX, footY);

  ctx.fillStyle = '#8d879b';
  ctx.font = `500 13px ${MONO}`;
  ctx.textAlign = 'right';
  ctx.fillText(getUtcDateKey(), cardX + cardW - 44, footY);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

export function QuizResultCard({
  finalStreak,
  isNewBest,
  stats,
  rounds,
  endedRound,
  ranks,
  sameSectorOnly,
  onPlayAgain,
}: QuizResultCardProps) {
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  const titleInfo = getQuizTitleInfo(finalStreak);
  const accuracy =
    stats.totalPlayed > 0
      ? Math.round((stats.totalCorrect / stats.totalPlayed) * 100)
      : 0;

  const titleBadgeClass = [
    styles.titleBadge,
    titleInfo.tier === 'oracle'
      ? styles.titleBadgeOracle
      : titleInfo.tier === 'staff'
        ? styles.titleBadgeStaff
        : titleInfo.tier === 'recruiter'
          ? styles.titleBadgeRecruiter
          : '',
  ]
    .filter(Boolean)
    .join(' ');

  const handleCopy = useCallback(async () => {
    const shareText = formatQuizShareText({
      streak: finalStreak,
      bestStreak: stats.bestStreak,
      rounds,
      sameSectorOnly,
    });
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for browsers without Clipboard API permissions
      try {
        const ta = document.createElement('textarea');
        ta.value = shareText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        // Ignore if clipboard completely blocked
      }
    }
  }, [finalStreak, stats.bestStreak, rounds, sameSectorOnly]);

  const handleDownloadPng = useCallback(() => {
    const dataUrl = renderQuizCardPng({
      finalStreak,
      bestStreak: stats.bestStreak,
      dailyBest: stats.dailyBest,
      title: titleInfo.title,
      rounds,
      endedRound,
      ranks,
      sameSectorOnly,
    });
    if (!dataUrl) return;

    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `tierboard-quiz-streak-${finalStreak}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2000);
  }, [
    finalStreak,
    stats.bestStreak,
    stats.dailyBest,
    titleInfo.title,
    rounds,
    endedRound,
    ranks,
    sameSectorOnly,
  ]);

  const { a, b, winnerId, pickedId, pctA, pctB } = endedRound;
  const rankA = ranks[a.id] ?? a.rank ?? 1;
  const rankB = ranks[b.id] ?? b.rank ?? 1;
  const compareHref = `/compare/${buildCompareSlug(a.id, b.id)}`;

  return (
    <section className={styles.resultCard} aria-label="Quiz run summary">
      <div className={styles.resultHead}>
        <div className={styles.resultHeadLeft}>
          <span className={styles.resultEyebrow}>
            HIGHER OR LOWER · RUN SUMMARY{sameSectorOnly ? ' · SAME-SECTOR HARD MODE' : ''}
          </span>
          <h2 className={styles.resultHeadline}>
            {finalStreak === 0
              ? 'Tough opening draw'
              : `Streak of ${finalStreak} complete`}
          </h2>
        </div>
        <span className={titleBadgeClass} data-testid="quiz-title-badge">
          {titleInfo.title}
        </span>
      </div>

      <div className={styles.resultMetrics}>
        <div className={styles.resultMetric}>
          <div className={styles.resultMetricVal} data-testid="quiz-final-streak">
            {finalStreak}
          </div>
          <span className={styles.resultMetricLabel}>Final Streak</span>
        </div>
        <div className={styles.resultMetric}>
          <div className={styles.resultMetricVal} data-testid="quiz-best-streak">
            <span>{stats.bestStreak}</span>
            {isNewBest && finalStreak > 0 && (
              <span className={styles.newBestPill}>New Best</span>
            )}
          </div>
          <span className={styles.resultMetricLabel}>Personal Best</span>
        </div>
        <div className={styles.resultMetric}>
          <div className={styles.resultMetricVal}>
            {stats.dailyBest}
          </div>
          <span className={styles.resultMetricLabel}>
            Today&apos;s Best · {accuracy}% Acc
          </span>
        </div>
      </div>

      <div className={styles.resultSection}>
        <h3 className={styles.resultSectionTitle}>
          Round-by-Round Trail ({rounds.length} {rounds.length === 1 ? 'round' : 'rounds'})
        </h3>
        <div className={styles.resultTrailRow} data-testid="quiz-result-trail">
          {rounds.map(r => (
            <span
              key={r.round}
              className={`${styles.resultTrailTile} ${
                r.correct ? styles.resultTrailCorrect : styles.resultTrailMiss
              }`}
              title={`Round ${r.round}: ${r.a.name} vs ${r.b.name} (${r.correct ? 'Correct' : 'Miss'})`}
            >
              {r.correct ? '✓' : '✗'}
            </span>
          ))}
        </div>

        <div className={styles.roundLog}>
          {rounds.map(r => {
            const winner = r.winnerId === r.a.id ? r.a : r.b;
            const loser = r.winnerId === r.a.id ? r.b : r.a;
            return (
              <div key={r.round} className={styles.roundLogItem}>
                <div className={styles.roundLogLeft}>
                  <span className={styles.roundLogNum}>R{r.round}</span>
                  <span className={styles.roundLogNames}>
                    <strong>{winner.name}</strong> &gt; {loser.name}
                  </span>
                </div>
                <div className={styles.roundLogRight}>
                  <span>+{r.eloGap} Aura</span>
                  <span style={{ color: r.correct ? 'var(--green)' : 'var(--red)', fontWeight: 600 }}>
                    {r.correct ? '✓' : '✗'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className={styles.resultSection}>
        <h3 className={styles.resultSectionTitle}>Matchup That Ended The Run</h3>
        <div className={styles.endedMatchup}>
          {[
            { company: a, rank: rankA, pct: pctA },
            { company: b, rank: rankB, pct: pctB },
          ].map((item, idx) => {
            const isHigher = item.company.id === winnerId;
            const isMissPick = item.company.id === pickedId && !isHigher;
            return (
              <Fragment key={item.company.id}>
                <div
                  className={`${styles.endedCompany} ${
                    isHigher
                      ? styles.endedCompanyWinner
                      : isMissPick
                        ? styles.endedCompanyMiss
                        : ''
                  }`}
                >
                  <div className={styles.endedCompanyHead}>
                    <Logo company={item.company} size={36} />
                    <div className={styles.endedCompanyTitle}>
                      <span className={styles.endedCompanyName}>{item.company.name}</span>
                      <span
                        className={`${styles.endedCompanyTag} ${
                          isHigher
                            ? styles.endedTagWinner
                            : isMissPick
                              ? styles.endedTagMiss
                              : ''
                        }`}
                      >
                        {isHigher ? 'Higher Aura' : isMissPick ? 'Your Pick · Miss' : 'Lower Aura'}
                      </span>
                    </div>
                    <TierEmblem tier={tierFor(item.rank)} size={24} />
                  </div>
                  <div className={styles.endedCompanyStats}>
                    <span>#{item.rank}</span>
                    <span>Aura {Math.round(item.company.elo).toLocaleString()}</span>
                    <span>{item.pct}% consensus</span>
                  </div>
                </div>
                {idx === 0 && <div className={styles.endedVs}>VS</div>}
              </Fragment>
            );
          })}
        </div>

        <div className={styles.endedLinks}>
          <Link href={compareHref} className={`${styles.endedLink} ${styles.endedLinkPrimary}`}>
            Compare {a.name} vs {b.name} →
          </Link>
          <Link href={`/company/${a.id}`} className={styles.endedLink}>
            {a.name} profile →
          </Link>
          <Link href={`/company/${b.id}`} className={styles.endedLink}>
            {b.name} profile →
          </Link>
        </div>
      </div>

      <div className={styles.resultActions}>
        <div className={styles.shareGroup}>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={handleCopy}
          >
            {copied ? '✓ Copied Result' : 'Copy Result'}
          </button>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={handleDownloadPng}
          >
            {downloaded ? '✓ Downloaded PNG' : 'Download PNG'}
          </button>
        </div>
        <button
          type="button"
          className={styles.btnPrimary}
          onClick={onPlayAgain}
        >
          <span>Play Again</span>
          <kbd>R</kbd>
        </button>
      </div>
    </section>
  );
}
