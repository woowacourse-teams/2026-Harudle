import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Feed } from '../../domain/feeds/feedList';
import { RequestError } from '../../shared/api';
import { FROM_APP_STATE } from '../../shared/appNavigation';
import type { getFeedDetail } from '../../domain/feeds/feedDetail';
import type {
  FeedComment,
  FeedCommentsResponse,
  getFeedComments,
} from '../../domain/feeds/feedComments';
import type { deleteFeedComment } from '../../domain/feeds/feedCommentDelete';
import type { createFeedComment } from '../../domain/feeds/feedCommentCreate';
import { FEED_DETAIL_COPY } from './copy';
import FeedDetailPage from './FeedDetailPage';
import FeedDetailContent from './FeedDetailContent';

const mockAddToast = jest.fn();
jest.mock('../../shared/ToastContext', () => ({
  useToastContext: () => ({ addToast: mockAddToast }),
}));

const mockNavigate = jest.fn();
let mockLocationState: unknown = null;
const mockTrack = jest.fn();
jest.mock('../../posthog/useAnalytics', () => ({
  useAnalytics: () => ({ track: mockTrack }),
}));
jest.mock('react-router', () => ({
  Link: ({
    to,
    children,
  }: {
    readonly to: string;
    readonly children: React.ReactNode;
  }) => <a href={to}>{children}</a>,
  useNavigate: () => mockNavigate,
  useLocation: () => ({ state: mockLocationState }),
  useParams: () => ({ feedId: 'feed-1' }),
}));
jest.mock('../../assets/images/harudle-logo.webp', () => 'logo.webp');
jest.mock('../../assets/images/loading-animation.webp', () => 'loading.webp');
jest.mock('../../assets/images/request-fail.png', () => 'request-fail.png');
jest.mock('../../assets/images/profile-fallback.svg', () => 'fallback.svg');
jest.mock('../../assets/icons/back.svg', () => 'back.svg');
jest.mock('../../assets/icons/feed-category-chevron.svg', () => 'chevron.svg');
jest.mock('../../assets/icons/feed-more.svg', () => 'more.svg');
jest.mock('../../assets/icons/feed-heart.svg', () => 'heart.svg');
jest.mock('../../assets/icons/feed-heart-filled.svg', () => 'heart-filled.svg');
jest.mock('../../assets/icons/feed-comment.svg', () => 'comment.svg');
jest.mock('../../assets/icons/feed-comment-submit.svg', () => 'send.svg');
jest.mock('../../assets/icons/feed-send.svg', () => 'share.svg');
jest.mock('../../assets/icons/kakao.svg', () => 'kakao.svg');
jest.mock('../../assets/icons/link.svg', () => 'link.svg');
jest.mock('../../assets/icons/check.svg', () => 'check.svg');
jest.mock('../../assets/icons/delete.svg', () => 'delete.svg');
jest.mock('../../assets/icons/report.svg', () => 'report.svg');
jest.mock('../../assets/icons/block.svg', () => 'block.svg');
jest.mock('../../assets/icons/bottom-sheet-close.svg', () => 'close.svg');
const mockCaptureError = jest.fn();
jest.mock('../../posthog/useErrorTracking', () => ({
  useErrorTracking: () => ({ captureError: mockCaptureError }),
}));
const mockGetFeedDetail = jest.fn<typeof getFeedDetail>();
const mockGetFeedComments = jest.fn<typeof getFeedComments>();
const mockDeleteComment = jest.fn<typeof deleteFeedComment>();
const mockCreateComment = jest.fn<typeof createFeedComment>();
jest.mock('../../domain/feeds/feedDetail', () => ({
  getFeedDetail: (
    ...args: Parameters<typeof getFeedDetail>
  ): ReturnType<typeof getFeedDetail> => mockGetFeedDetail(...args),
}));
jest.mock('../../domain/feeds/feedComments', () => ({
  getFeedComments: (
    ...args: Parameters<typeof getFeedComments>
  ): ReturnType<typeof getFeedComments> => mockGetFeedComments(...args),
}));
jest.mock('../../domain/feeds/feedCommentDelete', () => ({
  deleteFeedComment: (
    ...args: Parameters<typeof deleteFeedComment>
  ): ReturnType<typeof deleteFeedComment> => mockDeleteComment(...args),
}));
jest.mock('../../domain/feeds/feedCommentCreate', () => ({
  ...jest.requireActual<typeof import('../../domain/feeds/feedCommentCreate')>(
    '../../domain/feeds/feedCommentCreate',
  ),
  createFeedComment: (
    ...args: Parameters<typeof createFeedComment>
  ): ReturnType<typeof createFeedComment> => mockCreateComment(...args),
}));

