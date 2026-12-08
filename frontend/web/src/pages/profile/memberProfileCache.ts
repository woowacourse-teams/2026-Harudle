import type { MemberProfile } from './profileApi';

interface MemberProfileCache {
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
