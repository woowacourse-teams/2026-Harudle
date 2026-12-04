import { API_BASE_URL, isProblemDetails, RequestError } from '../../shared/api';
import { publicFetch } from '../../shared/auth';
import { ERROR_MESSAGES } from '../../shared/errorMessage';
import { isFeedListResponse, type FeedListResponse } from './feedList';

export interface FeedSearchRequest {
  readonly q: string;
  readonly size?: number;
  readonly signal?: AbortSignal;
}

export type FeedSearchResponse = FeedListResponse;

export const getFeedSearch = async ({
  q,
  size,
  signal,
}: FeedSearchRequest): Promise<FeedSearchResponse> => {
  const params = new URLSearchParams({ q });
  if (size !== undefined) params.set('size', String(size));

  const response = await publicFetch(
    `${API_BASE_URL}/feeds/search?${params.toString()}`,
    { signal },
  );

  if (!response.ok) {
    const errorData: unknown = await response.json().catch((): null => null);
    if (isProblemDetails(errorData)) throw new RequestError(errorData);
    throw new Error(ERROR_MESSAGES.FEED_SEARCH_FETCH_FAILED);
  }

  const data: unknown = await response.json();
  if (!isFeedListResponse(data)) {
    throw new Error(ERROR_MESSAGES.INVALID_FEED_SEARCH_RESPONSE);
  }
  return data;
};
