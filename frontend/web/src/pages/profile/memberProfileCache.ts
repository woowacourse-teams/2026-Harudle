import type { MemberProfile } from './profileApi';

// isFollowing은 보는 사람에 따라 달라지므로 보는 사람도 키에 포함한다.
interface MemberProfileCache {
  readonly viewerId: string;
  readonly userId: string;
  readonly data: MemberProfile;
}

let memberProfileCache: MemberProfileCache | null = null;

export const getMemberProfileCache = (): MemberProfileCache | null =>
  memberProfileCache;

export const setMemberProfileCache = (
  cache: MemberProfileCache | null,
): void => {
  memberProfileCache = cache;
};
