import { css } from '@emotion/react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { theme } from '../styles/theme';
import { findUnseenPatchNote, markPatchNoteSeen } from './patchNoteNotice';
import appIcon from '../assets/images/favicon.png';

// 로그인한 회원 화면에서만 렌더링한다.
const PatchNoteModal = () => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [note] = useState(() => findUnseenPatchNote());

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!note || !dialog || dialog.open) return;
    // 다른 창을 쓰는 중이면 겹쳐 열지 않고, 기록도 남기지 않아 다음에 다시 보여준다.
    if (document.querySelector('dialog[open]')) return;
    dialog.showModal();
  }, [note]);

  if (!note) return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      css={dialogStyle}
      aria-labelledby="patch-note-title"
      // 확인 버튼, 배경 클릭, Esc 중 무엇으로 닫아도 본 것으로 기록한다.
      onClose={() => markPatchNoteSeen()}
      onClick={(event) => {
        if (event.target === event.currentTarget) dialogRef.current?.close();
      }}
    >
      <header css={headerStyle}>
        <div css={headingStyle}>
          <p css={versionStyle}>{note.version} 업데이트</p>
          <h2 id="patch-note-title" css={titleStyle}>
            하루들이 새로워졌어요
          </h2>
        </div>
        <img css={appIconStyle} src={appIcon} alt="" width={60} height={60} />
      </header>

      <div css={bodyStyle}>
        <ul css={itemListStyle}>
          {note.items.map((item) => (
            <li key={item.title} css={itemStyle}>
              <span css={checkStyle} aria-hidden="true">
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m5 12.5 4.5 4.5L19 7.5" />
                </svg>
              </span>
              <span>
                <span css={itemTitleStyle}>{item.title}</span>
                <span css={itemDescriptionStyle}>{item.description}</span>
              </span>
            </li>
          ))}
        </ul>
        <button
          type="button"
          css={confirmButtonStyle}
          onClick={() => dialogRef.current?.close()}
        >
          확인했어요
        </button>
      </div>
    </dialog>,
    document.body,
  );
};

export default PatchNoteModal;

const dialogStyle = css`
  position: fixed;
  inset: 0;
  width: min(328px, calc(100% - 32px));
  max-width: none;
  max-height: calc(100dvh - 32px);
  margin: auto;
  padding: 0;
  border: 0;
  border-radius: 24px;
  overflow: auto;
  background: ${theme.colors.background.surface};
  color: ${theme.colors.foreground.neutral};
  letter-spacing: -0.35px;
  box-shadow: 0 24px 60px
    color-mix(in srgb, ${theme.colors.shadow.neutral} 18%, transparent);
  transform: translateY(12px) scale(0.97);
  opacity: 0;
  transition:
    transform 200ms ease,
    opacity 200ms ease,
    display 200ms allow-discrete,
    overlay 200ms allow-discrete;

  &[open] {
    transform: none;
    opacity: 1;
    transition-duration: 260ms;
    transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
  }

  &::backdrop {
    background: ${theme.colors.background.backdrop};
    opacity: 0;
    transition:
      opacity 200ms ease,
      display 200ms allow-discrete,
      overlay 200ms allow-discrete;
  }

  &[open]::backdrop {
    opacity: 1;
  }

  @starting-style {
    &[open] {
      transform: translateY(12px) scale(0.97);
      opacity: 0;
    }

    &[open]::backdrop {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    &,
    &[open],
    &::backdrop,
    &[open]::backdrop {
      transition: none;
    }
  }
`;

const headerStyle = css`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 28px 22px 22px;
  background: linear-gradient(
    180deg,
    ${theme.colors.stroke.brandWeak} 0%,
    ${theme.colors.background.brandWeak} 100%
  );
`;

const headingStyle = css`
  min-width: 0;
`;

const versionStyle = css`
  margin-bottom: 4px;
  color: ${theme.colors.foreground.brand};
  font-size: 13px;
  font-weight: 650;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
`;

const titleStyle = css`
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  line-height: 28px;
  letter-spacing: -0.5px;
  word-break: keep-all;
`;

const appIconStyle = css`
  flex-shrink: 0;
  width: 60px;
  height: 60px;
  border-radius: 16px;
  box-shadow: 0 4px 12px
    color-mix(in srgb, ${theme.colors.shadow.brand} 14%, transparent);
`;

const bodyStyle = css`
  display: flex;
  flex-direction: column;
  gap: 24px;
  padding: 22px 22px 20px;
`;

const itemListStyle = css`
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
`;

const itemStyle = css`
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
  word-break: keep-all;
`;

const checkStyle = css`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  margin-top: 1px;
  border-radius: 50%;
  background: ${theme.colors.stroke.brandWeak};
  color: ${theme.colors.foreground.brand};
`;

const itemTitleStyle = css`
  display: block;
  font-size: 15px;
  font-weight: 650;
  line-height: 22px;
`;

const itemDescriptionStyle = css`
  display: block;
  margin-top: 2px;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 13.5px;
  line-height: 20px;
`;

const confirmButtonStyle = css`
  width: 100%;
  min-height: 52px;
  padding: 14px;
  border: 0;
  border-radius: 14px;
  background: ${theme.colors.background.brandSolid};
  color: ${theme.colors.foreground.onBrand};
  font-size: 16px;
  font-weight: 700;
  line-height: 24px;
  cursor: pointer;

  &:active {
    background: ${theme.colors.background.brandStrong};
  }
`;
