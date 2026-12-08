import { useLocation, useParams } from 'react-router';
import { isRecord } from '../../shared/utils';
import { FEED_DETAIL_COPY } from './copy';
import FeedDetailContent from './FeedDetailContent';
import FeedDetailError from './FeedDetailError';

const FeedDetailPage = () => {
  const { feedId } = useParams();
  const state: unknown = useLocation().state;

  if (!feedId) {
    return <FeedDetailError errorMessage={FEED_DETAIL_COPY.notFound} />;
  }

  const feedPushEventId =
    isRecord(state) && typeof state.feedPushEventId === 'string'
      ? state.feedPushEventId
      : undefined;
  return (
    <FeedDetailContent
      key={feedId}
      feedId={feedId}
      feedPushEventId={feedPushEventId}
    />
  );
};

export default FeedDetailPage;
