import { css } from '@emotion/react';
import { useEffect, useRef, useState } from 'react';
import BottomSheet, {
  type BottomSheetHandle,
} from '../../../shared/BottomSheet';
import { isNativeApp } from '../../../shared/bridge';
import { theme } from '../../../styles/theme';
import { getMailbox, getMyVillage } from '../api/villageApi';
import { SANTA_VILLAGE_COPY } from '../copy';
import { hasLoginHistory, LOGIN_HISTORY_KEY } from '../session';
import { storeLinks } from '../ui/appStores';
import {
  bandText,
  canHide,
  cardText,
  entryTarget,
  INVITE,
  isSantaVillageEventActive,
  shownFold,
  toEntryState,
  type EntryState,
  type Fold,
} from './entry';
import EntryBand from './EntryBand';
import EntryCard from './EntryCard';

const APP_ONLY = SANTA_VILLAGE_COPY.appOnly;
const FOLD_KEY = 'harudle.santa-village-entry';

const readFold = (): Fold => {
  try {
    const stored = localStorage.getItem(FOLD_KEY);
    return stored === 'band' || stored === 'hidden' ? stored : 'card';
  } catch {
    return 'card';
  }
};

const saveFold = (fold: Fold): void => {
  try {
    localStorage.setItem(FOLD_KEY, fold);
  } catch {
    // 저장하지 못하면 이번 화면에서만 접힌다.
  }
};

// 홈 피드를 막지 않도록 내 마을을 읽지 못하면 마을이 없는 사람의 카드로 보여 준다.
const loadEntryState = async (): Promise<EntryState> => {
  const village = await getMyVillage().catch((): null => null);
  if (!village) return INVITE;
  const mailbox = await getMailbox().catch((): null => null);
  return toEntryState({ village, mailbox });
};

interface SantaVillageEntryProps {
  // 12월 25일 0시를 넘겨 피드를 당겨도 편지함이 열린 것을 보이도록 새로고침이 끝나면 다시 읽는다.
  readonly refreshing: boolean;
}

const Entry = ({ refreshing }: SantaVillageEntryProps) => {
  const [loggedIn, setLoggedIn] = useState(hasLoginHistory);
  const [mine, setMine] = useState<EntryState | null>(null);
  const [fold, setFold] = useState<Fold>(readFold);
  const sheetRef = useRef<BottomSheetHandle>(null);
  const inApp = isNativeApp();

  // 다른 탭에서 로그인하거나 로그아웃하면 그 회원의 마을을 다시 읽는다.
  useEffect((): (() => void) => {
    const syncLogin = (event: StorageEvent): void => {
      if (event.key !== LOGIN_HISTORY_KEY) return;
      setLoggedIn(hasLoginHistory());
      setMine(null);
    };
    window.addEventListener('storage', syncLogin);
    return (): void => window.removeEventListener('storage', syncLogin);
  }, []);

  useEffect((): (() => void) | undefined => {
    if (!loggedIn || refreshing) return undefined;
    let active = true;
    void loadEntryState().then((next): void => {
      if (active) setMine(next);
    });
    return (): void => {
      active = false;
    };
  }, [loggedIn, refreshing]);

  const state = loggedIn ? mine : INVITE;

  const changeFold = (next: Fold): void => {
    saveFold(next);
    setFold(next);
  };
  const openSheet = (): void => sheetRef.current?.open();
  const shown = state ? shownFold(fold, state) : fold;
  const target = state && entryTarget(state, inApp);

  if (shown === 'hidden') return null;

  return (
    <li>
      {shown === 'card' ? (
        <EntryCard
          text={state && cardText(state, inApp)}
          target={target}
          opened={state?.kind === 'opened'}
          onInstall={openSheet}
          onFold={(): void => changeFold('band')}
        />
      ) : (
        <EntryBand
          text={state && bandText(state, inApp)}
          target={target}
          onInstall={openSheet}
          onHide={
            state && canHide(state) ? (): void => changeFold('hidden') : null
          }
        />
      )}
      <BottomSheet title={APP_ONLY.heading} ref={sheetRef}>
        <div css={sheetStyle}>
          <p>{APP_ONLY.description}</p>
          {storeLinks().map(({ platform, url, label }) => (
            <a key={platform} href={url} css={storeStyle}>
              {label}
            </a>
          ))}
        </div>
      </BottomSheet>
    </li>
  );
};

// 산타마을 이벤트가 끝나면 이 카드를 홈 피드에서 지운다.
const SantaVillageEntry = ({ refreshing }: SantaVillageEntryProps) =>
  isSantaVillageEventActive(new Date()) ? (
    <Entry refreshing={refreshing} />
  ) : null;

export default SantaVillageEntry;

const sheetStyle = css`
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 4px 0 calc(20px + env(safe-area-inset-bottom));

  & p {
    margin: 0 0 4px;
    color: ${theme.colors.foreground.neutralMuted};
    font-size: 15px;
    line-height: 22px;
    word-break: keep-all;
  }
`;

const storeStyle = css`
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 56px;
  border-radius: 16px;
  background: ${theme.colors.background.brandSolid};
  color: ${theme.colors.foreground.onBrand};
  font-size: 17px;
  font-weight: 700;
  text-decoration: none;
`;
