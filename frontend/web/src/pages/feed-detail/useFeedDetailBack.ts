import { useLocation, useNavigate } from 'react-router';
import { isFromApp } from '../../shared/appNavigation';

const useFeedDetailBack = (): (() => void) => {
  const navigate = useNavigate();
  const location = useLocation();
  const state: unknown = location.state;

  return (): void => {
    if (isFromApp(state)) {
      void navigate(-1);
      return;
    }

    void navigate('/', { replace: true });
  };
};

export default useFeedDetailBack;
