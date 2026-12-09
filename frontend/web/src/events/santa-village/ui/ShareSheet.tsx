import { css } from '@emotion/react';
import { useState } from 'react';
import { isNativeApp } from '../../../shared/bridge';
import { SANTA_VILLAGE_COPY } from '../copy';
import type { Shot } from '../flow/ownerFlow';
import { copyText } from './clipboard';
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
  readonly title: string;
  // 링크 위에 보일 두 줄 소개다.
  readonly text: string;
  readonly url: string;
}

interface ShareSheetProps {
  readonly shot: Shot | null;
  readonly link: ShareLink;
  readonly onClose: () => void;
  readonly onDone: (message: string) => void;
}

const ShareSheet = ({ shot, link, onClose, onDone }: ShareSheetProps) => {
  const [saving, setSaving] = useState(false);

  // 웹에서는 인스타그램 스토리를 바로 열 수 없다. 휴대폰의 공유 창에 사진만 넘기고, 사진을 넘길 수 없으면 저장한다.
  const sharePhoto = async (): Promise<void> => {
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
    setSaving(true);
    try {
      await savePhoto(shot.blob, FILE_NAME);
      onClose();
      onDone(isNativeApp() ? COPY.savedForStory : COPY.saved);
    } catch (error: unknown) {
      onClose();
      onDone(photoSaveFailure(error));
    } finally {
      setSaving(false);
    }
  };

  // 카카오톡이나 메시지에 붙여 넣으면 두 줄 소개가 링크 위에 보인다.
  const copyLink = async (): Promise<void> => {
    const copied = await copyText(`${link.text}\n\n${link.url}`);
    onClose();
    onDone(copied ? COPY.copied : COPY.copyFailed);
  };

  const shareLink = async (): Promise<void> => {
    if (!navigator.canShare?.(link)) {
      await copyLink();
      return;
    }
    try {
      await navigator.share(link);
    } catch {
      // 공유 창을 그냥 닫았다.
    }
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
          disabled={saving}
          onClick={(): void => void sharePhoto()}
        >
          {COPY.photo}
        </button>
        <button
          type="button"
          css={paperButton}
          onClick={(): void => void shareLink()}
        >
          {COPY.link}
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
