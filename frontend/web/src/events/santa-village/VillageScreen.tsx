import { css, keyframes } from '@emotion/react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { isNativeApp } from '../../shared/bridge';
import { isMswEnabled } from '../../shared/environment';
import { getProfileViewer } from '../../domain/user/profile';
import { rememberLoginReturnPath } from '../../pages/login/loginHistory';
import {
  getMyVillage,
  getVillage,
  isVillageNotFound,
  villageErrorMessage,
} from './api/villageApi';
import { isVillageId, type Village } from './api/types';
import { SANTA_VILLAGE_COPY } from './copy';
import FriendView from './FriendView';
import OwnerView from './OwnerView';
import {
  acceptRequiredTerms,
  hasPendingTerms,
  isTermsRequired,
} from './api/terms';
import { dropDraft, hasLoginHistory, readDraft } from './session';
import { useVillageSound } from './sound/useVillageSound';
import AppOnlyNotice from './ui/AppOnlyNotice';
import Fab from './ui/Fab';
import GuideSheet, { GUIDE_BUTTON_WIDTH } from './ui/GuideSheet';
import JoinDialog from './ui/JoinDialog';
import NoticeDialog from './ui/NoticeDialog';
import { STILL_LANDSCAPE, STILL_PORTRAIT } from './ui/loadingStill';
import { card, glass, PAPER, paperButton } from './ui/paper';
import { useStatus } from './useStatus';
import { useViewportCover } from './useViewportCover';
import { useVillageWorld } from './useVillageWorld';

type Visit =
  | { readonly status: 'loading' }
  | { readonly status: 'appOnly' }
  | { readonly status: 'failed'; readonly message: string }
  // 마을을 만들려는 주인에게 약관 동의가 남았다. 동의 단추를 눌러야 만든다.
  | { readonly status: 'consenting' }
  | { readonly status: 'creating' }
  | { readonly status: 'owner'; readonly village: Village }
  | {
      readonly status: 'friend';
      readonly village: Village;
      // 로그인하지 않았으면 null이다. 남겨 둔 글이 이 회원의 것인지 가린다.
      readonly memberId: string | null;
    };

const NEW = 'new';

// 약관 동의가 남은 회원은 친구로 본다. 편지를 보낼 때 가입 창에서 동의를 받는다.
const findMyVillage = async (): Promise<Village | null> => {
  try {
    return await getMyVillage();
  } catch (error: unknown) {
    if (isTermsRequired(error)) return null;
    throw error;
  }
};

