import { css } from '@emotion/react';
import { useEffect, useRef } from 'react';
import BottomSheet, { type BottomSheetHandle } from './BottomSheet';
import { theme } from '../styles/theme';
import { APP_DOWNLOAD_COPY } from './appDownloadCopy';
import { getAppStore } from './appStore';
import {
  canShowAppDownloadSheet,
  markAppDownloadSheetShown,
} from './appDownloadSheet';
import { isNativeApp } from './bridge';
import appIcon from '../assets/images/favicon.png';
import { useAnalytics } from '../posthog/useAnalytics';

// 생성 결과를 먼저 볼 수 있도록 화면에 들어온 뒤 잠시 기다렸다가 연다.
const OPEN_DELAY_MS = 3000;

const AppDownloadBottomSheet = () => {
  const sheetRef = useRef<BottomSheetHandle>(null);
  const appStore = getAppStore();
  const { track } = useAnalytics();

  useEffect(() => {
    if (isNativeApp() || !appStore || !canShowAppDownloadSheet()) return;

    const timerId = window.setTimeout(() => {
      // 다른 창을 쓰는 중이면 겹쳐 열지 않고, 기록도 남기지 않아 다음 생성 때 다시 보여준다.
      if (document.querySelector('dialog[open]')) return;

      if (markAppDownloadSheetShown()) {
        sheetRef.current?.open();
        track('app_download_sheet_viewed', { platform: appStore.platform });
      }
    }, OPEN_DELAY_MS);

    return () => window.clearTimeout(timerId);
  }, [appStore, track]);

  if (!appStore) return null;

  return (
    <BottomSheet title={APP_DOWNLOAD_COPY.title} ref={sheetRef}>
      <div css={contentStyle}>
        <div css={previewStyle}>
          <span css={appIconStyle} aria-hidden="true">
            <img src={appIcon} alt="" width={48} height={48} />
            <span css={notificationDotStyle} />
          </span>
          <p css={descriptionStyle}>{APP_DOWNLOAD_COPY.description}</p>
        </div>
        <a
          href={appStore.url}
          css={downloadButtonStyle}
          onClick={() => {
            track('app_download_store_clicked', {
              platform: appStore.platform,
              location: 'bottom_sheet',
            });
            sheetRef.current?.close();
          }}
        >
          {APP_DOWNLOAD_COPY.downloadAction[appStore.platform]}
        </a>
        <button
          type="button"
          css={continueButtonStyle}
          onClick={() => sheetRef.current?.close()}
        >
          {APP_DOWNLOAD_COPY.continueOnWebAction}
        </button>
      </div>
    </BottomSheet>
  );
};

export default AppDownloadBottomSheet;

const contentStyle = css`
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 4px 0 calc(20px + env(safe-area-inset-bottom));
`;

const previewStyle = css`
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 16px;
  border: 1px solid ${theme.colors.stroke.brandWeak};
  border-radius: 20px;
  background: ${theme.colors.background.brandWeak};
`;

const appIconStyle = css`
  position: relative;
  flex-shrink: 0;
  width: 48px;
  height: 48px;

  img {
    display: block;
    width: 100%;
    height: 100%;
    filter: drop-shadow(
      0 2px 5px
        color-mix(in srgb, ${theme.colors.shadow.brand} 13%, transparent)
    );
  }
`;

// 카드 배경색 링으로 점을 아이콘과 분리해 새 소식 표시로 읽히게 한다.
const notificationDotStyle = css`
  position: absolute;
  top: -2px;
  right: -2px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: ${theme.colors.background.brandSolid};
  box-shadow: 0 0 0 2px ${theme.colors.background.brandWeak};
`;

const descriptionStyle = css`
  color: ${theme.colors.foreground.neutral};
  font-size: 15px;
  line-height: 22px;
  white-space: pre-line;
  word-break: keep-all;
`;

const downloadButtonStyle = css`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 56px;
  padding: 12px 20px;
  border-radius: 16px;
  background: ${theme.colors.background.brandSolid};
  color: ${theme.colors.foreground.onBrand};
  font-size: 17px;
  font-weight: 700;
  line-height: 24px;
  text-decoration: none;
  box-shadow: 0 4px 16px
    color-mix(in srgb, ${theme.colors.shadow.neutral} 6%, transparent);
`;

const continueButtonStyle = css`
  min-height: 40px;
  padding: 8px;
  border: 0;
  background: transparent;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 15px;
  line-height: 24px;
  cursor: pointer;
`;
