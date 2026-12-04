import { css } from '@emotion/react';
import { useId } from 'react';
import type { Notification } from '../../domain/notifications/notifications';
import ActionButton from '../../shared/ActionButton';
import { theme } from '../../styles/theme';
import type { NotificationsState } from './useNotifications';
import NotificationItem from './NotificationItem';
import { groupNotifications } from './groupNotifications';
import { FEED_COPY } from './copy';

interface NotificationListProps extends Pick<
  NotificationsState,
  'request' | 'loadMoreRequest' | 'isBusy'
> {
  readonly onRetry: () => void;
  readonly onLoadMore: () => void;
  readonly onSelect: (notification: Notification) => void;
}

const NotificationList = ({
  request,
  loadMoreRequest,
  onRetry,
  onLoadMore,
  onSelect,
  isBusy,
}: NotificationListProps) => {
  const groupIdPrefix = useId();
  if (request.status === 'idle' || request.status === 'loading')
    return <div css={feedbackStyle} aria-busy="true" />;

  if (request.status === 'error')
    return (
      <div css={feedbackStyle} role="alert">
        <p>{FEED_COPY.notificationsLoadError}</p>
        <ActionButton
          label={FEED_COPY.retry}
          variant="secondary"
          onClick={onRetry}
        />
      </div>
    );

  const { items, hasNext } = request.data;
  if (items.length === 0 && !hasNext)
    return <p css={feedbackStyle}>{FEED_COPY.notificationsEmpty}</p>;
  const isLoadingMore = loadMoreRequest.status === 'loading';

  return (
    <>
      {groupNotifications(items).map((group) => (
        <section
          key={group.title}
          css={groupStyle}
          aria-labelledby={`${groupIdPrefix}-${group.title}`}
        >
          <h3 id={`${groupIdPrefix}-${group.title}`} css={groupTitleStyle}>
            {group.title}
          </h3>
          <ul>
            {group.items.map((notification) => (
              <NotificationItem
                key={notification.id}
                notification={notification}
                onSelect={onSelect}
                disabled={isBusy}
              />
            ))}
          </ul>
        </section>
      ))}
      {loadMoreRequest.status === 'error' && (
        <p css={errorStyle} role="alert">
          {FEED_COPY.notificationsLoadError}
        </p>
      )}
      {hasNext && (
        <div css={moreStyle}>
          <ActionButton
            label={
              isLoadingMore
                ? FEED_COPY.loadingMoreAction
                : loadMoreRequest.status === 'error'
                  ? FEED_COPY.retry
                  : FEED_COPY.loadMoreAction
            }
            variant="secondary"
            disabled={isBusy}
            onClick={onLoadMore}
          />
        </div>
      )}
    </>
  );
};

export default NotificationList;

const feedbackStyle = css`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  min-height: 162px;
  padding: 24px 0;
  font-size: 14px;
  line-height: 21px;
  text-align: center;
  color: ${theme.colors.foreground.neutralMuted};
`;

const groupStyle = css`
  & + & {
    margin-top: 16px;
  }
`;

const groupTitleStyle = css`
  margin: 8px 0 4px;
  font-size: 15px;
  font-weight: 700;
  line-height: 22px;
`;

const moreStyle = css`
  padding: 16px 0 24px;
`;

const errorStyle = css`
  padding: 12px 0;
  color: ${theme.colors.foreground.neutralMuted};
  font-size: 12px;
  line-height: 18px;
`;
