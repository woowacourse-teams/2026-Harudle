import { describe, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react';

import NotFoundPage from './NotFoundPage';

jest.mock('react-router', () => ({
  useNavigate: () => jest.fn(),
}));
jest.mock('../../assets/images/request-fail.png', () => 'request-fail.png');

const robotsMeta = () =>
  document.head.querySelectorAll<HTMLMetaElement>('meta[name="robots"]');

describe('NotFoundPage', () => {
  it('없는 페이지가 열려 있는 동안 검색엔진 색인을 막는다', () => {
    const { unmount } = render(<NotFoundPage />);

    expect(robotsMeta()).toHaveLength(1);
    expect(robotsMeta()[0]?.content).toBe('noindex');

    unmount();

    expect(robotsMeta()).toHaveLength(0);
  });
});
