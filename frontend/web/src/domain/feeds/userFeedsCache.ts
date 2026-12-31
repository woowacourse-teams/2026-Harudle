import type { FeedListResponse } from './feedList';

interface UserFeedsCache {
  readonly userId: string;
  readonly data: FeedListResponse;
}

let userFeedsCache: UserFeedsCache | null = null;

export const getUserFeedsCache = (): UserFeedsCache | null => userFeedsCache;

export const setUserFeedsCache = (cache: UserFeedsCache | null): void => {
  userFeedsCache = cache;
};
