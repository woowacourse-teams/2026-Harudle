import {
  isFeedListResponse,
  type FeedListResponse,
} from '../../domain/feeds/feedList';
import { API_BASE_URL, isProblemDetails, RequestError } from '../../shared/api';
import { authFetch } from '../../shared/auth';
import { ERROR_MESSAGES } from '../../shared/errorMessage';
import { isNonNegativeInteger, isRecord } from '../../shared/utils';

export interface ProfileMember {
  readonly id: string;
  readonly nickname: string;
  readonly profileImageUrl: string;
  readonly profileImageUrlExpiresAt: string | null;
  readonly isFollowing: boolean;
}

export interface MemberProfile extends ProfileMember {
  readonly followerCount: number;
  readonly followingCount: number;
}

export type RelationshipList = 'followers' | 'following';

export interface CursorPage<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
  readonly hasNext: boolean;
}

const isProfileMember = (value: unknown): value is ProfileMember =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  typeof value.nickname === 'string' &&
  typeof value.profileImageUrl === 'string' &&
  (value.profileImageUrlExpiresAt === null ||
    typeof value.profileImageUrlExpiresAt === 'string') &&
  typeof value.isFollowing === 'boolean';

const isMemberProfile = (value: unknown): value is MemberProfile =>
  isRecord(value) &&
  typeof value.followerCount === 'number' &&
  isNonNegativeInteger(value.followerCount) &&
  typeof value.followingCount === 'number' &&
  isNonNegativeInteger(value.followingCount) &&
  isProfileMember(value);

const isRelationshipPage = (
  value: unknown,
): value is CursorPage<ProfileMember> =>
  isRecord(value) &&
  Array.isArray(value.items) &&
  value.items.every(isProfileMember) &&
  (value.hasNext === true
    ? typeof value.nextCursor === 'string' && value.nextCursor.length > 0
    : value.hasNext === false && value.nextCursor === null);

export class ProfileUnavailableError extends Error {
  constructor() {
    super(ERROR_MESSAGES.PROFILE_UNAVAILABLE);
    this.name = 'ProfileUnavailableError';
  }
}

const userUrl = (userId: string): string =>
  `${API_BASE_URL}/users/${encodeURIComponent(userId)}`;

export const getMemberProfile = async (
  userId: string,
  signal: AbortSignal,
): Promise<MemberProfile> => {
  const response = await authFetch(`${userUrl(userId)}/profile`, { signal });

  if (response.status === 404) throw new ProfileUnavailableError();
  if (!response.ok) {
    const errorData: unknown = await response.json().catch((): null => null);
    if (isProblemDetails(errorData)) throw new RequestError(errorData);
    throw new Error(ERROR_MESSAGES.MEMBER_PROFILE_FETCH_FAILED);
  }

  const data: unknown = await response.json();
  if (!isMemberProfile(data)) {
    throw new Error(ERROR_MESSAGES.INVALID_MEMBER_PROFILE_RESPONSE);
  }
  return data;
};

export interface UserFeedsRequest {
  readonly userId: string;
  readonly cursor?: string | null;
  readonly size?: number;
  readonly signal?: AbortSignal;
}

export const getUserFeeds = async ({
  userId,
  cursor,
  size,
  signal,
}: UserFeedsRequest): Promise<FeedListResponse> => {
  const params = new URLSearchParams();
  if (cursor !== undefined && cursor !== null) params.set('cursor', cursor);
  if (size !== undefined) params.set('size', String(size));
  const query = params.toString();

  const response = await authFetch(
    `${userUrl(userId)}/feeds${query ? `?${query}` : ''}`,
    { signal },
  );

  if (response.status === 404) throw new ProfileUnavailableError();
  if (!response.ok) {
    const errorData: unknown = await response.json().catch((): null => null);
    if (isProblemDetails(errorData)) throw new RequestError(errorData);
    throw new Error(ERROR_MESSAGES.USER_FEEDS_FETCH_FAILED);
  }

  const data: unknown = await response.json();
  if (!isFeedListResponse(data)) {
    throw new Error(ERROR_MESSAGES.INVALID_USER_FEEDS_RESPONSE);
  }
  return data;
};

export interface RelationshipsRequest {
  readonly userId: string;
  readonly list: RelationshipList;
  readonly cursor?: string | null;
  readonly size?: number;
  readonly signal?: AbortSignal;
}

export const getRelationships = async ({
  userId,
  list,
  cursor,
  size,
  signal,
}: RelationshipsRequest): Promise<CursorPage<ProfileMember>> => {
  const params = new URLSearchParams();
  if (cursor !== undefined && cursor !== null) params.set('cursor', cursor);
  if (size !== undefined) params.set('size', String(size));
  const query = params.toString();

  const response = await authFetch(
    `${userUrl(userId)}/${list}${query ? `?${query}` : ''}`,
    { signal },
  );

  if (response.status === 404) throw new ProfileUnavailableError();
  if (!response.ok) {
    const errorData: unknown = await response.json().catch((): null => null);
    if (isProblemDetails(errorData)) throw new RequestError(errorData);
    throw new Error(ERROR_MESSAGES.RELATIONSHIPS_FETCH_FAILED);
  }

  const data: unknown = await response.json();
  if (!isRelationshipPage(data)) {
    throw new Error(ERROR_MESSAGES.INVALID_RELATIONSHIPS_RESPONSE);
  }
  return data;
};

export const setFollowing = async (
  userId: string,
  following: boolean,
  signal?: AbortSignal,
): Promise<void> => {
  const response = await authFetch(`${userUrl(userId)}/follow`, {
    method: following ? 'PUT' : 'DELETE',
    signal,
  });

  if (response.ok) return;
  if (response.status === 404) throw new ProfileUnavailableError();
  const errorData: unknown = await response.json().catch((): null => null);
  if (isProblemDetails(errorData)) throw new RequestError(errorData);
  throw new Error(ERROR_MESSAGES.FOLLOW_UPDATE_FAILED);
};
