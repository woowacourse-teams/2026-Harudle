import { useCallback } from 'react';
import { usePostHog } from '@posthog/react';

import { identifyCurrentUserForPostHog, isPostHogEnabled } from './posthog';
import type { FeedSort } from '../domain/feeds/feedList';
import type { AppStorePlatform } from '../shared/appStore';
import { readGuestTrialDiaryId } from '../pages/feed/guest-trial/guestTrialStorage';
import type { SearchEntryEventProperties } from './searchEntryExperiment';
import { HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY } from '../shared/constants';

let hasConfirmedSession = false;

const getAuthenticationStatus = (): 'logged_in' | 'guest' | 'unknown' => {
  try {
    if (localStorage.getItem(HAS_COMPLETED_OAUTH_LOCAL_STORAGE_KEY) === null) {
      hasConfirmedSession = false;
      return 'guest';
    }

    // 저장된 인증 표시는 세션 복구 성공을 확인하기 전까지 로그인 증거로 쓰지 않는다.
    return hasConfirmedSession ? 'logged_in' : 'unknown';
  } catch {
    return 'unknown';
  }
};

interface SearchScreenEnteredProperties extends SearchEntryEventProperties {
  /** header_icon은 피드 헤더 아이콘, tab은 하단 검색 탭, other는 주소 직접 입력·새로고침 등이다. */
  readonly entry: 'header_icon' | 'tab' | 'other';
}

interface SearchQuerySubmittedProperties extends SearchEntryEventProperties {
  readonly method: 'enter' | 'chip';
  readonly query_length: number;
}

interface SearchResultClickedProperties extends SearchEntryEventProperties {
  readonly feed_id: string;
  /** 결과 목록에서 1부터 센 위치다. */
  readonly position: number;
  readonly result_count: number;
}

interface AnalyticsEventMap {
  api_requested:
    | {
        feature: 'feed';
        operation: 'feed_list';
        endpoint: '/feeds';
        method: 'GET';
        category_id: number | null;
        sort: FeedSort;
        request_reason: 'first_page' | 'load_more' | 'refresh';
      }
    | {
        feature: 'feed';
        operation: 'feed_detail';
        endpoint: '/feeds/:feedId';
        method: 'GET';
        feed_id: string;
      }
    | {
        feature: 'feed';
        operation: 'feed_comments';
        endpoint: '/feeds/:feedId/comments';
        method: 'GET';
        feed_id: string;
        request_reason: 'first_page' | 'load_more';
      }
    | {
        feature: 'feed';
        operation: 'feed_publish';
        endpoint: '/feeds';
        method: 'POST';
        diary_id: string;
        category_id: number;
      }
    | {
        feature: 'feed';
        operation: 'feed_like';
        endpoint: '/feeds/:feedId/like';
        method: 'PUT' | 'DELETE';
        feed_id: string;
        action: 'like' | 'unlike';
      };
  feed_category_changed: {
    feature: 'feed';
    operation: 'feed_category_change';
    previous_category_id: number | null;
    category_id: number | null;
    category_name: string;
  };
  feed_link_copy_clicked: {
    feature: 'feed';
    operation: 'copy_link';
    feed_id: string;
  };
  diary_timeline_viewed: {
    year: number;
    month: number;
    diary_count: number;
    has_diaries: boolean;
  };
  diary_detail_viewed: {
    diary_id: string;
    diary_date: string;
  };
  diary_written: {
    diary_id: string;
    diary_date: string;
    remaining_generation_count: number;
  };
  diary_image_downloaded: undefined;
  diary_image_copied: {
    diary_id: string;
  };
  app_download_sheet_viewed: {
    platform: AppStorePlatform;
  };
  app_download_store_clicked: {
    platform: AppStorePlatform;
    location: 'bottom_sheet' | 'desktop_panel';
  };
  landing_direct_login_clicked: {
    location: 'hero' | 'final';
  };
  landing_trial_diary_create_clicked: undefined;
  landing_trial_login_clicked: {
    location: 'result' | 'already_used';
  };
  guest_trial_guide_viewed: undefined;
  guest_trial_submitted: undefined;
  guest_trial_result_viewed: {
    diary_id: string;
  };
  guest_trial_login_completed: {
    diary_id: string;
  };
  guest_trial_claim_result: {
    diary_id: string;
    success: boolean;
    error_code: string | null;
  };
  search_screen_entered: SearchScreenEnteredProperties;
  search_query_submitted: SearchQuerySubmittedProperties;
  search_result_clicked: SearchResultClickedProperties;
}

export type AnalyticsEventName = keyof AnalyticsEventMap;

type TrackAnalyticsEvent = <Event extends AnalyticsEventName>(
  event: Event,
  ...args: AnalyticsEventMap[Event] extends undefined
    ? []
    : [properties: AnalyticsEventMap[Event]]
) => void;

export const useAnalytics = () => {
  const posthog = usePostHog();

  const confirmAuthenticatedSession = useCallback((): void => {
    hasConfirmedSession = true;
  }, []);

  const track = useCallback<TrackAnalyticsEvent>(
    (event, ...args) => {
      if (!isPostHogEnabled) {
        return;
      }

      posthog.capture(event, {
        ...args[0],
        auth_status: getAuthenticationStatus(),
      });
    },
    [posthog],
  );

  const identifyCurrentUser = useCallback(
    (accessToken: string): Promise<void> => {
      confirmAuthenticatedSession();
      // 피드 체험 실험: 체험 결과가 있는 브라우저의 실제 인증 완료만 기록한다.
      const guestTrialDiaryId = readGuestTrialDiaryId();
      if (guestTrialDiaryId !== null) {
        try {
          track('guest_trial_login_completed', {
            diary_id: guestTrialDiaryId,
          });
        } catch {
          // 분석 실패가 로그인 성공을 실패로 바꾸지 않게 한다.
        }
      }
      return identifyCurrentUserForPostHog(posthog, accessToken);
    },
    [posthog, confirmAuthenticatedSession, track],
  );

  const resetUser = useCallback((): void => {
    hasConfirmedSession = false;
    if (!isPostHogEnabled) {
      return;
    }

    posthog.reset();
  }, [posthog]);

  const updateNickname = useCallback(
    (nickname: string): void => {
      if (!isPostHogEnabled || nickname.trim().length === 0) return;

      try {
        posthog.setPersonProperties({ name: nickname });
      } catch {
        // 분석 프로필 갱신 실패가 이미 성공한 닉네임 저장 결과를 바꾸지 않게 한다.
      }
    },
    [posthog],
  );

  return {
    track,
    identifyCurrentUser,
    resetUser,
    confirmAuthenticatedSession,
    updateNickname,
  };
};
