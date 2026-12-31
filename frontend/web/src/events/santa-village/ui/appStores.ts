import {
  APP_STORES,
  getAppStore,
  type AppStore,
} from '../../../shared/appStore';
import { SANTA_VILLAGE_COPY } from '../copy';

const COPY = SANTA_VILLAGE_COPY.appOnly;

export interface StoreLink extends AppStore {
  readonly label: string;
}

// 기기를 알 수 없는 브라우저에서는 두 스토어를 모두 보여 준다.
export const storeLinks = (): readonly StoreLink[] => {
  const store = getAppStore();
  return store
    ? [{ ...store, label: COPY.install }]
    : [APP_STORES.ios, APP_STORES.android].map((each): StoreLink => ({
        ...each,
        label: COPY.store[each.platform],
      }));
};