const feed: Feed = {
  id: 'feed-1',
  author: { id: 'user-1', nickname: '네오', profileImageUrl: '/profile.svg' },
  category: { id: 1, name: '일상' },
  imageUrl: '/comic.webp',
  imageUrlExpiresAt: '2099-10-11T12:00:00+09:00',
  publishedAt: '2026-10-11T12:00:00+09:00',
  likeCount: 12,
  likedByMe: false,
  commentCount: 1,
  isMine: false,
  shareUrl: 'https://harudle.com/feeds/feed-1',
};
const comment: FeedComment = {
  id: 'comment-1',
  author: feed.author,
  content: '첫 댓글',
  createdAt: '2026-10-11T12:00:00+09:00',
  isMine: true,
};

const prepareDialogs = (): void => {
  document.querySelectorAll('dialog').forEach((dialog): void => {
    Object.defineProperties(dialog, {
      showModal: { value: (): void => dialog.setAttribute('open', '') },
      close: { value: (): void => dialog.removeAttribute('open') },
    });
  });
};

const openDelete = async (
  user: ReturnType<typeof userEvent.setup>,
): Promise<void> => {
  const row = screen.getByText(comment.content).closest('li');
  if (!row) throw new Error('댓글이 없습니다.');
  await user.click(within(row).getByRole('button'));
  await user.click(screen.getByRole('button', { name: /댓글 삭제$/ }));
};

beforeEach((): void => {
  mockLocationState = null;
  localStorage.clear();
  mockGetFeedDetail.mockReset().mockResolvedValue(feed);
  mockGetFeedComments
    .mockReset()
    .mockResolvedValue({ items: [comment], nextCursor: null, hasNext: false });
  mockDeleteComment.mockReset();
  mockCreateComment.mockReset();
});

afterEach((): void => {
  jest.restoreAllMocks();
});

