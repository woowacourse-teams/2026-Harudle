import { isRecord } from './utils';

// 앱 안의 링크로 들어왔다는 표시다. 이 표시가 있으면 이전 화면으로 돌아갈 수 있다.
export const FROM_APP_STATE = { fromApp: true } as const;

export const isFromApp = (state: unknown): boolean =>
  isRecord(state) && state.fromApp === true;
