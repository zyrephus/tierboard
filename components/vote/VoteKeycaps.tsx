'use client';

import styles from './vote-keycaps.module.css';

export type KeycapAction = 'left' | 'skip' | 'right';

export interface VoteKeycapsProps {
  onPickLeft?: () => void;
  onSkip?: () => void;
  onPickRight?: () => void;
  leftName?: string;
  rightName?: string;
  disabled?: boolean;
  pressedKey?: KeycapAction | null;
  skeleton?: boolean;
}

export function VoteKeycaps({
  onPickLeft,
  onSkip,
  onPickRight,
  leftName,
  rightName,
  disabled = false,
  pressedKey = null,
  skeleton = false,
}: VoteKeycapsProps) {
  const isDisabled = disabled || skeleton;

  return (
    <div
      className={`${styles.row}${skeleton ? ` ${styles.skeleton}` : ''}`}
      role="group"
      aria-label="Voting controls"
    >
      <button
        type="button"
        className={`${styles.keycap} ${styles.keycapPick}`}
        data-keycap="left"
        data-pressed={pressedKey === 'left' ? 'true' : 'false'}
        disabled={isDisabled}
        tabIndex={skeleton ? -1 : undefined}
        onClick={onPickLeft}
        aria-label={leftName ? `Pick ${leftName} (Left Arrow)` : 'Pick Left (Left Arrow)'}
      >
        <span className={styles.glyph} aria-hidden="true">←</span>
        <span className={styles.label}>Pick Left</span>
      </button>

      <button
        type="button"
        className={`${styles.keycap} ${styles.keycapSkip}`}
        data-keycap="skip"
        data-pressed={pressedKey === 'skip' ? 'true' : 'false'}
        disabled={isDisabled}
        tabIndex={skeleton ? -1 : undefined}
        onClick={onSkip}
        aria-label="Skip matchup (Space)"
      >
        <span className={styles.label}>Skip</span>
        <span className={styles.legend} aria-hidden="true">Space</span>
      </button>

      <button
        type="button"
        className={`${styles.keycap} ${styles.keycapPick}`}
        data-keycap="right"
        data-pressed={pressedKey === 'right' ? 'true' : 'false'}
        disabled={isDisabled}
        tabIndex={skeleton ? -1 : undefined}
        onClick={onPickRight}
        aria-label={rightName ? `Pick ${rightName} (Right Arrow)` : 'Pick Right (Right Arrow)'}
      >
        <span className={styles.label}>Pick Right</span>
        <span className={styles.glyph} aria-hidden="true">→</span>
      </button>
    </div>
  );
}
