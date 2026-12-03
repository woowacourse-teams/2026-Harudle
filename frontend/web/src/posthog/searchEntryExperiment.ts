import posthog from 'posthog-js';
import { useEffect, useSyncExternalStore } from 'react';
import { isPostHogEnabled } from './posthog';

export const SEARCH_ENTRY_FLAG_KEY = 'search-entry';
export const SEARCH_ENTRY_TIMEOUT_MS = 5000;
// PostHog가 꺼진 로컬과 E2E에서만 읽는 그룹 값이다. 운영에서는 읽지 않는다.
const TEST_GROUP_KEY = '__HARUDLE_SEARCH_ENTRY__';

/** header는 A안(피드 헤더 아이콘), tab은 B안(하단 검색 탭)이다. */
export type SearchEntryGroup = 'header' | 'tab';

/**
 * 이번 페이지 로드의 검색 진입점 그룹.
 * excluded는 A안으로 그리지만 실험 집계에서 빠지는 방문이다.
 * 제한 시간 안에 그룹을 받지 못했거나, 받은 값이 header와 tab이 아닐 때다.
 */
export type SearchEntryAssignment =
  | { readonly status: 'pending' }
  | { readonly status: 'assigned'; readonly group: SearchEntryGroup }
  | { readonly status: 'excluded'; readonly group: 'header' };

type SettledAssignment = Exclude<SearchEntryAssignment, { status: 'pending' }>;

export type RenderedSearchEntry = SearchEntryGroup | 'pending';

export const toRenderedSearchEntry = (
  assignment: SearchEntryAssignment,
): RenderedSearchEntry => {
  return assignment.status === 'pending' ? 'pending' : assignment.group;
};

const isSearchEntryGroup = (value: unknown): value is SearchEntryGroup => {
  return value === 'header' || value === 'tab';
};

// 플래그가 꺼졌거나 실험 대상이 아니면 header, tab이 아닌 값이 온다. 기다리지 않고 바로 A안으로 그리고 집계에서 뺀다.
const fromFlagValue = (value: unknown): SettledAssignment => {
  return isSearchEntryGroup(value)
    ? { status: 'assigned', group: value }
    : { status: 'excluded', group: 'header' };
};

let assignment: SearchEntryAssignment = { status: 'pending' };
let hasStarted = false;
let hasRecordedExposure = false;
let timeoutId: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

const settle = (next: SettledAssignment): void => {
  // 한 번 정한 그룹은 늦게 온 플래그로 바꾸지 않는다.
  if (assignment.status !== 'pending') return;

  clearTimeout(timeoutId);
  assignment = next;
  listeners.forEach((listener): void => listener());
};

const readTestGroup = (): SearchEntryAssignment => {
  const value: unknown = Reflect.get(window, TEST_GROUP_KEY);
  if (value === undefined) return { status: 'assigned', group: 'header' };
  if (value === 'pending') return { status: 'pending' };
  return fromFlagValue(value);
};

const start = (): void => {
  if (hasStarted) return;
  hasStarted = true;

  timeoutId = setTimeout((): void => {
    settle({ status: 'excluded', group: 'header' });
  }, SEARCH_ENTRY_TIMEOUT_MS);

  if (!isPostHogEnabled) {
    const testGroup = readTestGroup();
    if (testGroup.status !== 'pending') settle(testGroup);
    return;
  }

  try {
    posthog.onFeatureFlags((_flags, variants, context): void => {
      // 불러오기에 실패한 응답은 저장된 이전 값일 수 있어 받지 않고 제한 시간에 맡긴다.
      if (context?.errorsLoading === true) return;
      settle(fromFlagValue(variants[SEARCH_ENTRY_FLAG_KEY]));
    });
  } catch {
    // 플래그를 구독하지 못해도 화면은 제한 시간 뒤 A안으로 그린다.
  }
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
};

const getAssignment = (): SearchEntryAssignment => assignment;

export const useSearchEntryAssignment = (): SearchEntryAssignment => {
  // 첫 렌더부터 정해진 값을 그리도록 구독 전에 시작한다. 여러 번 불러도 한 번만 시작한다.
  start();
  return useSyncExternalStore(subscribe, getAssignment);
};

const recordExposure = (rendered: SearchEntryAssignment): void => {
  if (!isPostHogEnabled || hasRecordedExposure) return;
  if (rendered.status !== 'assigned') return;

  try {
    if (
      posthog.getFeatureFlag(SEARCH_ENTRY_FLAG_KEY, { send_event: false }) !==
      rendered.group
    ) {
      return;
    }
    hasRecordedExposure = true;
    // 기본 조회는 SDK가 실험 노출 이벤트($feature_flag_called)를 보낸다.
    posthog.getFeatureFlag(SEARCH_ENTRY_FLAG_KEY);
  } catch {
    // 노출 기록 실패가 화면을 깨지 않게 한다.
  }
};

/** 그룹에 따라 모양이 달라지는 화면을 실제로 그린 뒤 노출을 한 번 기록한다. */
export const useSearchEntryExposure = (
  rendered: SearchEntryAssignment,
): void => {
  useEffect((): void => {
    recordExposure(rendered);
  }, [rendered]);
};

export interface SearchEntryEventProperties {
  readonly search_entry_group: RenderedSearchEntry;
  readonly search_entry_status: SearchEntryAssignment['status'];
}

export const toSearchEntryEventProperties = (
  rendered: SearchEntryAssignment,
): SearchEntryEventProperties => {
  return {
    search_entry_group: toRenderedSearchEntry(rendered),
    search_entry_status: rendered.status,
  };
};
