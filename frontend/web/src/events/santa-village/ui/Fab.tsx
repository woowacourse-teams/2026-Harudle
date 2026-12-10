import { css, keyframes } from '@emotion/react';
import { useState } from 'react';
import { SANTA_VILLAGE_COPY } from '../copy';
import type { VillageWorld } from '../scene/engine/village';
import { canvasToBlob, photoSaveFailure, savePhoto } from './savePhoto';
import { FAB } from './dock';
import { glass, PAPER } from './paper';

const COPY = SANTA_VILLAGE_COPY.fab;
const WIND_COOLDOWN_MS = 5200;

interface FabProps {
  readonly world: Pick<VillageWorld, 'shootPhoto' | 'wind' | 'nextView'>;
  readonly onSay: (message: string) => void;
  readonly carolOn: boolean;
  readonly onToggleCarol: () => void;
}

const Fab = ({ world, onSay, carolOn, onToggleCarol }: FabProps) => {
  const [flash, setFlash] = useState(0);
  const [calm, setCalm] = useState(true);
  const [saving, setSaving] = useState(false);

  return (
    <>
      <div css={fabStyle}>
        <button
          type="button"
          aria-label={COPY.photo}
          disabled={saving}
          onClick={(): void => {
            setSaving(true);
            setFlash((count): number => count + 1);
            canvasToBlob(world.shootPhoto())
              .then((photo) => savePhoto(photo, 'santa-village-photo.jpg'))
              .then(
                (): void => onSay(COPY.photoSaved),
                (error: unknown): void => onSay(photoSaveFailure(error)),
              )
              .finally((): void => setSaving(false));
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 8h3l1.6-2.4h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
            <circle cx="12" cy="13.2" r="3.6" />
          </svg>
        </button>
        <button
          type="button"
          aria-label={COPY.wind}
          disabled={!calm}
          onClick={(): void => {
            if (!world.wind()) return;
            setCalm(false);
            setTimeout((): void => setCalm(true), WIND_COOLDOWN_MS);
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 9h10.5a2.5 2.5 0 1 0-2.3-3.5" />
            <path d="M3 13h15a2.5 2.5 0 1 1-2.3 3.5" />
            <path d="M3 17h7.5a2 2 0 1 1-1.8 2.8" />
          </svg>
        </button>
        <button
          type="button"
          aria-label={COPY.view}
          onClick={(): void => onSay(COPY.views[world.nextView()])}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" />
            <circle cx="12" cy="12" r="2.8" />
          </svg>
        </button>
        <button
          type="button"
          aria-label={COPY.carol}
          aria-pressed={carolOn}
          onClick={onToggleCarol}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 17.5V6l10-2v11.5" />
            <circle cx="6.5" cy="17.5" r="2.5" />
            <circle cx="16.5" cy="15.5" r="2.5" />
            {!carolOn && <path d="M3.5 3.5l17 17" />}
          </svg>
        </button>
      </div>
      {flash > 0 && <div key={flash} css={flashStyle} aria-hidden="true" />}
    </>
  );
};

export default Fab;

const fabStyle = css`
  position: fixed;
  top: calc(${FAB.top}px + env(safe-area-inset-top));
  right: 16px;
  z-index: 6;
  display: flex;
  flex-direction: column;
  gap: ${FAB.gap}px;
  & button {
    ${glass};
    appearance: none;
    display: grid;
    place-items: center;
    width: ${FAB.size}px;
    height: ${FAB.size}px;
    padding: 0;
    border-radius: 50%;
    color: ${PAPER.ink};
    cursor: pointer;
    transition: transform 0.12s;
  }
  & button:active {
    transform: scale(0.92);
  }
  & button[aria-pressed='true'] {
    background: ${PAPER.red};
    color: ${PAPER.cream};
  }
  & button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  & svg {
    width: 24px;
    height: 24px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.9;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
`;

const flashOut = keyframes`
  from { opacity: 0.85; }
  to { opacity: 0; }
`;

const flashStyle = css`
  position: fixed;
  inset: 0;
  z-index: 20;
  background: #fff;
  opacity: 0;
  pointer-events: none;
  animation: ${flashOut} 0.4s ease-out;
  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;
