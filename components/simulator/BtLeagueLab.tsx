'use client';

import { useMemo, useState } from 'react';
import {
  LEAGUE_PRESETS,
  SIM_TEAMS,
  matchesToMatrix,
  matrixToMatches,
  solveBradleyTerry,
  type PresetKey,
  type SimMatch,
} from '@/lib/simulator';
import styles from './simulator.module.css';

const TEAM_IDS = SIM_TEAMS.map(t => t.id);
const PRESET_ORDER: PresetKey[] = ['balanced', 'cycle', 'upset', 'topHeavy'];

interface BtLeagueLabProps {
  presetKey: PresetKey;
  matches: SimMatch[];
  onSelectPreset: (key: PresetKey) => void;
  onChangeMatches: (matches: SimMatch[]) => void;
  onReset: () => void;
}

type CurveMode = 'auras' | 'residual';
type EditMode = 'win' | 'flip';

export function BtLeagueLab({
  presetKey,
  matches,
  onSelectPreset,
  onChangeMatches,
  onReset,
}: BtLeagueLabProps) {
  const [editMode, setEditMode] = useState<EditMode>('win');
  const [curveMode, setCurveMode] = useState<CurveMode>('auras');

  const matrix = useMemo(() => matchesToMatrix(TEAM_IDS, matches), [matches]);
  const solved = useMemo(() => solveBradleyTerry(TEAM_IDS, matches), [matches]);

  const teamStats = useMemo(() => {
    const wins: Record<string, number> = {};
    const losses: Record<string, number> = {};
    for (const id of TEAM_IDS) {
      wins[id] = 0;
      losses[id] = 0;
    }
    for (const m of matches) {
      if (m.winner in wins && m.loser in losses && m.winner !== m.loser) {
        const w = m.weight ?? 1;
        wins[m.winner] += w;
        losses[m.loser] += w;
      }
    }
    return { wins, losses };
  }, [matches]);

  const rankedTeams = useMemo(() => {
    return [...SIM_TEAMS].sort(
      (a, b) => (solved.ranks[a.id] ?? 99) - (solved.ranks[b.id] ?? 99),
    );
  }, [solved.ranks]);

  const auraValues = Object.values(solved.auras);
  const minAura = auraValues.length ? Math.min(...auraValues) : 1500;
  const maxAura = auraValues.length ? Math.max(...auraValues) : 1500;
  const auraSpread = maxAura - minAura;
  const meanAura =
    auraValues.length > 0
      ? auraValues.reduce((sum, v) => sum + v, 0) / auraValues.length
      : 1500;

  const handleCellClick = (rowId: string, colId: string) => {
    if (rowId === colId) return;
    const next: Record<string, Record<string, number>> = {};
    for (const r of TEAM_IDS) {
      next[r] = { ...matrix[r] };
    }
    if (editMode === 'win') {
      next[rowId][colId] = (next[rowId][colId] ?? 0) + 1;
    } else {
      const forward = next[rowId][colId] ?? 0;
      const reverse = next[colId][rowId] ?? 0;
      if (forward === 0 && reverse === 0) {
        next[rowId][colId] = 1;
      } else {
        next[rowId][colId] = reverse;
        next[colId][rowId] = forward;
      }
    }
    onChangeMatches(matrixToMatches(TEAM_IDS, next));
  };

  // Convergence curve geometry
  const svgW = 760;
  const svgH = 205;
  const padL = 50;
  const padR = 76;
  const padT = 18;
  const padB = 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const history = solved.history;
  const maxIterIdx = Math.max(1, history.length - 1);

  const auraDomain = useMemo(() => {
    let lo = 1500;
    let hi = 1500;
    for (const pt of history) {
      for (const id of TEAM_IDS) {
        const v = pt.auras[id];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    const halfSpan = Math.max(40, Math.ceil(Math.max(1500 - lo, hi - 1500) / 10) * 10 + 10);
    return { min: 1500 - halfSpan, max: 1500 + halfSpan };
  }, [history]);

  const xForIter = (iter: number) => padL + (iter / maxIterIdx) * plotW;
  const yForAura = (aura: number) => {
    const frac = (aura - auraDomain.min) / Math.max(1, auraDomain.max - auraDomain.min);
    return padT + plotH * (1 - frac);
  };

  const residualPoints = useMemo(() => {
    return history
      .filter(pt => pt.iteration > 0)
      .map(pt => ({
        iteration: pt.iteration,
        log10Delta: Math.log10(Math.max(pt.maxDelta, 1e-8)),
      }));
  }, [history]);

  const yForLogDelta = (logVal: number) => {
    // Domain [-7, 0]
    const clamped = Math.min(0, Math.max(-7, logVal));
    const frac = (clamped - -7) / 7;
    return padT + plotH * (1 - frac);
  };

  // Non-overlapping Y positions for right-hand endpoint labels
  const endpointLabelY = useMemo(() => {
    const last = history[history.length - 1];
    if (!last) return {} as Record<string, number>;
    const minGap = 13;
    const minY = padT + 6;
    const maxY = svgH - padB + 4;
    const items = SIM_TEAMS.map(team => ({
      id: team.id,
      y: yForAura(last.auras[team.id]) + 3.5,
    })).sort((a, b) => a.y - b.y);

    for (let i = 1; i < items.length; i++) {
      if (items[i].y - items[i - 1].y < minGap) {
        items[i].y = items[i - 1].y + minGap;
      }
    }
    const overflow = items[items.length - 1].y - maxY;
    if (overflow > 0) {
      for (const item of items) item.y -= overflow;
      for (let i = items.length - 2; i >= 0; i--) {
        if (items[i + 1].y - items[i].y < minGap) {
          items[i].y = items[i + 1].y - minGap;
        }
      }
    }
    const out: Record<string, number> = {};
    for (const item of items) {
      out[item.id] = Math.max(minY, Math.min(maxY, item.y));
    }
    return out;
  }, [history, auraDomain]);

  const preset = LEAGUE_PRESETS[presetKey];
  const isModified = matches.length !== preset.matches.length ||
    matches.some((m, i) => {
      const pm = preset.matches[i];
      return !pm || pm.winner !== m.winner || pm.loser !== m.loser;
    });

  return (
    <section id="mm-solver" className={styles.section} aria-labelledby="sec-01-title">
      <div className={styles.sectionHeader}>
        <div className={styles.sectionHeadingGroup}>
          <div className={styles.sectionNum}>01</div>
          <h2 id="sec-01-title" className={styles.sectionTitle}>
            Live Bradley-Terry MM Solver
          </h2>
          <p className={styles.sectionDesc}>
            Click any cell in the 6-company win matrix to add votes or flip head-to-head
            records. The Minorization-Maximization (MM) solver refits all latent strengths{' '}
            <span className={styles.monoInline}>p</span> simultaneously with a{' '}
            <span className={styles.monoInline}>0.5</span> Bayesian virtual anchor.
          </p>
        </div>
        <span className={styles.formulaPill}>Aura = 1500 + 120·log₁₀(p)</span>
      </div>

      <div className={`${styles.panel} ${styles.panelStack}`}>
        {/* Preset toolbar */}
        <div className={styles.toolbar}>
          <div className={styles.pillGroup} role="group" aria-label="League presets">
            {PRESET_ORDER.map(key => {
              const p = LEAGUE_PRESETS[key];
              const active = key === presetKey;
              return (
                <button
                  key={key}
                  type="button"
                  data-preset={key}
                  aria-pressed={active}
                  className={`${styles.pill} ${active ? styles.pillActive : ''}`}
                  onClick={() => onSelectPreset(key)}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className={styles.pillGroup}>
            <div className={styles.segmented} role="group" aria-label="Matrix click mode">
              <button
                type="button"
                className={`${styles.segBtn} ${editMode === 'win' ? styles.segBtnActive : ''}`}
                aria-pressed={editMode === 'win'}
                onClick={() => setEditMode('win')}
              >
                +1 Win
              </button>
              <button
                type="button"
                className={`${styles.segBtn} ${editMode === 'flip' ? styles.segBtnActive : ''}`}
                aria-pressed={editMode === 'flip'}
                onClick={() => setEditMode('flip')}
              >
                Flip
              </button>
            </div>
            <button type="button" className={styles.ghostBtn} onClick={onReset}>
              Reset
            </button>
          </div>
        </div>

        <div className={styles.presetCaption}>
          <p className={styles.presetCaptionText}>{preset.description}</p>
          <span className={styles.subHint}>
            {matches.length} total votes{isModified ? ' · edited' : ''}
          </span>
        </div>

        {/* Interactive matrix + converged standings */}
        <div className={styles.btGrid}>
          <div className={styles.panelStack} style={{ gap: 8 }}>
            <div className={styles.subHeader} style={{ marginBottom: 0 }}>
              <h3 className={styles.subTitle}>Head-to-head win matrix (Row beats Col)</h3>
              <span className={styles.subHint}>
                Click cell to {editMode === 'win' ? 'add +1 win' : 'flip pair record'}
              </span>
            </div>

            <div className={styles.matrixScroll} data-testid="bt-matrix-scroll">
              <table className={styles.matrixTable}>
                <thead>
                  <tr>
                    <th className={styles.matrixCorner} scope="col">
                      Row → Col
                    </th>
                    {SIM_TEAMS.map(col => (
                      <th key={col.id} className={styles.matrixColHead} scope="col">
                        {col.code}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {SIM_TEAMS.map(row => (
                    <tr key={row.id}>
                      <th className={styles.matrixRowHead} scope="row">
                        <span className={styles.teamLabelInline}>
                          <span
                            className={styles.teamSwatch}
                            style={{ background: row.color }}
                          />
                          <span>{row.name}</span>
                        </span>
                      </th>
                      {SIM_TEAMS.map(col => {
                        if (row.id === col.id) {
                          return (
                            <td key={col.id} className={styles.matrixDiag} aria-hidden="true">
                              —
                            </td>
                          );
                        }
                        const w = matrix[row.id]?.[col.id] ?? 0;
                        const l = matrix[col.id]?.[row.id] ?? 0;
                        const cellTone =
                          w === 0 && l === 0
                            ? styles.matrixCellZero
                            : w > l
                              ? styles.matrixCellWin
                              : w < l
                                ? styles.matrixCellLoss
                                : styles.matrixCellEven;
                        return (
                          <td key={col.id}>
                            <button
                              type="button"
                              className={`${styles.matrixCellBtn} ${cellTone}`}
                              onClick={() => handleCellClick(row.id, col.id)}
                              aria-label={
                                editMode === 'win'
                                  ? `Add win for ${row.name} over ${col.name} (currently ${w} wins, ${l} losses)`
                                  : `Flip record between ${row.name} and ${col.name} (currently ${w}-${l})`
                              }
                            >
                              <span>{w}</span>
                              <span className={styles.matrixCellSub}>
                                {w}–{l}
                              </span>
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right column: Telemetry + Converged Standings */}
          <div>
            <div className={styles.telemetryGrid}>
              <div className={styles.telemetryCell}>
                <div className={styles.telemetryVal} data-testid="bt-iterations">
                  {solved.iterations}
                </div>
                <div className={styles.telemetryLabel}>Iterations</div>
              </div>
              <div className={styles.telemetryCell}>
                <div className={styles.telemetryVal} data-testid="bt-residual">
                  {solved.maxDelta === 0 ? '0.0e+0' : solved.maxDelta.toExponential(1)}
                </div>
                <div className={styles.telemetryLabel}>Residual Δmax</div>
              </div>
              <div className={styles.telemetryCell}>
                <div className={styles.telemetryVal} data-testid="bt-aura-mean">
                  {meanAura.toFixed(1)}
                </div>
                <div className={styles.telemetryLabel}>Mean Aura</div>
              </div>
              <div className={styles.telemetryCell}>
                <div className={styles.telemetryVal} data-testid="bt-aura-spread">
                  {auraSpread.toFixed(1)}
                </div>
                <div className={styles.telemetryLabel}>Aura Spread</div>
              </div>
            </div>

            <div className={styles.standingsList} data-testid="bt-standings">
              <div className={styles.standingsHead}>
                <span>#</span>
                <span>Company</span>
                <span style={{ textAlign: 'right' }}>W–L</span>
                <span style={{ textAlign: 'right' }}>p</span>
                <span style={{ textAlign: 'right' }}>Aura</span>
              </div>
              {rankedTeams.map(team => {
                const rank = solved.ranks[team.id];
                const p = solved.strengths[team.id];
                const aura = solved.auras[team.id];
                const barFrac =
                  auraSpread > 0.1
                    ? 14 + ((aura - minAura) / auraSpread) * 86
                    : 50;
                return (
                  <div
                    key={team.id}
                    className={styles.standingsRow}
                    data-testid={`bt-row-${team.id}`}
                  >
                    <span className={styles.rankMono}>#{rank}</span>
                    <div className={styles.teamCell}>
                      <span className={styles.teamLabelInline}>
                        <span
                          className={styles.teamSwatch}
                          style={{ background: team.color }}
                        />
                        <span>{team.name}</span>
                      </span>
                      <div className={styles.auraBarTrack}>
                        <div
                          className={styles.auraBarFill}
                          style={{ width: `${barFrac}%`, background: team.color }}
                        />
                      </div>
                    </div>
                    <span className={styles.rightMono}>
                      {teamStats.wins[team.id]}–{teamStats.losses[team.id]}
                    </span>
                    <span className={styles.rightMono}>{p.toFixed(3)}</span>
                    <span
                      className={styles.auraStrong}
                      data-testid={`bt-aura-${team.id}`}
                    >
                      {aura.toFixed(1)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Convergence SVG */}
        <div className={styles.subPanel}>
          <div className={styles.subHeader}>
            <h3 className={styles.subTitle}>
              {curveMode === 'auras'
                ? 'MM Solver Convergence — Aura Trajectories'
                : 'MM Solver Convergence — Log₁₀ Residual Δmax'}
            </h3>
            <div className={styles.segmented} role="group" aria-label="Convergence plot mode">
              <button
                type="button"
                className={`${styles.segBtn} ${curveMode === 'auras' ? styles.segBtnActive : ''}`}
                aria-pressed={curveMode === 'auras'}
                onClick={() => setCurveMode('auras')}
              >
                Aura Paths
              </button>
              <button
                type="button"
                className={`${styles.segBtn} ${curveMode === 'residual' ? styles.segBtnActive : ''}`}
                aria-pressed={curveMode === 'residual'}
                onClick={() => setCurveMode('residual')}
              >
                Residual Δmax
              </button>
            </div>
          </div>

          <div className={styles.svgWrap}>
            {curveMode === 'auras' ? (
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className={styles.svgChart}
                role="img"
                data-testid="bt-convergence-svg"
                aria-label={`Bradley-Terry MM Aura convergence over ${solved.iterations} iterations`}
              >
                {/* Horizontal gridlines */}
                {[auraDomain.max, 1500, auraDomain.min].map(tick => {
                  const y = yForAura(tick);
                  const isAnchor = tick === 1500;
                  return (
                    <g key={tick}>
                      <line
                        x1={padL}
                        x2={svgW - padR}
                        y1={y}
                        y2={y}
                        className={isAnchor ? styles.svgBaseline : styles.svgGrid}
                      />
                      <text
                        x={padL - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        className={styles.svgAxisLabel}
                      >
                        {tick}
                      </text>
                    </g>
                  );
                })}

                {/* X-axis iteration ticks */}
                {[0, Math.round(maxIterIdx / 2), maxIterIdx]
                  .filter((v, i, arr) => arr.indexOf(v) === i)
                  .map(iter => (
                    <text
                      key={iter}
                      x={xForIter(iter)}
                      y={svgH - 8}
                      textAnchor="middle"
                      className={styles.svgAxisLabel}
                    >
                      iter {iter}
                    </text>
                  ))}

                {/* Team trajectories */}
                {SIM_TEAMS.map(team => {
                  const pts = history
                    .map(pt => `${xForIter(pt.iteration).toFixed(1)},${yForAura(pt.auras[team.id]).toFixed(1)}`)
                    .join(' ');
                  const last = history[history.length - 1];
                  const endX = xForIter(last.iteration);
                  const endY = yForAura(last.auras[team.id]);
                  const labelY = endpointLabelY[team.id] ?? endY + 3.5;
                  return (
                    <g key={team.id}>
                      <polyline
                        points={pts}
                        fill="none"
                        stroke={team.color}
                        strokeWidth={2}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                      <circle cx={endX} cy={endY} r={3.2} fill={team.color} />
                      <text
                        x={endX + 7}
                        y={labelY}
                        className={styles.svgDataLabel}
                        fill={team.color}
                      >
                        {team.code} {last.auras[team.id].toFixed(0)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            ) : (
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className={styles.svgChart}
                role="img"
                data-testid="bt-convergence-svg"
                aria-label={`Bradley-Terry residual convergence over ${solved.iterations} iterations`}
              >
                {[0, -2, -4, -6].map(exp => {
                  const y = yForLogDelta(exp);
                  const isTol = exp === -6;
                  return (
                    <g key={exp}>
                      <line
                        x1={padL}
                        x2={svgW - padR}
                        y1={y}
                        y2={y}
                        className={isTol ? styles.svgBaseline : styles.svgGrid}
                      />
                      <text
                        x={padL - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        className={styles.svgAxisLabel}
                      >
                        1e{exp}
                      </text>
                    </g>
                  );
                })}

                <text
                  x={svgW - padR + 6}
                  y={yForLogDelta(-6) + 3.5}
                  className={styles.svgAxisLabel}
                >
                  tol 1e-6
                </text>

                {residualPoints.length > 0 && (
                  <polyline
                    points={residualPoints
                      .map(
                        pt =>
                          `${xForIter(pt.iteration).toFixed(1)},${yForLogDelta(pt.log10Delta).toFixed(1)}`,
                      )
                      .join(' ')}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}
                {residualPoints.map(pt => (
                  <circle
                    key={pt.iteration}
                    cx={xForIter(pt.iteration)}
                    cy={yForLogDelta(pt.log10Delta)}
                    r={2.5}
                    fill="var(--accent)"
                  />
                ))}

                {[1, Math.max(1, Math.round(maxIterIdx / 2)), maxIterIdx]
                  .filter((v, i, arr) => arr.indexOf(v) === i)
                  .map(iter => (
                    <text
                      key={iter}
                      x={xForIter(iter)}
                      y={svgH - 8}
                      textAnchor="middle"
                      className={styles.svgAxisLabel}
                    >
                      iter {iter}
                    </text>
                  ))}
              </svg>
            )}
          </div>

          <div className={styles.legendRow}>
            {rankedTeams.map(team => (
              <span key={team.id} className={styles.legendItem}>
                <span className={styles.teamSwatch} style={{ background: team.color }} />
                <span>
                  {team.name} ({solved.auras[team.id].toFixed(1)})
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
