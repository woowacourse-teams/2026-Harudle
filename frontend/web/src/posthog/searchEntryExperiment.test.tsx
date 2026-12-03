import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { act, render, renderHook, screen } from '@testing-library/react';
import * as React from 'react';
import type * as SearchEntryModule from './searchEntryExperiment';

type FlagsCallback = (
  flags: string[],
  variants: Record<string, string | boolean>,
  context?: { errorsLoading?: boolean },
) => void;

let mockIsEnabled = false;
let mockFlagsCallback: FlagsCallback | null = null;
let mockFlagValue: string | boolean | undefined;
const mockGetFeatureFlag =
  jest.fn<
    (
      key: string,
      options?: { send_event?: boolean },
    ) => string | boolean | undefined
  >();

jest.mock('./posthog', () => ({
  get isPostHogEnabled(): boolean {
    return mockIsEnabled;
  },
}));
jest.mock('posthog-js', () => ({
  __esModule: true,
  default: {
    onFeatureFlags: (callback: FlagsCallback): (() => void) => {
      mockFlagsCallback = callback;
      return (): void => {};
    },
    getFeatureFlag: (
      key: string,
      options?: { send_event?: boolean },
    ): string | boolean | undefined => mockGetFeatureFlag(key, options),
  },
}));

let searchEntry: typeof SearchEntryModule;

// 그룹은 페이지 로드마다 한 번 정해지므로 테스트마다 모듈을 새로 불러 새 페이지 로드로 본다.
const loadPage = (): void => {
  jest.isolateModules((): void => {
    jest.doMock('react', () => React);
    searchEntry = jest.requireActual<typeof SearchEntryModule>(
      './searchEntryExperiment',
    );
  });
};

const receiveFlags = (
  variants: Record<string, string | boolean>,
  context?: { errorsLoading?: boolean },
): void => {
  mockFlagValue = variants['search-entry'];
  act((): void => mockFlagsCallback?.([], variants, context));
};

const exposureCalls = (): unknown[][] =>
  mockGetFeatureFlag.mock.calls.filter(
    ([, options]): boolean => options?.send_event !== false,
  );

const EntryFrame = ({ name }: { name: string }) => {
  const assignment = searchEntry.useSearchEntryAssignment();
  searchEntry.useSearchEntryExposure(assignment);
  return (
    <p>
      {name}:{searchEntry.toRenderedSearchEntry(assignment)}
    </p>
  );
};

beforeEach((): void => {
  jest.useFakeTimers();
  mockIsEnabled = false;
  mockFlagsCallback = null;
  mockFlagValue = undefined;
  mockGetFeatureFlag.mockReset().mockImplementation(() => mockFlagValue);
  Reflect.deleteProperty(window, '__HARUDLE_SEARCH_ENTRY__');
  loadPage();
});

afterEach((): void => {
  jest.useRealTimers();
  Reflect.deleteProperty(window, '__HARUDLE_SEARCH_ENTRY__');
});

const renderAssignment = () =>
  renderHook((): SearchEntryModule.SearchEntryAssignment =>
    searchEntry.useSearchEntryAssignment(),
  );

describe('PostHog가 꺼진 환경의 그룹', (): void => {
  it('그룹 값이 없으면 기다리지 않고 A안으로 정한다', (): void => {
    const { result } = renderAssignment();

    expect(result.current).toEqual({ status: 'assigned', group: 'header' });
  });

  it.each(['header', 'tab'] as const)(
    '테스트가 넣은 %s 값을 첫 렌더부터 쓴다',
    (group): void => {
      Object.assign(window, { __HARUDLE_SEARCH_ENTRY__: group });
      loadPage();

      const { result } = renderAssignment();

      expect(result.current).toEqual({ status: 'assigned', group });
    },
  );

  it('pending 값이면 5초 동안 기다린 뒤 A안으로 정하고 제한 시간 초과로 표시한다', (): void => {
    Object.assign(window, { __HARUDLE_SEARCH_ENTRY__: 'pending' });
    loadPage();
    const { result } = renderAssignment();

    act((): void => jest.advanceTimersByTime(4999));
    expect(result.current).toEqual({ status: 'pending' });

    act((): void => jest.advanceTimersByTime(1));
    expect(result.current).toEqual({ status: 'timedOut', group: 'header' });
  });

  it('알 수 없는 값은 5초 동안 기다린 뒤 A안으로 정하고 제한 시간 초과로 표시한다', (): void => {
    Object.assign(window, { __HARUDLE_SEARCH_ENTRY__: 'side' });
    loadPage();
    const { result } = renderAssignment();

    expect(result.current).toEqual({ status: 'pending' });

    act((): void => jest.advanceTimersByTime(5000));
    expect(result.current).toEqual({ status: 'timedOut', group: 'header' });
  });

  it('노출을 기록하지 않는다', (): void => {
    Object.assign(window, { __HARUDLE_SEARCH_ENTRY__: 'tab' });
    loadPage();

    render(<EntryFrame name="nav" />);

    expect(mockGetFeatureFlag).not.toHaveBeenCalled();
  });
});

