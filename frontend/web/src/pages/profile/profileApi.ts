import { isFeedListResponse, type Feed } from '../../domain/feeds/feedList';
import {
  isProfileResponse,
  type ProfileResponse,
} from '../../domain/user/profile';
import { API_BASE_URL, isProblemDetails, RequestError } from '../../shared/api';
import { authFetch } from '../../shared/auth';
import { isNonNegativeInteger, isRecord } from '../../shared/utils';
import { PROFILE_PAGE_COPY } from './copy';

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

export interface ProfileListPage<T> {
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
): value is ProfileListPage<ProfileMember> =>
  isRecord(value) &&
  Array.isArray(value.items) &&
  value.items.every(isProfileMember) &&
  (value.hasNext === true
    ? typeof value.nextCursor === 'string' && value.nextCursor.length > 0
    : value.hasNext === false && value.nextCursor === null);

export class ProfileUnavailableError extends Error {
  constructor() {
    super(PROFILE_PAGE_COPY.unavailable);
    this.name = 'ProfileUnavailableError';
  }
}

const userUrl = (userId: string): string =>
  `${API_BASE_URL}/users/${encodeURIComponent(userId)}`;

const read = async <T>(
  url: string,
  signal: AbortSignal,
  validate: (value: unknown) => value is T,
): Promise<T> => {
  const response = await authFetch(url, { signal });
  if (response.status === 404) throw new ProfileUnavailableError();
  const data: unknown = await response.json().catch((): null => null);
  if (!response.ok) {
    if (isProblemDetails(data)) throw new RequestError(data);
    throw new Error('정보를 불러오지 못했어요.');
  }
  if (!validate(data)) throw new Error('응답 형식이 올바르지 않아요.');
  return data;
};

export interface ProfileViewer {
  readonly id: string;
  readonly hasPublicProfile: boolean;
  readonly editableProfile: ProfileResponse | null;
}

interface ProfileIdentityResponse {
  readonly id: string;
  readonly nickname: string | null;
  readonly profileImageUrl: string | null;
}

const isProfileIdentityResponse = (
  value: unknown,
): value is ProfileIdentityResponse =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  (value.nickname === null || typeof value.nickname === 'string') &&
  (value.profileImageUrl === null || typeof value.profileImageUrl === 'string');

export const getProfileViewer = async (
  signal: AbortSignal,
): Promise<ProfileViewer> => {
  const data = await read(
    `${API_BASE_URL}/me`,
    signal,
    isProfileIdentityResponse,
  );
  return {
    id: data.id,
    hasPublicProfile: data.nickname !== null && data.profileImageUrl !== null,
    editableProfile: isProfileResponse(data) ? data : null,
  };
};

export const getMemberProfile = (
  userId: string,
  signal: AbortSignal,
): Promise<MemberProfile> =>
  read(`${userUrl(userId)}/profile`, signal, isMemberProfile);

const listParams = (cursor: string | null): string => {
  const params = new URLSearchParams({ size: '20' });
  if (cursor !== null) params.set('cursor', cursor);
  return params.toString();
};

export const getMemberFeeds = (
  userId: string,
  cursor: string | null,
  signal: AbortSignal,
): Promise<ProfileListPage<Feed>> =>
  read(
    `${userUrl(userId)}/feeds?${listParams(cursor)}`,
    signal,
    isFeedListResponse,
  );

export const getRelationships = (
  userId: string,
  list: RelationshipList,
  cursor: string | null,
  signal: AbortSignal,
): Promise<ProfileListPage<ProfileMember>> =>
  read(
    `${userUrl(userId)}/${list}?${listParams(cursor)}`,
    signal,
    isRelationshipPage,
  );

export const setFollowing = async (
  userId: string,
  following: boolean,
): Promise<void> => {
  const response = await authFetch(`${userUrl(userId)}/follow`, {
    method: following ? 'PUT' : 'DELETE',
  });
  if (response.status === 204) return;
  if (response.status === 404) throw new ProfileUnavailableError();
  const problem: unknown = await response.json().catch((): null => null);
  if (isProblemDetails(problem)) throw new RequestError(problem);
  throw new Error('팔로우 상태를 바꾸지 못했어요.');
};
