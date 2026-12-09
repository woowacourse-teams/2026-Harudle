import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react';
import useMonthlyDiaries from './useMonthlyDiaries';

const mockTrack = jest.fn<(...args: unknown[]) => void>();
const mockAuthFetch = jest.fn<(...args: unknown[]) => Promise<Response>>();

jest.mock('../../posthog/useAnalytics', () => ({
  useAnalytics: () => ({ track: mockTrack }),
}));

jest.mock('../../shared/auth', () => ({
  authFetch: (...args: unknown[]) => mockAuthFetch(...args),
}));

const createJsonResponse = (data: unknown): Response =>
  ({
    ok: true,
    status: 200,
    json: async () => data,
  }) as Response;

describe('useMonthlyDiaries', () => {
  beforeEach(() => {
    mockAuthFetch.mockReset();
    mockTrack.mockReset();
  });

  it('월별 일기 목록 조회가 성공하면 타임라인 조회 이벤트를 기록한다', async () => {
    mockAuthFetch.mockResolvedValueOnce(
      createJsonResponse({
        year: 2026,
        month: 8,
        days: [
          {
            date: '2026-08-24',
            exist: true,
            items: [
              {
                id: 'diary-1',
                title: '오늘의 일기',
                thumbnailUrl: 'https://example.com/diary.png',
              },
            ],
          },
        ],
      }),
    );

    renderHook(() => useMonthlyDiaries({ year: 2026, month: 8 }));

    await waitFor(() => {
      expect(mockTrack).toHaveBeenCalledWith('diary_timeline_viewed', {
        year: 2026,
        month: 8,
        diary_count: 1,
        has_diaries: true,
      });
    });
  });

  const monthly = (id: string) => ({
    year: 2026,
    month: 8,
    days: [
      {
        date: '2026-08-24',
        exist: true,
        items: [
          {
            id,
            title: '오늘의 일기',
            thumbnailUrl: 'https://example.com/diary.png',
          },
        ],
      },
    ],
  });

  const firstDiaryId = (
    request: ReturnType<typeof useMonthlyDiaries>['request'],
  ): string | undefined =>
    request.status === 'success' ? request.data.days[0].items[0].id : undefined;

  it('새로고침하면 목록을 유지한 채 다시 받아 교체한다', async () => {
    mockAuthFetch
      .mockResolvedValueOnce(createJsonResponse(monthly('diary-1')))
      .mockResolvedValueOnce(createJsonResponse(monthly('diary-2')));
    const { result } = renderHook(() =>
      useMonthlyDiaries({ year: 2026, month: 8 }),
    );
    await waitFor(() => {
      expect(firstDiaryId(result.current.request)).toBe('diary-1');
    });

    let refreshing: Promise<void> | undefined;
    act(() => {
      refreshing = result.current.refresh();
    });
    expect(result.current.refreshRequest.status).toBe('loading');
    expect(firstDiaryId(result.current.request)).toBe('diary-1');

    await act(async () => {
      await refreshing;
    });
    expect(firstDiaryId(result.current.request)).toBe('diary-2');
    expect(result.current.refreshRequest.status).toBe('success');
  });

  it('새로고침이 실패하면 기존 목록을 유지하고 실패 상태만 남긴다', async () => {
    mockAuthFetch
      .mockResolvedValueOnce(createJsonResponse(monthly('diary-1')))
      .mockRejectedValueOnce(new Error('새로고침 실패'));
    const { result } = renderHook(() =>
      useMonthlyDiaries({ year: 2026, month: 8 }),
    );
    await waitFor(() => {
      expect(firstDiaryId(result.current.request)).toBe('diary-1');
    });

    await act(async () => {
      await result.current.refresh();
    });

    expect(firstDiaryId(result.current.request)).toBe('diary-1');
    expect(result.current.refreshRequest.status).toBe('error');
  });

  it('새로고침 중 다른 달로 바꾸면 새로고침 상태를 초기화한다', async () => {
    mockAuthFetch
      .mockResolvedValueOnce(createJsonResponse(monthly('diary-1')))
      .mockImplementationOnce(() => new Promise<Response>(() => {}))
      .mockResolvedValueOnce(createJsonResponse(monthly('diary-3')));
    const { result, rerender } = renderHook(
      ({ month }: { month: 8 | 9 }) => useMonthlyDiaries({ year: 2026, month }),
      { initialProps: { month: 8 } },
    );
    await waitFor(() => {
      expect(firstDiaryId(result.current.request)).toBe('diary-1');
    });
    act(() => {
      void result.current.refresh();
    });
    expect(result.current.refreshRequest.status).toBe('loading');

    rerender({ month: 9 });

    expect(result.current.refreshRequest.status).toBe('idle');
    await waitFor(() => {
      expect(firstDiaryId(result.current.request)).toBe('diary-3');
    });
  });
});