describe('PostHog가 켜진 환경의 그룹', (): void => {
  beforeEach((): void => {
    mockIsEnabled = true;
  });

  it('창에 넣은 테스트 값은 읽지 않고 플래그를 기다린다', (): void => {
    Object.assign(window, { __HARUDLE_SEARCH_ENTRY__: 'tab' });
    loadPage();

    const { result } = renderAssignment();

    expect(result.current).toEqual({ status: 'pending' });
  });

  it('플래그 값을 받으면 모든 화면이 같은 그룹을 그린다', (): void => {
    render(
      <>
        <EntryFrame name="feed" />
        <EntryFrame name="nav" />
      </>,
    );
    expect(screen.getByText('feed:pending')).toBeInTheDocument();
    expect(screen.getByText('nav:pending')).toBeInTheDocument();

    receiveFlags({ 'search-entry': 'tab' });

    expect(screen.getByText('feed:tab')).toBeInTheDocument();
    expect(screen.getByText('nav:tab')).toBeInTheDocument();
  });

  it('5초 안에 플래그가 오지 않으면 A안으로 정하고 늦게 온 플래그로 바꾸지 않는다', (): void => {
    const { result } = renderAssignment();

    act((): void => jest.advanceTimersByTime(5000));
    receiveFlags({ 'search-entry': 'tab' });

    expect(result.current).toEqual({ status: 'timedOut', group: 'header' });
  });

  it('한 번 받은 그룹은 플래그가 다시 와도 바꾸지 않는다', (): void => {
    const { result } = renderAssignment();

    receiveFlags({ 'search-entry': 'tab' });
    receiveFlags({ 'search-entry': 'header' });

    expect(result.current).toEqual({ status: 'assigned', group: 'tab' });
  });

  it('불러오기에 실패한 플래그 응답은 받지 않고 제한 시간까지 기다린다', (): void => {
    const { result } = renderAssignment();

    receiveFlags({ 'search-entry': 'tab' }, { errorsLoading: true });
    expect(result.current).toEqual({ status: 'pending' });

    act((): void => jest.advanceTimersByTime(5000));
    expect(result.current).toEqual({ status: 'timedOut', group: 'header' });
  });

  it.each<[string, Record<string, string | boolean>]>([
    ['플래그가 꺼져 응답에 없을 때', {}],
    ['배정 대상이 아닐 때', { 'search-entry': false }],
    ['정하지 않은 변형일 때', { 'search-entry': 'side' }],
  ])(
    '%s 기다리다가 5초 뒤 A안으로 정하고 제한 시간 초과로 표시한다',
    (_case, variants): void => {
      const { result } = renderAssignment();

      receiveFlags(variants);
      expect(result.current).toEqual({ status: 'pending' });

      act((): void => jest.advanceTimersByTime(5000));
      expect(result.current).toEqual({ status: 'timedOut', group: 'header' });
    },
  );
});

describe('실험 노출 기록', (): void => {
  beforeEach((): void => {
    mockIsEnabled = true;
  });

  it('플래그를 기다리는 동안에는 노출 이벤트를 보내지 않는다', (): void => {
    render(<EntryFrame name="nav" />);

    expect(exposureCalls()).toHaveLength(0);
  });

  it('받은 그룹을 그린 뒤 노출 이벤트를 페이지 로드마다 한 번만 보낸다', (): void => {
    const { unmount } = render(
      <React.StrictMode>
        <EntryFrame name="feed" />
        <EntryFrame name="nav" />
      </React.StrictMode>,
    );

    receiveFlags({ 'search-entry': 'tab' });
    unmount();
    render(<EntryFrame name="search" />);

    expect(exposureCalls()).toEqual([['search-entry', undefined]]);
  });

  it('제한 시간이 지나 A안으로 그린 방문은 노출을 기록하지 않는다', (): void => {
    render(<EntryFrame name="nav" />);

    act((): void => jest.advanceTimersByTime(5000));
    receiveFlags({ 'search-entry': 'header' });

    expect(screen.getByText('nav:header')).toBeInTheDocument();
    expect(exposureCalls()).toHaveLength(0);
  });

  it('배정되지 않은 플래그 값을 받고 제한 시간이 지나 A안을 그린 방문은 노출을 기록하지 않는다', (): void => {
    render(<EntryFrame name="nav" />);

    receiveFlags({ 'search-entry': false });
    act((): void => jest.advanceTimersByTime(5000));

    expect(screen.getByText('nav:header')).toBeInTheDocument();
    expect(exposureCalls()).toHaveLength(0);
  });

  it('SDK가 가진 값이 그린 그룹과 다르면 노출을 기록하지 않는다', (): void => {
    mockGetFeatureFlag.mockReturnValue('header');
    render(<EntryFrame name="nav" />);

    receiveFlags({ 'search-entry': 'tab' });

    expect(screen.getByText('nav:tab')).toBeInTheDocument();
    expect(exposureCalls()).toHaveLength(0);
  });
});
