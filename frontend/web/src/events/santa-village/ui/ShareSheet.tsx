import { css } from '@emotion/react';
import { useState } from 'react';
import { isNativeApp } from '../../../shared/bridge';
import { uploadPhoto } from '../api/villageApi';
import { SANTA_VILLAGE_COPY } from '../copy';
import type { Shot } from '../flow/ownerFlow';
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
  readonly title: string;
  // 공유 창에만 넘기는 두 줄 소개다. 복사할 때는 링크 미리보기와 겹쳐서 넣지 않는다.
  readonly text: string;
  readonly url: string;
}

interface ShareSheetProps {
  readonly shot: Shot | null;
  readonly link: ShareLink;
  readonly onClose: () => void;
  readonly onDone: (message: string) => void;
}

// 앱이 돌려준 실패 문구는 사람에게 보여 줄 말이다.
const nativeShareFailure = (error: unknown): string =>
  error instanceof Error ? error.message : COPY.shareFailed;

const ShareSheet = ({ shot, link, onClose, onDone }: ShareSheetProps) => {
  const [busy, setBusy] = useState(false);
  const native = canShareNatively();
  const linkShareable = native || navigator.canShare?.(link) === true;

  const finish = (message: string): void => {
    onClose();
    onDone(message);
  };

  const run = (action: () => Promise<void>): void => {
    setBusy(true);
    void action().finally((): void => setBusy(false));
  };

  // 앱의 공유 창은 https 주소의 사진만 받아서, 사진을 올려 받은 주소를 넘긴다.
  // 웹에서는 휴대폰의 공유 창에 사진만 넘기고, 사진을 넘길 수 없으면 저장한다.
  const sharePhoto = async (photo: Blob): Promise<void> => {
    if (native) {
      let imageUrl: string;
      try {
        ({ imageUrl } = await uploadPhoto(photo));
      } catch {
        finish(COPY.shareFailed);
        return;
      }
      try {
        await shareNatively({ imageUrl });
      } catch (error: unknown) {
        finish(nativeShareFailure(error));
      }
      return;
    }
    const files = [new File([photo], FILE_NAME, { type: 'image/jpeg' })];
    if (navigator.canShare?.({ files })) {
      try {
        await navigator.share({ files });
      } catch {
        // 공유 창을 그냥 닫았다.
      }
      return;
    }
    try {
      await savePhoto(photo, FILE_NAME);
      finish(isNativeApp() ? COPY.savedForStory : COPY.saved);
    } catch (error: unknown) {
      finish(photoSaveFailure(error));
    }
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
        await navigator.share(link);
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
          disabled={busy}
          onClick={(): void => {
            if (shot) run(() => sharePhoto(shot.blob));
          }}
        >
          {COPY.photo}
        </button>
        <button
          type="button"
          css={paperButton}
          disabled={busy}
          onClick={(): void => run(shareLink)}
        >
          {linkShareable ? COPY.link : COPY.copyLink}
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
