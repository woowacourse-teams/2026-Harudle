import { css } from '@emotion/react';
import { SANTA_VILLAGE_COPY } from '../copy';
import type { Shot } from '../flow/ownerFlow';
import { downloadUrl } from './download';
import {
  PAPER,
  PaperDialog,
  paperButton,
  plainButton,
  primaryButton,
  stackStyle,
} from './paper';

const COPY = SANTA_VILLAGE_COPY.share;
const FILE_NAME = 'santa-village.jpg';

interface ShareSheetProps {
  readonly shot: Shot | null;
  readonly shareText: string;
  readonly onClose: () => void;
  readonly onDone: (message: string) => void;
}

// 웹에서는 인스타그램 스토리를 바로 열 수 없다. 휴대폰의 공유 창에 사진을 넘기고, 공유 창이 없으면 사진을 저장한다.
const ShareSheet = ({ shot, shareText, onClose, onDone }: ShareSheetProps) => {
  const shareImage = async (): Promise<void> => {
    if (!shot) return;
    const files = [new File([shot.blob], FILE_NAME, { type: 'image/jpeg' })];
    if (navigator.canShare?.({ files })) {
      try {
        await navigator.share({ files });
      } catch {
        // 공유 창을 그냥 닫았다.
      }
      return;
    }
    downloadUrl(shot.url, FILE_NAME);
    onClose();
    onDone(COPY.saved);
  };

  // 카카오톡이나 메시지에 붙여 넣으면 두 줄 소개가 링크 위에 보인다.
  const copyLink = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(shareText);
    } catch {
      // 복사가 막힌 환경에서는 그냥 넘어간다.
    }
    onClose();
    onDone(COPY.copied);
  };

  return (
    <PaperDialog
      open={shot !== null}
      labelledBy="santa-share"
      onClose={onClose}
    >
      <h2 id="santa-share">{COPY.heading}</h2>
      {shot && <img src={shot.url} alt={COPY.imageAlt} css={shotStyle} />}
      <div css={stackStyle}>
        <button
          type="button"
          css={primaryButton}
          onClick={(): void => void shareImage()}
        >
          {COPY.sns}
        </button>
        <button
          type="button"
          css={paperButton}
          onClick={(): void => void copyLink()}
        >
          {COPY.copyLink}
        </button>
        <button type="button" css={plainButton} onClick={onClose}>
          {COPY.close}
        </button>
      </div>
    </PaperDialog>
  );
};

export default ShareSheet;

const shotStyle = css`
  display: block;
  height: min(52vh, 480px);
  margin: 0 auto 12px;
  border-radius: 10px;
  box-shadow:
    0 1px 0 ${PAPER.edge},
    0 4px 12px rgb(30 40 80 / 22%);
`;
