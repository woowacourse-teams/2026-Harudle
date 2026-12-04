import { css } from '@emotion/react';
import type { Notification } from '../../domain/notifications/notifications';
import profileFallbackImage from '../../assets/images/profile-fallback.svg';
import likeIcon from '../../assets/icons/notification-like.svg';
import commentIcon from '../../assets/icons/notification-comment.svg';
import { formatPublishedAt } from '../../shared/feed/formatPublishedAt';
import { theme } from '../../styles/theme';

interface NotificationItemProps {
  readonly notification: Notification;
  readonly onSelect: (notification: Notification) => void;
  readonly disabled: boolean;
}

// 서버 문구가 행위자 닉네임으로 시작할 때만 닉네임을 굵게 나눈다.
const splitActorName = (
  notification: Notification,
): { readonly name: string; readonly rest: string } | null => {
  const nickname = notification.actor?.nickname;
  if (!nickname || !notification.message.startsWith(nickname)) return null;
  return { name: nickname, rest: notification.message.slice(nickname.length) };
};

const NotificationItem = ({
  notification,
  onSelect,
  disabled,
}: NotificationItemProps) => {
  const actorName = splitActorName(notification);
  return (
    <li>
      <button
        type="button"
        css={buttonStyle}
        onClick={(): void => onSelect(notification)}
        disabled={disabled}
      >
        <span css={avatarWrapStyle}>
          <img
            src={notification.actor?.profileImageUrl || profileFallbackImage}
            alt=""
            css={avatarStyle}
            onError={(event): void => {
              if (
                event.currentTarget.getAttribute('src') !== profileFallbackImage
              )
                event.currentTarget.src = profileFallbackImage;
            }}
          />
          <span
            css={[
              kindStyle,
              notification.type === 'LIKE' ? likeKindStyle : commentKindStyle,
            ]}
            aria-hidden="true"
          />
        </span>
        <span css={messageStyle}>
          {actorName ? (
            <>
              <strong css={nameStyle}>{actorName.name}</strong>
              {actorName.rest}
            </>
          ) : (
            notification.message
          )}
          <time dateTime={notification.createdAt} css={timeStyle}>
            {formatPublishedAt(notification.createdAt)}
          </time>
        </span>
      </button>
    </li>
  );
};

export default NotificationItem;

const buttonStyle = css`
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 56px;
  padding: 6px 8px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  text-align: left;
  color: inherit;
  font: inherit;
  cursor: pointer;
  &:active {
    background: ${theme.colors.background.neutralSubtle};
  }
  &:focus-visible {
    outline: 2px solid ${theme.colors.stroke.focusRing};
    outline-offset: -2px;
  }
  &:disabled {
    cursor: default;
  }
`;

const avatarWrapStyle = css`
  position: relative;
  flex-shrink: 0;
  width: 44px;
  height: 44px;
`;

const avatarStyle = css`
  width: 44px;
  height: 44px;
  border-radius: 50%;
  object-fit: cover;
  background: ${theme.colors.stroke.brandWeak};
`;

const kindStyle = css`
  position: absolute;
  right: -3px;
  bottom: -2px;
  box-sizing: border-box;
  width: 20px;
  height: 20px;
  border: 2px solid ${theme.colors.background.surface};
  border-radius: 50%;
  &::before {
    content: '';
    position: absolute;
    inset: 3px;
    background-color: ${theme.colors.foreground.onBrand};
    -webkit-mask: url(${likeIcon}) center / contain no-repeat;
    mask: url(${likeIcon}) center / contain no-repeat;
  }
`;

const likeKindStyle = css`
  background: ${theme.colors.background.criticalSolid};
`;

const commentKindStyle = css`
  background: ${theme.colors.background.brandStrong};
  &::before {
    -webkit-mask-image: url(${commentIcon});
    mask-image: url(${commentIcon});
  }
`;

const messageStyle = css`
  min-width: 0;
  font-size: 14px;
  line-height: 20px;
  overflow-wrap: anywhere;
`;

const nameStyle = css`
  font-weight: 700;
`;

const timeStyle = css`
  margin-left: 4px;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 13px;
  white-space: nowrap;
`;
