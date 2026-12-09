// 프로필을 당겨서 새로고침할 때 지금 보고 있는 탭의 목록도 함께 다시 받는다.
export interface ProfileTabHandle {
  readonly refresh: () => Promise<void>;
}
