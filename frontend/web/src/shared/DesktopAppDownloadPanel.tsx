import { css } from '@emotion/react';
import { theme } from '../styles/theme';
import { DESKTOP_APP_DOWNLOAD_COPY } from './appDownloadCopy';
import { APP_STORES, type AppStorePlatform } from './appStore';
import { isNativeApp } from './bridge';
import { useAnalytics } from '../posthog/useAnalytics';
import callMadeIcon from '../assets/icons/call_made.svg';
import appIcon from '../assets/images/favicon.png';
import androidQrCode from '../assets/images/app-download-qr-android.svg';
import iosQrCode from '../assets/images/app-download-qr-ios.svg';

interface StoreQrCode {
  readonly platform: AppStorePlatform;
  readonly label: string;
  readonly src: string;
}

const STORE_QR_CODES: readonly StoreQrCode[] = [
  { platform: 'ios', label: 'App Store', src: iosQrCode },
  { platform: 'android', label: 'Google Play', src: androidQrCode },
];

// 서비스 화면 왼쪽의 빈 공간에 휴대폰으로 스캔할 스토어 QR 코드를 보여준다.
const DesktopAppDownloadPanel = () => {
  const { track } = useAnalytics();

  if (isNativeApp()) return null;

  return (
    // 페이지 옆의 보조 안내라 본문의 제목·목록 구조에 섞이지 않게 일반 요소로 둔다.
    <aside css={panelStyle} aria-label={DESKTOP_APP_DOWNLOAD_COPY.title}>
      <img src={appIcon} alt="" width={56} height={56} css={appIconStyle} />
      <p css={titleStyle}>{DESKTOP_APP_DOWNLOAD_COPY.title}</p>
      <p css={descriptionStyle}>{DESKTOP_APP_DOWNLOAD_COPY.description}</p>
      <div css={qrCodeListStyle}>
        {STORE_QR_CODES.map(({ platform, label, src }) => (
          <div key={platform} css={qrCodeItemStyle}>
            <span css={qrCodeCardStyle}>
              <img
                src={src}
                alt={`${label} 하루들 설치 QR 코드`}
                width={96}
                height={96}
              />
            </span>
            <a
              css={storeLinkStyle}
              href={APP_STORES[platform].url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                track('app_download_store_clicked', {
                  platform,
                  location: 'desktop_panel',
                })
              }
            >
              {label}
              <img src={callMadeIcon} alt="" width={16} height={16} />
            </a>
          </div>
        ))}
      </div>
    </aside>
  );
};

export default DesktopAppDownloadPanel;

// 서비스 화면 옆에 QR 코드를 둘 공간이 있을 때만 보여준다.
const panelStyle = css`
  display: none;

  @media (min-width: 1080px) {
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: calc((100% - var(--app-max-width)) / 2);
    text-align: center;
  }
`;

const appIconStyle = css`
  filter: drop-shadow(
    0 2px 6px color-mix(in srgb, ${theme.colors.shadow.brand} 16%, transparent)
  );
`;

const titleStyle = css`
  margin-top: 16px;
  color: ${theme.colors.foreground.neutral};
  font-size: 20px;
  font-weight: 700;
  line-height: 28px;
`;

const descriptionStyle = css`
  margin-top: 8px;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 15px;
  line-height: 22px;
  white-space: pre-line;
  word-break: keep-all;
`;

const qrCodeListStyle = css`
  display: flex;
  gap: 16px;
  margin-top: 24px;
`;

const qrCodeItemStyle = css`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
`;

const qrCodeCardStyle = css`
  padding: 12px;
  border: 1px solid ${theme.colors.stroke.brandWeak};
  border-radius: 16px;
  background: ${theme.colors.background.surface};
  box-shadow: 0 4px 16px
    color-mix(in srgb, ${theme.colors.shadow.neutral} 6%, transparent);

  img {
    display: block;
  }
`;

const storeLinkStyle = css`
  display: flex;
  align-items: center;
  gap: 2px;
  color: ${theme.colors.foreground.neutral};
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  &:focus-visible {
    border-radius: 4px;
    outline: 2px solid ${theme.colors.stroke.focusRing};
    outline-offset: 2px;
  }
`;