const VillageScreen = () => {
  const { villageId = NEW } = useParams();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { hostRef, world, ready, setHandlers } = useVillageWorld();
  const [visit, setVisit] = useState<Visit>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [status, say] = useStatus();
  const sound = useVillageSound();
  const screenRef = useRef<HTMLDivElement>(null);
  useViewportCover(screenRef);
  // 친구가 만화를 그리는 중이면 나가기 전에 한 번 묻는다. 나가면 그 편지는 이어서 보낼 수 없다.
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  useEffect((): (() => void) | undefined => {
    if (!busy) return undefined;
    const ask = (event: BeforeUnloadEvent): void => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return (): void => window.removeEventListener('beforeunload', ask);
  }, [busy]);

  useEffect((): (() => void) => {
    const controller = new AbortController();
    const resolve = async (): Promise<Visit | null> => {
      if (villageId === NEW) {
        // 웹에서는 앱 설치 안내를 보여 준다. 목 서버로 띄운 개발 화면은 ?app을 붙이면 앱처럼 만든다.
        const canCreate =
          isNativeApp() ||
          (isMswEnabled && new URLSearchParams(search).has('app'));
        if (!canCreate) return { status: 'appOnly' };
        if (!hasLoginHistory()) {
          rememberLoginReturnPath(`${pathname}${search}`);
          void navigate('/login', { replace: true });
          return null;
        }
        if (await hasPendingTerms(controller.signal))
          return { status: 'consenting' };
        const mine = await getMyVillage();
        if (!mine) return { status: 'creating' };
        void navigate(`/village/${mine.villageId}${search}`, { replace: true });
        return { status: 'owner', village: mine };
      }
      if (!isVillageId(villageId))
        return { status: 'failed', message: SANTA_VILLAGE_COPY.error.notFound };
      const [village, memberId] = await Promise.all([
        getVillage(villageId, controller.signal),
        hasLoginHistory()
          ? getProfileViewer(controller.signal).then(({ id }): string => id)
          : Promise.resolve(null),
      ]);
      // 가입 창에서 약관에 동의하고 로그인했으면 돌아오자마자 그 동의를 남긴다.
      if (memberId !== null && readDraft(villageId, memberId)?.afterLogin)
        await acceptRequiredTerms(controller.signal);
      const mine = memberId !== null ? await findMyVillage() : null;
      if (mine?.villageId !== village.villageId)
        return { status: 'friend', village, memberId };
      // 자기 마을에 쓰던 글은 보낼 수 없으니 버린다.
      if (readDraft(villageId, memberId)) {
        dropDraft();
        say(SANTA_VILLAGE_COPY.error.codes.SANTA_VILLAGE_OWN_VILLAGE);
      }
      return { status: 'owner', village: mine };
    };
    resolve()
      .then((next): void => {
        if (next && !controller.signal.aborted) setVisit(next);
      })
      .catch((error: unknown): void => {
        if (controller.signal.aborted) return;
        setVisit({
          status: 'failed',
          message: isVillageNotFound(error)
            ? SANTA_VILLAGE_COPY.error.notFound
            : villageErrorMessage(error, SANTA_VILLAGE_COPY.error.load),
        });
      });
    return (): void => controller.abort();
  }, [villageId, attempt, navigate, pathname, search, say]);

  const village =
    visit.status === 'owner' || visit.status === 'friend'
      ? visit.village
      : null;
  const title = village
    ? SANTA_VILLAGE_COPY.title(
        SANTA_VILLAGE_COPY.ownerName(
          village.ownerNickname,
          visit.status === 'owner',
        ),
      )
    : null;
  useEffect((): void => {
    if (title) document.title = title;
  }, [title]);

  const loading = visit.status === 'loading' || !ready;

  return (
    <div ref={screenRef} css={screenStyle}>
      <div ref={hostRef} css={[hostStyle, loading && blurredStyle]} />
      <div
        role="status"
        aria-label={SANTA_VILLAGE_COPY.loading}
        css={[loaderStyle, !loading && loaderDoneStyle]}
      />
      <div css={topStyle}>
        <Link
          to="/"
          css={homeStyle}
          aria-label={SANTA_VILLAGE_COPY.home}
          onClick={(event): void => {
            if (!busy) return;
            event.preventDefault();
            setLeaving(true);
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        {title && (
          <div css={titleStyle}>
            <h1>{title}</h1>
          </div>
        )}
      </div>
      {world && village && (
        <Fab
          world={world}
          onSay={say}
          carolOn={sound.carolOn}
          onToggleCarol={sound.toggleCarol}
        />
      )}
      {village && (
        <GuideSheet village={village} owner={visit.status === 'owner'} />
      )}
      {visit.status === 'appOnly' && <AppOnlyNotice />}
      <JoinDialog
        open={visit.status === 'consenting'}
        purpose="village"
        onAgree={(): void => {
          setVisit({ status: 'loading' });
          acceptRequiredTerms()
            .then((): void => setAttempt((count): number => count + 1))
            .catch((error: unknown): void =>
              setVisit({
                status: 'failed',
                message: villageErrorMessage(
                  error,
                  SANTA_VILLAGE_COPY.error.request,
                ),
              }),
            );
        }}
        onBack={(): void => void navigate('/', { replace: true })}
      />
      {visit.status === 'failed' && (
        <div role="alert" css={failStyle}>
          <p>{visit.message}</p>
          <button
            type="button"
            css={paperButton}
            onClick={(): void => setAttempt((count): number => count + 1)}
          >
            {SANTA_VILLAGE_COPY.error.retry}
          </button>
        </div>
      )}
      {world && (visit.status === 'owner' || visit.status === 'creating') && (
        <OwnerView
          setHandlers={setHandlers}
          world={world}
          village={visit.status === 'owner' ? visit.village : null}
          status={status}
          say={say}
          playSound={sound.play}
          onVillage={(next): void => {
            if (visit.status === 'creating')
              void navigate(`/village/${next.villageId}`, { replace: true });
            setVisit({ status: 'owner', village: next });
          }}
        />
      )}
      {world && visit.status === 'friend' && (
        <FriendView
          setHandlers={setHandlers}
          world={world}
          village={visit.village}
          memberId={visit.memberId}
          status={status}
          say={say}
          playSound={sound.play}
          onVillage={(next): void => setVisit({ ...visit, village: next })}
          onBusy={setBusy}
        />
      )}
      <NoticeDialog
        open={leaving && busy}
        id="santa-leave"
        heading={SANTA_VILLAGE_COPY.leave.heading}
        primary={{
          label: SANTA_VILLAGE_COPY.cancel.keep,
          onClick: (): void => setLeaving(false),
        }}
        secondary={{
          label: SANTA_VILLAGE_COPY.leave.confirm,
          onClick: (): void => void navigate('/'),
        }}
        onClose={(): void => setLeaving(false)}
      >
        <p>{SANTA_VILLAGE_COPY.leave.description}</p>
        <p>{SANTA_VILLAGE_COPY.cancel.description}</p>
      </NoticeDialog>
    </div>
  );
};

export default VillageScreen;

const screenStyle = css`
  position: fixed;
  inset: 0;
  z-index: 30;
  overflow: hidden;
  background: #cfd8e6;
  color: ${PAPER.ink};
  font-family: ${PAPER.font};
  font-size: 14px;
  touch-action: pan-x pan-y;
  & canvas {
    display: block;
    touch-action: none;
  }
  & > div:first-of-type > canvas {
    cursor: grab;
  }
  /* 밤에는 장면이 어두워 반투명 바탕 위의 글이 묻힌다. 바탕을 진하게 해 읽히게 한다. */
  &:has(> [data-light='night']) {
    --village-glass: rgb(255 252 246 / 74%);
  }
`;

const bob = keyframes`
  50% { margin-top: -8px; }
`;

const hostStyle = css`
  position: absolute;
  inset: 0;
  transition: filter 0.8s ease-out;
  & .village-badges div {
    position: fixed;
    z-index: 6;
    padding: 5px 12px;
    border-radius: 10px;
    background: ${PAPER.red};
    color: #fff;
    font-size: 13px;
    font-weight: 800;
    white-space: nowrap;
    pointer-events: none;
    transform: translate(-50%, 10px);
    box-shadow: 0 2px 6px rgb(30 40 80 / 30%);
  }
  & .village-badges div.here {
    transform: translate(-50%, 8px);
    background: ${PAPER.cream};
    color: ${PAPER.ink};
    outline: 2px solid ${PAPER.red};
    animation: ${bob} 0.9s ease-in-out infinite;
  }
  /* 글 없이 조각만 가리킬 때는 알약 대신 위를 향한 화살표를 띄운다. */
  & .village-badges div.here:empty {
    width: 28px;
    height: 34px;
    padding: 0;
    border-radius: 0;
    outline: 0;
    background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 28 34'%3E%3Cpath d='M14 2.5 25.5 16H19v15.5H9V16H2.5z' fill='%23c0392f' stroke='%23fffaf0' stroke-width='2.5' stroke-linejoin='round'/%3E%3C/svg%3E")
      center / contain no-repeat;
    box-shadow: none;
    filter: drop-shadow(0 2px 3px rgb(30 40 80 / 35%));
  }
  @media (prefers-reduced-motion: reduce) {
    transition: none;
    & .village-badges div.here {
      animation: none;
    }
  }
`;

const blurredStyle = css`
  filter: blur(12px);
`;

const spin = keyframes`
  to { transform: rotate(360deg); }
`;

const loaderStyle = css`
  position: fixed;
  inset: 0;
  z-index: 10;
  display: grid;
  place-items: center;
  overflow: hidden;
  background: #b7b0cd;
  transition:
    opacity 0.5s ease-out,
    visibility 0s;
  &::before {
    content: '';
    position: absolute;
    inset: -48px;
    background: url(${STILL_PORTRAIT}) center / cover;
    filter: blur(16px);
  }
  @media (orientation: landscape) {
    &::before {
      background-image: url(${STILL_LANDSCAPE});
    }
  }
  &::after {
    content: '';
    position: relative;
    box-sizing: border-box;
    width: 44px;
    height: 44px;
    border: 5px solid rgb(246 239 226 / 90%);
    border-top-color: ${PAPER.red};
    border-radius: 50%;
    box-shadow: 0 2px 10px rgb(58 36 24 / 18%);
    animation: ${spin} 0.8s linear infinite;
  }
`;

const loaderDoneStyle = css`
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition:
    opacity 0.5s ease-out,
    visibility 0s 0.5s;
  &::after {
    display: none;
  }
`;

const topStyle = css`
  position: fixed;
  top: calc(16px + env(safe-area-inset-top));
  left: 16px;
  z-index: 6;
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100vw - 32px - ${GUIDE_BUTTON_WIDTH + 8}px);
`;

const homeStyle = css`
  ${glass};
  display: grid;
  flex: none;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  color: ${PAPER.ink};
  transition: transform 0.12s;
  &:active {
    transform: scale(0.92);
  }
  &:focus-visible {
    outline: 3px solid #3d5fc4;
    outline-offset: 2px;
  }
  & svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
`;

const titleStyle = css`
  ${glass};
  box-sizing: border-box;
  display: flex;
  align-items: center;
  min-width: 0;
  height: 42px;
  padding: 0 16px;
  border-radius: 21px;
  & h1 {
    margin: 0;
    overflow: hidden;
    font-size: 16px;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
`;

const failStyle = css`
  ${card};
  position: fixed;
  top: 50%;
  left: 50%;
  z-index: 12;
  display: grid;
  gap: 12px;
  width: min(320px, calc(100vw - 48px));
  padding: 18px;
  text-align: center;
  transform: translate(-50%, -50%);
  & p {
    margin: 0;
    line-height: 1.5;
  }
`;