describe('같은 피드의 알림으로 새로고침', (): void => {
  it('새로 읽은 피드가 삭제됐으면 기존 상세 화면을 숨긴다', async (): Promise<void> => {
    const { rerender } = render(<FeedDetailPage />);
    expect(await screen.findByRole('article')).toBeVisible();

    mockGetFeedDetail.mockRejectedValueOnce(
      new RequestError({
        type: 'about:blank',
        title: '피드 없음',
        status: 404,
        detail: '삭제된 피드입니다.',
        instance: '/api/v1/feeds/feed-1',
        code: 'FEED_NOT_FOUND',
      }),
    );
    mockLocationState = { ...FROM_APP_STATE, feedPushEventId: 'next-event' };
    rerender(<FeedDetailPage />);

    expect(await screen.findByText('삭제된 피드입니다.')).toBeVisible();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });

  it('등록 응답 전에 새로 읽은 목록에 등록된 댓글이 있어도 댓글과 수를 한 번만 반영한다', async (): Promise<void> => {
    localStorage.setItem('harudle.has-completed-oauth', 'true');
    const created = { ...comment, id: 'comment-new', content: '등록할 댓글' };
    let resolveCreate: ((value: FeedComment) => void) | undefined;
    mockCreateComment.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );
    const user = userEvent.setup();
    const { rerender } = render(<FeedDetailPage />);
    const input = await screen.findByPlaceholderText(
      FEED_DETAIL_COPY.commentPlaceholder,
    );
    await user.type(input, created.content);
    const form = input.closest('form');
    if (!form) throw new Error('댓글 입력 폼이 없습니다');
    fireEvent.submit(form);
    expect(input).toBeDisabled();
    expect(mockCreateComment).toHaveBeenCalledTimes(1);

    mockGetFeedDetail.mockResolvedValue({ ...feed, commentCount: 2 });
    mockGetFeedComments.mockResolvedValue({
      items: [comment, created],
      nextCursor: null,
      hasNext: false,
    });
    mockLocationState = { ...FROM_APP_STATE, feedPushEventId: 'next-event' };
    rerender(<FeedDetailPage />);

    expect(await screen.findByText(created.content)).toBeVisible();
    expect(input).toBeDisabled();
    expect(input).toHaveValue(created.content);
    await act(async (): Promise<void> => {
      resolveCreate?.(created);
    });

    expect(input).toBeEnabled();
    expect(input).toHaveValue('');
    expect(screen.getAllByText(created.content)).toHaveLength(1);
    expect(screen.getByRole('button', { name: '댓글 2개' })).toBeVisible();
    expect(mockGetFeedDetail).toHaveBeenCalledTimes(3);
    expect(mockGetFeedComments).toHaveBeenCalledTimes(3);
  });

  it('등록에 성공한 뒤 다시 조회하지 못해도 새 댓글을 표시한다', async (): Promise<void> => {
    localStorage.setItem('harudle.has-completed-oauth', 'true');
    const created = { ...comment, id: 'comment-new', content: '등록된 댓글' };
    let resolveCreate: ((value: FeedComment) => void) | undefined;
    mockCreateComment.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );
    const user = userEvent.setup();
    const { rerender } = render(<FeedDetailPage />);
    const input = await screen.findByPlaceholderText(
      FEED_DETAIL_COPY.commentPlaceholder,
    );
    await user.type(input, created.content);
    const form = input.closest('form');
    if (!form) throw new Error('댓글 입력 폼이 없습니다');
    fireEvent.submit(form);
    expect(input).toBeDisabled();

    mockLocationState = { ...FROM_APP_STATE, feedPushEventId: 'next-event' };
    await act(async (): Promise<void> => {
      rerender(<FeedDetailPage />);
    });
    expect(mockGetFeedComments).toHaveBeenCalledTimes(2);
    expect(
      within(screen.getByRole('list')).queryByText(created.content),
    ).not.toBeInTheDocument();

    mockGetFeedDetail.mockRejectedValueOnce(new Error('상세 조회 실패'));
    mockGetFeedComments.mockRejectedValueOnce(new Error('댓글 조회 실패'));
    await act(async (): Promise<void> => {
      resolveCreate?.(created);
    });

    expect(mockGetFeedComments).toHaveBeenCalledTimes(3);
    expect(
      within(screen.getByRole('list')).getByText(created.content),
    ).toBeVisible();
    expect(input).toBeEnabled();
    expect(input).toHaveValue('');
  });

  it('알림을 받아 조회가 실패해도 등록 중인 댓글의 입력과 실패 안내를 보존한다', async (): Promise<void> => {
    localStorage.setItem('harudle.has-completed-oauth', 'true');
    let rejectCreate: ((reason: Error) => void) | undefined;
    mockCreateComment.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectCreate = reject;
        }),
    );
    const user = userEvent.setup();
    const { rerender } = render(<FeedDetailPage />);
    const input = await screen.findByPlaceholderText(
      FEED_DETAIL_COPY.commentPlaceholder,
    );
    await user.type(input, '작성 중인 댓글');
    const form = input.closest('form');
    if (!form) throw new Error('댓글 입력 폼이 없습니다');
    fireEvent.submit(form);
    expect(input).toBeDisabled();

    mockGetFeedDetail.mockRejectedValueOnce(
      new Error('일시적인 네트워크 오류'),
    );
    mockGetFeedComments.mockRejectedValueOnce(
      new Error('일시적인 네트워크 오류'),
    );
    mockLocationState = { ...FROM_APP_STATE, feedPushEventId: 'next-event' };
    await act(async (): Promise<void> => {
      rerender(<FeedDetailPage />);
    });

    expect(screen.getByText(comment.content)).toBeVisible();
    expect(input).toBeDisabled();
    await act(async (): Promise<void> => {
      rejectCreate?.(new Error('등록 실패'));
    });
    expect(input).toBeEnabled();
    expect(input).toHaveValue('작성 중인 댓글');
    expect(screen.getByRole('alert')).toHaveTextContent(
      FEED_DETAIL_COPY.commentSubmitError,
    );
  });
});

