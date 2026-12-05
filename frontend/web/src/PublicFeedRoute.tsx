import { Outlet } from 'react-router';
import LoadingSpinner from './shared/LoadingSpinner';
import useSessionRestore from './useSessionRestore';
import NativeFollowNotification from './domain/push/NativeFollowNotification';
import NativePushRegistration, {
  type NativePushControls,
} from './domain/push/NativePushRegistration';

const PublicFeedRoute = ({
  onPushChange,
}: {
  readonly onPushChange?: (controls: NativePushControls | null) => void;
}) => {
  const { isRestoring } = useSessionRestore();

  if (isRestoring) return <LoadingSpinner />;

  return (
    <>
      <NativePushRegistration onChange={onPushChange} />
      <NativeFollowNotification />
      <Outlet />
    </>
  );
};

export default PublicFeedRoute;
