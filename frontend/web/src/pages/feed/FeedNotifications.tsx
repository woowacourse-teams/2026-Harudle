import { css } from '@emotion/react';
import { useRef } from 'react';
import { useNavigate } from 'react-router';
import type { Notification } from '../../domain/notifications/notifications';
import bellIcon from '../../assets/icons/notification-bell.svg';
import BottomSheet, { type BottomSheetHandle } from '../../shared/BottomSheet';
import { theme } from '../../styles/theme';
import NotificationList from './NotificationList';
import useNotifications from './useNotifications';
import { FEED_COPY } from './copy';

const MAX_BADGE_COUNT = 99;

const FeedNotifications = () => {
  const sheetRef = useRef<BottomSheetHandle>(null);
  const navigate = useNavigate();
  const { request, loadMoreRequest, execute, loadMore, markAllRead } =
    useNotifications();
  const unreadCount =
    request.status === 'success' ? request.data.unreadCount : 0;
  const hasUnread = unreadCount > 0;

  // 목록을 받은 뒤에 읽어야 이번에 연 시트에서 새 알림을 구분할 수 있다.
  const loadAndReadAll = async (): Promise<void> => {
    const data = await execute();
    if (data === null || data.unreadCount === 0) return;
    void markAllRead();
  };

  const handleOpen = (): void => {
    sheetRef.current?.open();
    void loadAndReadAll();
  };

  const handleSelect = (notification: Notification): void => {
    sheetRef.current?.close();
    void navigate(`/feeds/${encodeURIComponent(notification.feedId)}`);
  };

  return (
    <>
      <button
        type="button"
        css={bellButtonStyle}
        onClick={handleOpen}
        aria-haspopup="dialog"
        aria-label={
          hasUnread
            ? FEED_COPY.unreadNotificationsAction
            : FEED_COPY.notificationsAction
        }
      >
        <img src={bellIcon} alt="" />
        {hasUnread && (
          <span css={badgeStyle} aria-hidden="true">
            {unreadCount > MAX_BADGE_COUNT
              ? `${MAX_BADGE_COUNT}+`
              : unreadCount}
          </span>
        )}
      </button>
      <BottomSheet ref={sheetRef} title={FEED_COPY.notificationsTitle}>
        <NotificationList
          request={request}
          loadMoreRequest={loadMoreRequest}
          onRetry={(): void => {
            void loadAndReadAll();
          }}
          onLoadMore={(): void => {
            void loadMore();
          }}
          onSelect={handleSelect}
        />
      </BottomSheet>
    </>
  );
};

export default FeedNotifications;

const bellButtonStyle = css`
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  &:focus-visible {
    outline: 2px solid ${theme.colors.stroke.focusRing};
    border-radius: 50%;
  }
`;

const badgeStyle = css`
  position: absolute;
  top: 3px;
  left: 22px;
  box-sizing: border-box;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border: 2px solid ${theme.colors.background.surface};
  border-radius: 9px;
  background: ${theme.colors.background.criticalSolid};
  color: ${theme.colors.foreground.onBrand};
  font-size: 10px;
  font-weight: 700;
  line-height: 14px;
  text-align: center;
  font-variant-numeric: tabular-nums;
`;
