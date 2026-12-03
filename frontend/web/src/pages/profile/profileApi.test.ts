import { expect, it, jest } from '@jest/globals';
import { authFetch } from '../../shared/auth';
import { getProfileViewer } from './profileApi';

jest.mock('../../shared/auth', () => ({ authFetch: jest.fn() }));

it('공개 프로필이 미배정된 /me 응답에서 회원 ID를 읽는다', async () => {
  const me = {
    id: 'member-id',
    nickname: null,
    profileImageUrl: null,
    email: 'owner@example.test',
  };
  jest.mocked(authFetch).mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: async (): Promise<unknown> => me,
  } as Response);
  const controller = new AbortController();

  await expect(getProfileViewer(controller.signal)).resolves.toEqual({
    id: 'member-id',
    hasPublicProfile: false,
    editableProfile: null,
  });
  expect(authFetch).toHaveBeenCalledWith('/api/v1/me', {
    signal: controller.signal,
  });
});
