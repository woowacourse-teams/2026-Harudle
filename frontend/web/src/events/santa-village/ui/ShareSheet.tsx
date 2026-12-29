import { css, keyframes } from '@emotion/react';
import { useState } from 'react';
import { isIos } from '../../../shared/appStore';
import { isNativeApp } from '../../../shared/bridge';
import { SANTA_VILLAGE_COPY } from '../copy';
import type { SharePhoto } from '../flow/ownerFlow';
import { copyText } from './clipboard';
import { canShareNatively, shareNatively } from './nativeShare';
import {
  PAPER,
  PaperDialog,
  paperButton,
  plainButton,
  primaryButton,
  stackStyle,
} from './paper';
import { photoSaveFailure, savePhoto } from './savePhoto';

const COPY = SANTA_VILLAGE_COPY.share;
const FILE_NAME = 'santa-village.jpg';

export interface ShareLink {
  // 공유 창에만 넘기는 두 줄 소개다. 복사할 때는 링크 미리보기와 겹쳐서 넣지 않는다.
  readonly text: string;
  readonly url: string;
}

interface ShareSheetProps {
  // 공유 단계가 아니면 null이다.
  readonly photo: SharePhoto | null;
  readonly link: ShareLink;
  readonly onClose: () => void;
  readonly onDone: (message: string) => void;
}

// 앱이 돌려준 실패 문구는 사람에게 보여 줄 말이다.
const nativeShareFailure = (error: unknown): string =>
  error instanceof Error ? error.message : COPY.shareFailed;

// iOS 사파리는 내려받은 사진을 사진첩에 넣지 못해서, 공유 창에 파일을 넘겨 사진 저장을 고르게 한다.
const savesThroughShareSheet = (files: File[]): boolean =>
  !isNativeApp() &&
  isIos(navigator.userAgent, navigator.maxTouchPoints) &&
  navigator.canShare?.({ files }) === true;

const LinkIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect
      x="2.5"
      y="8.75"
      width="11"
      height="6.5"
      rx="3.25"
      transform="rotate(-45 12 12)"
    />
    <rect
      x="10.5"
      y="8.75"
      width="11"
      height="6.5"
      rx="3.25"
      transform="rotate(-45 12 12)"
    />
  </svg>
);

const SaveIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 4v11" />
    <path d="M7.5 10.5 12 15l4.5-4.5" />
    <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
  </svg>
);

const ShareSheet = ({ photo, link, onClose, onDone }: ShareSheetProps) => {
  const [busy, setBusy] = useState(false);
  const shot = photo?.status === 'ready' ? photo.shot : null;
  const native = canShareNatively();
  // 아이폰 카카오톡은 url과 text를 따로 받으면 말풍선 두 개로 올린다. 한 메시지로 가도록 글 하나에 담는다.
  const linkShare: ShareData = { text: `${link.text}\n${link.url}` };
  const linkShareable = native || navigator.canShare?.(linkShare) === true;

  const finish = (message: string): void => {
    onClose();
    onDone(message);
  };

  const run = (action: () => Promise<void>): void => {
    setBusy(true);
    void action().finally((): void => setBusy(false));
  };

  const saveWithLink = async (
    photo: Blob,
    copying: Promise<boolean>,
  ): Promise<void> => {
    const files = [new File([photo], FILE_NAME, { type: 'image/jpeg' })];
    if (savesThroughShareSheet(files)) {
      try {
        await navigator.share({ files });
      } catch {
        // 공유 창을 그냥 닫았다.
        return;
      }
    } else {
      try {
        await savePhoto(photo, FILE_NAME);
      } catch (error: unknown) {
        finish(photoSaveFailure(error));
        return;
      }
    }
    finish((await copying) ? COPY.savedWithLink : COPY.savedForStory);
  };

  // 링크만 복사한다. 소개 글을 붙이면 카카오톡 미리보기와 겹치고 인스타그램 링크 스티커에 넣을 수 없다.
  const shareLink = async (): Promise<void> => {
    if (native) {
      try {
        await shareNatively({ text: link.text, url: link.url });
      } catch (error: unknown) {
        finish(nativeShareFailure(error));
      }
      return;
    }
    if (linkShareable) {
      try {
        await navigator.share(linkShare);
      } catch {
        // 공유 창을 그냥 닫았다.
      }
      return;
    }
    const copied = await copyText(link.url);
    finish(copied ? COPY.copied : COPY.copyFailed);
  };

  return (
    <PaperDialog
      open={photo !== null}
      labelledBy="santa-share"
      onClose={onClose}
    >
      <h2 id="santa-share">{COPY.heading}</h2>
      {shot ? (
        <img src={shot.url} alt={COPY.imageAlt} css={[slotStyle, shotStyle]} />
      ) : photo?.status === 'failed' ? (
        <p css={[slotStyle, emptyStyle]}>{COPY.photoFailed}</p>
      ) : (
        <div
          role="status"
          aria-label={COPY.making}
          css={[slotStyle, emptyStyle, spinnerStyle]}
        />
      )}
      <div css={stackStyle}>
        <button
          type="button"
          css={[primaryButton, iconButtonStyle]}
          disabled={busy}
          onClick={(): void => run(shareLink)}
        >
          <LinkIcon />
          {linkShareable ? COPY.link : COPY.copyLink}
        </button>
        <button
          type="button"
          css={[paperButton, iconButtonStyle]}
          disabled={busy || !shot}
          onClick={(): void => {
            if (!shot) return;
            // 클립보드는 누른 그 순간에만 쓸 수 있어서, 다른 일을 기다리기 전에 복사를 시작한다.
            const copying = copyText(link.url);
            run(() => saveWithLink(shot.blob, copying));
          }}
        >
          <SaveIcon />
          {COPY.photo}
        </button>
        <button type="button" css={plainButton} onClick={onClose}>
          {COPY.close}
        </button>
      </div>
    </PaperDialog>
  );
};

export default ShareSheet;

// 사진이 준비돼도 창의 크기가 바뀌지 않게, 기다리는 자리도 사진과 같은 9:16 크기로 둔다.
const slotStyle = css`
  display: block;
  box-sizing: border-box;
  /* 화면 아래가 가려진 만큼 사진을 줄여 닫기 단추까지 보이게 한다. */
  height: min(calc(52vh - var(--village-cover, 0px)), 480px);
  aspect-ratio: 9 / 16;
  margin: 0 auto 12px;
  border-radius: 10px;
`;

const iconButtonStyle = css`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  & svg {
    flex: none;
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.9;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
`;

const shotStyle = css`
  box-shadow:
    0 1px 0 ${PAPER.edge},
    0 4px 12px rgb(30 40 80 / 22%);
`;

const emptyStyle = css`
  display: grid;
  place-items: center;
  padding: 16px;
  background: ${PAPER.line};
  color: ${PAPER.muted};
  text-align: center;
`;

const spin = keyframes`
  to { transform: rotate(360deg); }
`;

const spinnerStyle = css`
  &::after {
    content: '';
    box-sizing: border-box;
    width: 44px;
    height: 44px;
    border: 5px solid ${PAPER.cream};
    border-top-color: ${PAPER.red};
    border-radius: 50%;
    box-shadow: 0 2px 10px rgb(58 36 24 / 18%);
    animation: ${spin} 0.8s linear infinite;
  }
`;
