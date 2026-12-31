import { css } from '@emotion/react';
import type { NativePushControls } from '../../domain/push/NativePushRegistration';
import { isNativeApp } from '../../shared/bridge';
import { theme } from '../../styles/theme';
import notificationIcon from '../../assets/icons/settings-notification.svg';

const NotificationToggle = ({
  push,
}: {
  readonly push?: NativePushControls | null;
}) => {
  if (!isNativeApp() || !push) return null;

  return (
    <div css={rowStyle}>
      <img css={iconStyle} src={notificationIcon} alt="" aria-hidden="true" />
      <div>
        <span id="push-notification-label">푸시 알림</span>
        <p css={descriptionStyle}>
          이 기기에서 새 만화, 댓글, 좋아요, 팔로우 알림을 받아요.
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-labelledby="push-notification-label"
        aria-checked={push.enabled}
        aria-busy={push.pending}
        disabled={push.pending}
        css={switchStyle}
        onClick={() => push.changeEnabled(!push.enabled)}
      />
    </div>
  );
};

export default NotificationToggle;

const rowStyle = css`
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr) auto;
  align-items: center;
  gap: 13px;
  min-height: 49px;
  padding: 6px 0;
  color: ${theme.colors.foreground.neutral};
  font-size: 15.5px;
  font-weight: 560;
  letter-spacing: -0.018em;
  line-height: 1.4;

  @media (max-width: 350px) {
    gap: 10px;
  }
`;

const iconStyle = css`
  display: block;
  width: 23px;
  height: 23px;
`;

const descriptionStyle = css`
  margin-top: 2px;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 12px;
  font-weight: 400;
  letter-spacing: normal;
  line-height: 18px;
`;

const switchStyle = css`
  position: relative;
  flex-shrink: 0;
  width: 44px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 14px;
  background: ${theme.colors.background.neutralWeak};
  cursor: pointer;
  transition: background-color 0.2s ease;

  &::after {
    content: '';
    position: absolute;
    top: 4px;
    left: 4px;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: ${theme.colors.background.surface};
    transition: transform 0.2s ease;
  }

  &[aria-checked='true'] {
    background: ${theme.colors.background.brandSolid};
  }

  &[aria-checked='true']::after {
    transform: translateX(16px);
  }

  @media (prefers-reduced-motion: reduce) {
    &,
    &::after {
      transition: none;
    }
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }

  &:focus-visible {
    outline: 3px solid ${theme.colors.stroke.focusRing};
    outline-offset: 2px;
  }
`;