describe('피드 상세 뒤로가기', (): void => {
  it.each([false, true])(
    '목록에서 진입하면 이전 화면으로 돌아간다 (조회 실패: %s)',
    async (isError): Promise<void> => {
      mockLocationState = FROM_APP_STATE;
      if (isError)
        mockGetFeedDetail.mockRejectedValueOnce(new Error('조회 실패'));
      const user = userEvent.setup();
      render(<FeedDetailPage />);

      await user.click(
        await screen.findByRole('button', { name: '뒤로가기 아이콘' }),
      );

      expect(mockNavigate).toHaveBeenCalledWith(-1);
    },
  );

  it.each([false, true])(
    '직접 진입하면 상세 기록을 홈으로 교체한다 (조회 실패: %s)',
    async (isError): Promise<void> => {
      if (isError)
        mockGetFeedDetail.mockRejectedValueOnce(new Error('조회 실패'));
      const user = userEvent.setup();
      render(<FeedDetailPage />);

      await user.click(
        await screen.findByRole('button', { name: '뒤로가기 아이콘' }),
      );

      expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true });
    },
  );
});

describe('피드 상세 댓글 더 보기', (): void => {
  const firstPage: FeedCommentsResponse = {
    items: [comment],
    nextCursor: 'cursor-1',
    hasNext: true,
  };
  const secondComment: FeedComment = {
    ...comment,
    id: 'comment-2',
    content: '두 번째 댓글',
    isMine: false,
  };

  it('서버 커서로 목록을 이어 붙이고 마지막 페이지에서 버튼을 숨긴다', async (): Promise<void> => {
    const user = userEvent.setup();
    mockGetFeedComments
      .mockResolvedValueOnce(firstPage)
      .mockResolvedValueOnce({
        items: [secondComment],
        nextCursor: 'cursor-2',
        hasNext: true,
      })
      .mockResolvedValueOnce({
        items: [{ ...secondComment, id: 'comment-3', content: '세 번째 댓글' }],
        nextCursor: null,
        hasNext: false,
      });
    render(<FeedDetailPage />);

    await user.click(await screen.findByRole('button', { name: '더 보기' }));
    expect(await screen.findByText(secondComment.content)).toBeInTheDocument();
    expect(screen.getByText(comment.content)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(mockGetFeedComments).toHaveBeenNthCalledWith(2, {
      feedId: feed.id,
      cursor: 'cursor-1',
      size: 50,
      signal: expect.any(AbortSignal),
    });

    await user.click(screen.getByRole('button', { name: '더 보기' }));
    expect(await screen.findByText('세 번째 댓글')).toBeInTheDocument();
    expect(mockGetFeedComments).toHaveBeenNthCalledWith(3, {
      feedId: feed.id,
      cursor: 'cursor-2',
      size: 50,
      signal: expect.any(AbortSignal),
    });
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(
      screen.queryByRole('button', { name: '더 보기' }),
    ).not.toBeInTheDocument();
    expect(mockGetFeedDetail).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith(
      'api_requested',
      expect.objectContaining({
        operation: 'feed_comments',
        feed_id: feed.id,
        request_reason: 'first_page',
      }),
    );
    expect(mockTrack).toHaveBeenCalledWith(
      'api_requested',
      expect.objectContaining({
        operation: 'feed_comments',
        feed_id: feed.id,
        request_reason: 'load_more',
      }),
    );
    expect(mockTrack).toHaveBeenCalledWith(
      'api_requested',
      expect.objectContaining({ operation: 'feed_detail', feed_id: feed.id }),
    );
  });

  it('실패는 컴포넌트에서 알리고 기존 댓글을 유지한 채 같은 커서로 재시도한다', async (): Promise<void> => {
    const user = userEvent.setup();
    mockGetFeedComments
      .mockResolvedValueOnce(firstPage)
      .mockRejectedValueOnce(new Error('추가 조회 실패'))
      .mockResolvedValueOnce({
        items: [secondComment],
        nextCursor: null,
        hasNext: false,
      });
    render(<FeedDetailPage />);

    await user.click(await screen.findByRole('button', { name: '더 보기' }));
    expect(mockAddToast).toHaveBeenCalledWith(
      {
        type: 'error',
        message: '댓글을 더 불러오지 못했어요. 다시 시도해 주세요.',
      },
      2000,
    );
    expect(screen.getByText(comment.content)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '더 보기' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: '더 보기' }));
    expect(await screen.findByText(secondComment.content)).toBeInTheDocument();
    expect(mockGetFeedComments.mock.calls[1][0].cursor).toBe('cursor-1');
    expect(mockGetFeedComments.mock.calls[2][0].cursor).toBe('cursor-1');
    expect(mockAddToast).toHaveBeenCalledTimes(1);
  });

  it('추가 조회 중 삭제한 댓글을 유지하고 중복 클릭을 막으며 새 댓글을 추가한다', async (): Promise<void> => {
    const user = userEvent.setup();
    let resolveNext: ((page: FeedCommentsResponse) => void) | undefined;
    mockGetFeedComments.mockResolvedValueOnce(firstPage).mockImplementationOnce(
      (): Promise<FeedCommentsResponse> =>
        new Promise((resolve): void => {
          resolveNext = resolve;
        }),
    );
    mockDeleteComment.mockResolvedValueOnce(undefined);
    render(<FeedDetailPage />);

    await user.click(await screen.findByRole('button', { name: '더 보기' }));
    const pendingButton = screen.getByRole('button', {
      name: '불러오는 중...',
    });
    expect(pendingButton).toBeDisabled();
    fireEvent.click(pendingButton);
    expect(mockGetFeedComments).toHaveBeenCalledTimes(2);
    expect(screen.getByText(comment.content)).toBeInTheDocument();
    prepareDialogs();
    await openDelete(user);
    await user.click(screen.getByRole('button', { name: /댓글 삭제$/ }));
    expect(screen.queryByText(comment.content)).not.toBeInTheDocument();
    expect(
      screen.queryByText('첫 번째 댓글을 남겨보세요.'),
    ).not.toBeInTheDocument();
    expect(pendingButton).toBeDisabled();

    await act(async (): Promise<void> => {
      resolveNext?.({
        items: [secondComment],
        nextCursor: null,
        hasNext: false,
      });
    });
    expect(screen.getByText(secondComment.content)).toBeInTheDocument();
    expect(screen.queryByText(comment.content)).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(
      screen.getByRole('button', { name: '댓글 0개' }),
    ).toBeInTheDocument();
  });

  it('피드 전환 시 추가 조회를 취소하고 새 댓글 커서로 시작한다', async (): Promise<void> => {
    const user = userEvent.setup();
    let resolvePrevious: ((page: FeedCommentsResponse) => void) | undefined;
    mockGetFeedComments
      .mockResolvedValueOnce(firstPage)
      .mockImplementationOnce(
        (): Promise<FeedCommentsResponse> =>
          new Promise((resolve): void => {
            resolvePrevious = resolve;
          }),
      )
      .mockResolvedValueOnce({
        items: [secondComment],
        nextCursor: 'new-cursor',
        hasNext: true,
      })
      .mockResolvedValueOnce({ items: [], nextCursor: null, hasNext: false });
    const { rerender } = render(<FeedDetailContent feedId={feed.id} />);
    await user.click(await screen.findByRole('button', { name: '더 보기' }));
    const previousSignal = mockGetFeedComments.mock.calls[1][0].signal;

    rerender(<FeedDetailContent feedId="feed-2" />);
    expect(previousSignal?.aborted).toBe(true);
    expect(await screen.findByText(secondComment.content)).toBeInTheDocument();
    expect(mockGetFeedComments).toHaveBeenNthCalledWith(3, {
      feedId: 'feed-2',
      size: 50,
      signal: expect.any(AbortSignal),
    });

    await act(async (): Promise<void> => {
      resolvePrevious?.({ items: [comment], nextCursor: null, hasNext: false });
    });
    expect(screen.queryByText(comment.content)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '더 보기' }));
    expect(mockGetFeedComments).toHaveBeenLastCalledWith({
      feedId: 'feed-2',
      cursor: 'new-cursor',
      size: 50,
      signal: expect.any(AbortSignal),
    });
  });
});

describe('피드 상세 댓글 삭제', (): void => {
  it('탈퇴 댓글은 fallback을 표시하고 작성자 차단 메뉴는 만들지 않는다', async (): Promise<void> => {
    mockGetFeedComments.mockResolvedValue({
      items: [
        {
          ...comment,
          isMine: false,
          author: { id: null, nickname: '탈퇴한 회원', profileImageUrl: null },
        },
      ],
      nextCursor: null,
      hasNext: false,
    });
    render(<FeedDetailPage />);
    const row = (await screen.findByText('탈퇴한 회원')).closest('li');
    if (!row) throw new Error('댓글이 없습니다.');
    prepareDialogs();
    await userEvent.click(
      within(row).getByRole('button', { name: '댓글 더보기' }),
    );
    expect(
      screen.getByRole('button', { name: '댓글 신고' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '작성자 신고' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '작성자 차단' }),
    ).not.toBeInTheDocument();
    expect(
      within(row).getByRole('img', { name: '프로필 이미지' }),
    ).toHaveAttribute('src', 'fallback.svg');
    expect(within(row).getByText(comment.content)).toBeVisible();
  });

  it('다른 사용자의 댓글에는 삭제 메뉴를 표시하지 않는다', async (): Promise<void> => {
    mockGetFeedComments.mockResolvedValue({
      items: [{ ...comment, isMine: false }],
      nextCursor: null,
      hasNext: false,
    });
    render(<FeedDetailPage />);
    const row = (await screen.findByText(comment.content)).closest('li');
    if (!row) throw new Error('댓글이 없습니다.');
    prepareDialogs();
    await userEvent.click(
      within(row).getByRole('button', { name: '댓글 더보기' }),
    );
    expect(
      screen.queryByRole('button', { name: /댓글 삭제$/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '댓글 신고' }),
    ).toBeInTheDocument();
  });

  it('취소·실패는 댓글과 개수를 유지하고 재시도 성공 후 갱신한다', async (): Promise<void> => {
    mockDeleteComment
      .mockRejectedValueOnce(new Error('삭제 실패'))
      .mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    render(<FeedDetailPage />);
    await screen.findByText(comment.content);
    prepareDialogs();
    await openDelete(user);
    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(mockDeleteComment).not.toHaveBeenCalled();
    expect(screen.getByText(comment.content)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '댓글 1개' }),
    ).toBeInTheDocument();

    await openDelete(user);
    await user.click(screen.getByRole('button', { name: /댓글 삭제$/ }));
    expect(
      within(screen.getByRole('dialog')).getByRole('alert'),
    ).toHaveTextContent('삭제 실패');
    expect(screen.getByText(comment.content)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '댓글 1개' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '취소' }));
    await openDelete(user);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /댓글 삭제$/ }));
    expect(
      await screen.findByText('첫 번째 댓글을 남겨보세요.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(comment.content)).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '댓글 0개' }),
    ).toBeInTheDocument();
    expect(mockDeleteComment).toHaveBeenCalledTimes(2);
    expect(mockDeleteComment).toHaveBeenLastCalledWith({
      commentId: comment.id,
    });
  });

  it('삭제 응답을 기다리는 동안 중복 요청과 개수 변경을 막는다', async (): Promise<void> => {
    let resolveDelete: (() => void) | undefined;
    mockDeleteComment.mockImplementation(
      (): Promise<void> =>
        new Promise((resolve): void => {
          resolveDelete = resolve;
        }),
    );
    const user = userEvent.setup();
    render(<FeedDetailPage />);
    await screen.findByText(comment.content);
    prepareDialogs();
    await openDelete(user);
    await user.click(screen.getByRole('button', { name: /댓글 삭제$/ }));
    const pendingButton = screen.getByRole('button', { name: '삭제 중...' });
    fireEvent.click(pendingButton);
    fireEvent.click(pendingButton);
    expect(mockDeleteComment).toHaveBeenCalledTimes(1);
    expect(screen.getByText(comment.content)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '댓글 1개' }),
    ).toBeInTheDocument();

    await act(async (): Promise<void> => {
      resolveDelete?.();
    });
    expect(
      await screen.findByText('첫 번째 댓글을 남겨보세요.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '댓글 0개' }),
    ).toBeInTheDocument();
  });
});
