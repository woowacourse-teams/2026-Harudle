import { css, keyframes } from '@emotion/react';
import { useEffect, useReducer, useState } from 'react';
import { useNavigate } from 'react-router';
import { rememberLoginReturnPath } from '../../pages/login/loginHistory';
import { useLoginStart } from './auth/useLoginStart';
import type { LetterId, Village } from './api/types';
import {
  canSendToday,
  isDailyLetterLimit,
  isFinalSendError,
  remainingToday,
  sendLetter,
  villageErrorMessage,
} from './api/villageApi';
import { acceptRequiredTerms } from './api/terms';
import { SANTA_VILLAGE_COPY } from './copy';
import {
  friendReducer,
  INITIAL_FRIEND_STATE,
  limitOf,
  type Draft,
} from './flow/friendFlow';
import {
  iconCanvas,
  PIECE_CATALOG,
  type SceneSelection,
  type VillageWorld,
} from './scene/engine/village';
import {
  dropDraft,
  keepDraftForLogin,
  keepDraftUntilTomorrow,
  keepRequestedDraft,
  readDraft,
} from './session';
import type { SoundEffect } from './sound/villageSound';
import Comic from './ui/Comic';
import {
  barButtonStyle,
  barPrimaryStyle,
  barStyle,
  barTextStyle,
  dockStyle,
  hintStyle,
  statusStyle,
} from './ui/dock';
import JoinDialog from './ui/JoinDialog';
import LetterCard from './ui/LetterCard';
import LetterSheet from './ui/LetterSheet';
import NoticeDialog from './ui/NoticeDialog';
import Palette from './ui/Palette';
import {
  bigButton,
  PAPER,
  PaperCanvas,
  PaperDialog,
  plainButton,
  primaryButton,
  stackStyle,
} from './ui/paper';
import PieceThumb from './ui/PieceThumb';
import PieceTools from './ui/PieceTools';
import SantaCorner from './ui/SantaCorner';
import { useComicJob } from './useComicJob';
import { toSceneLetters, type VillageWorldHandle } from './useVillageWorld';

const COPY = SANTA_VILLAGE_COPY;
const STAGE_MS = 6000;
// 사람이 몰리면 몇 분이 걸린다. 마지막 단계에 멈춰 있으면 늦는지 모르므로 이만큼 지나면 알린다.
const SLOW_MS = 40_000;
// setTimeout이 받는 가장 긴 대기 시간이다.
const MAX_TIMEOUT_MS = 2 ** 31 - 1;
const EMPTY_DRAFT: Draft = { senderName: '', story: '', idempotencyKey: null };
const drawLetter = (): HTMLCanvasElement => iconCanvas('letter', 150);

interface FriendViewProps {
  readonly setHandlers: VillageWorldHandle['setHandlers'];
  readonly world: VillageWorld;
  readonly village: Village;
  // 로그인하지 않았으면 null이다.
  readonly memberId: string | null;
  readonly status: string;
  readonly say: (text: string) => void;
  readonly playSound: (effect: SoundEffect) => void;
  readonly onVillage: (village: Village) => void;
  // 만화를 그리거나 편지를 보내는 중인지 알린다. 그동안 마을을 나가려 하면 화면이 한 번 묻는다.
  readonly onBusy: (busy: boolean) => void;
}

const FriendView = ({
  setHandlers,
  world,
  village,
  memberId,
  status,
  say,
  playSound,
  onVillage,
  onBusy,
}: FriendViewProps) => {
  const navigate = useNavigate();
  const startLogin = useLoginStart();
  const [state, dispatch] = useReducer(friendReducer, INITIAL_FRIEND_STATE);
  const [selection, setSelection] = useState<SceneSelection | null>(null);
  const [letterId, setLetterId] = useState<LetterId | null>(null);
  const [now, setNow] = useState((): number => Date.now());
  const owner = village.ownerNickname ?? COPY.ownerFallback;
  // 마감 뒤에는 쓰기 버튼을 숨겨 생성 횟수를 쓰지 않게 한다.
  const closesAt = Date.parse(village.closesAt);
  const closed = now >= closesAt;
  useEffect((): (() => void) | undefined => {
    if (closed) return undefined;
    const timer = setTimeout(
      (): void => setNow(Date.now()),
      Math.min(closesAt - Date.now(), MAX_TIMEOUT_MS),
    );
    return (): void => clearTimeout(timer);
  }, [closesAt, closed]);

  // 로그인하고 돌아왔으면 남겨 둔 글로 바로 만화를 그린다. 오늘 이 마을에 이미 보냈거나 오늘 횟수를 다 썼으면
  // 글을 내일까지 남긴다. 그 밖의 글은 편지지를 열 때 다시 채운다.
  useEffect((): (() => void) | undefined => {
    if (memberId === null) return undefined;
    const kept = readDraft(village.villageId, memberId);
    if (!kept?.afterLogin) return undefined;
    let active = true;
    void Promise.all([canSendToday(village.villageId), remainingToday()]).then(
      ([canSend, left]): void => {
        if (!active) return;
        const reason = limitOf(canSend, left);
        if (reason) {
          dispatch({ type: 'limitReached', reason, draft: kept.draft });
          return;
        }
        dispatch({
          type: 'resume',
          draft: kept.draft,
          idempotencyKey: crypto.randomUUID(),
          at: Date.now(),
        });
      },
    );
    return (): void => {
      active = false;
    };
  }, [village.villageId, memberId]);

  const [remaining, setRemaining] = useState<number | null>(null);
  const usageStep =
    state.step === 'browsing' || state.step === 'writing' ? state.step : null;
  useEffect((): (() => void) | undefined => {
    if (!usageStep || memberId === null) return undefined;
    let active = true;
    void remainingToday().then((left): void => {
      if (active) setRemaining(left);
    });
    return (): void => {
      active = false;
    };
  }, [usageStep, memberId]);

  // 만화를 그리면 오늘 횟수가 빠지므로, 로그인했으면 편지지를 열기 전에 오늘 이 마을에 보낼 수 있는지 묻는다.
  const startWriting = async (): Promise<void> => {
    setLetterId(null);
    const canSend =
      memberId === null || (await canSendToday(village.villageId));
    const kept = readDraft(village.villageId, memberId)?.draft ?? null;
    const reason = limitOf(canSend, remaining);
    dispatch(
      reason
        ? { type: 'limitReached', reason, draft: kept }
        : { type: 'write', draft: kept ?? EMPTY_DRAFT },
    );
  };

  const limited = state.step === 'limited' ? state : null;
  const limitedDraft = limited?.draft ?? null;
  // 창이 닫혀 있으면 문구를 그리지 않으므로 어느 이유의 문구든 상관없다.
  const limitCopy = COPY.limit[limited?.reason ?? 'generation'];
  useEffect((): void => {
    if (limitedDraft && memberId !== null)
      keepDraftUntilTomorrow(village.villageId, memberId, limitedDraft);
  }, [village.villageId, memberId, limitedDraft]);

  const requested =
    state.step === 'making' && state.comic.status === 'requesting'
      ? state.draft
      : null;
  useEffect((): void => {
    if (requested && memberId !== null)
      keepRequestedDraft(village.villageId, memberId, requested);
  }, [village.villageId, memberId, requested]);

  const accepted =
    state.step === 'making' && state.comic.status !== 'requesting';
  useEffect((): void => {
    if (accepted) dropDraft();
  }, [accepted]);

  useComicJob(state, dispatch);

  const making = state.step === 'making';
  const busy = making || state.step === 'sending';
  useEffect((): (() => void) => {
    onBusy(busy);
    return (): void => onBusy(false);
  }, [busy, onBusy]);
  const choice =
    state.step === 'making' && state.piece.status === 'choosing'
      ? state.piece.choice
      : null;

  useEffect((): void => {
    world.setMain(village.main);
    world.setLetters(toSceneLetters(village));
    world.setScenery(village.scenery);
    world.setHereLabel(COPY.friend.here);
    world.setMainBadge(null);
  }, [world, village]);

  useEffect((): void => {
    world.setMode(making ? 'place' : 'view');
  }, [world, making]);

  useEffect((): void => {
    if (choice) world.setPending(choice);
  }, [world, choice]);

  useEffect((): void => {
    if (state.step !== 'making' && state.step !== 'sending')
      world.setPending(null);
  }, [world, state.step]);

  useEffect((): (() => void) | undefined => {
    if (!making) return undefined;
    const timer = setInterval((): void => setNow(Date.now()), 1000);
    return (): void => clearInterval(timer);
  }, [making]);

  const sending = state.step === 'sending' ? state : null;
  useEffect((): (() => void) | undefined => {
    if (!sending) return undefined;
    let active = true;
    sendLetter(village.villageId, {
      senderName: sending.draft.senderName,
      generationId: sending.comic.generationId,
      piece: { ...sending.choice, placement: sending.placement },
    })
      .then((sent): void => {
        if (!active) return;
        // 이미 보낸 만화면 서버에 있는 처음 조각을 보여 주고, 방금 고른 조각은 치운다.
        if (sent.created) {
          world.commitPending(sent.letterId);
          playSound('sent');
        } else world.setPending(null);
        const known = village.pieces.some(
          (piece) => piece.letterId === sent.letterId,
        );
        onVillage({
          ...village,
          pieces: [
            ...village.pieces.filter(
              (piece) => piece.letterId !== sent.letterId,
            ),
            sent.piece,
          ],
          letterCount: village.letterCount + (known ? 0 : 1),
        });
        dispatch({ type: 'sendSucceeded' });
      })
      .catch((error: unknown): void => {
        if (!active) return;
        world.clearHere();
        if (isDailyLetterLimit(error)) {
          dispatch({
            type: 'limitReached',
            reason: 'dailyLetter',
            draft: null,
          });
          return;
        }
        dispatch({
          type: 'sendFailed',
          message: villageErrorMessage(error, COPY.error.send),
          final: isFinalSendError(error),
        });
      });
    return (): void => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 보내는 단계에 들어설 때 한 번만 보낸다
  }, [sending]);

  const error = state.step === 'making' ? state.error : null;
  useEffect((): void => {
    if (error) say(error);
  }, [error, say]);

  useEffect((): void => {
    setHandlers({
      onMainTap: (): void => say(COPY.friend.mailboxOwnerOnly),
      onMainMove: (): void => {},
      onPieceTap: setLetterId,
      onSelect: setSelection,
      onChange: (): void => {},
    });
  }, [setHandlers, say]);

  const comicReady = state.step === 'making' && state.comic.status === 'ready';
  const elapsed = now - (state.step === 'making' ? state.startedAt : now);
  const stage = comicReady
    ? COPY.santa.steps.length
    : Math.min(
        COPY.santa.steps.length - 1,
        // now는 1초마다 바뀌어 막 시작한 시각보다 앞설 수 있다.
        Math.max(0, Math.floor(elapsed / STAGE_MS)),
      );
  const slow = state.step === 'making' && !comicReady && elapsed >= SLOW_MS;
  const piece = village.pieces.find((item) => item.letterId === letterId);
  const placeable =
    state.step === 'making' &&
    state.piece.status === 'choosing' &&
    state.piece.choice !== null;

  const barText =
    state.step === 'making'
      ? state.piece.status === 'placed'
        ? slow
          ? COPY.friend.finishingSlow
          : COPY.friend.finishing
        : comicReady
          ? COPY.friend.choose
          : slow
            ? COPY.friend.chooseWhileSlow
            : COPY.friend.chooseWhileDrawing
      : state.step === 'sending'
        ? COPY.friend.finishing
        : '';

  return (
    <>
      {piece && !making && (
        <LetterCard
          heading={COPY.letter.whose(
            piece.senderName,
            PIECE_CATALOG[piece.kind].name,
          )}
          body={COPY.letter.ownerOnly}
        />
      )}
      {(making || state.step === 'sending') && (
        <SantaCorner
          stage={state.step === 'sending' ? COPY.santa.steps.length : stage}
          slow={slow}
        />
      )}
      <div css={dockStyle}>
        {choice && selection?.target === 'pending' && (
          <PieceTools
            key={choice.kind}
            name={PIECE_CATALOG[choice.kind].name}
            yawDeg={selection.yawDeg}
            onTurn={(deg): void => world.turnSelected(deg)}
            choice={choice}
            onChoice={(next): void =>
              dispatch({ type: 'choosePiece', choice: next })
            }
          />
        )}
        <p role="status" css={statusStyle}>
          {status}
        </p>
        <div css={barStyle}>
          {state.step === 'browsing' ||
          state.step === 'writing' ||
          state.step === 'joining' ||
          state.step === 'sent' ||
          state.step === 'stopped' ||
          state.step === 'limited' ? (
            closed ? (
              <p css={hintStyle}>{COPY.friend.closed}</p>
            ) : (
              <>
                <p css={hintStyle}>
                  <PieceThumb kind="cabin" look={null} px={80} />
                  {COPY.friend.hint}
                </p>
                <button
                  type="button"
                  css={bigButton}
                  onClick={(): void => void startWriting()}
                >
                  <PaperCanvas draw={drawLetter} />
                  {COPY.friend.write}
                </button>
              </>
            )
          ) : (
            <>
              {state.step === 'making' && (
                <button
                  type="button"
                  css={barButtonStyle}
                  onClick={(): void => dispatch({ type: 'askCancel' })}
                >
                  {COPY.friend.cancel}
                </button>
              )}
              {placeable ? (
                <button
                  type="button"
                  css={barPrimaryStyle}
                  onClick={(): void => {
                    const placement = world.pendingPlacement();
                    if (!placement) return;
                    playSound('place');
                    dispatch({ type: 'place', placement });
                  }}
                >
                  {COPY.friend.place}
                </button>
              ) : (
                <span
                  css={[
                    barTextStyle,
                    state.step === 'making' && !comicReady && drawingStyle,
                    slow && slowBarStyle,
                  ]}
                >
                  {barText}
                </span>
              )}
            </>
          )}
        </div>
        {state.step === 'making' && state.piece.status === 'choosing' && (
          <Palette
            current={choice?.kind ?? null}
            onPick={(kind): void =>
              dispatch({
                type: 'choosePiece',
                choice: {
                  kind,
                  look: PIECE_CATALOG[kind].defaultLook,
                  size: 'MEDIUM',
                },
              })
            }
          />
        )}
      </div>
      {state.step === 'writing' && (
        <LetterSheet
          open
          owner={owner}
          draft={state.draft}
          remaining={remaining}
          error={state.error}
          onClose={(): void => dispatch({ type: 'closeSheet' })}
          onSubmit={(text): void => {
            dispatch({
              type: 'submit',
              text,
              loggedIn: memberId !== null,
              idempotencyKey: crypto.randomUUID(),
              at: Date.now(),
            });
            if (memberId !== null) say(COPY.friend.started);
          }}
        />
      )}
      {memberId === null ? (
        <JoinDialog
          open={state.step === 'joining'}
          purpose="signup"
          onLogin={(provider): void => {
            if (state.step !== 'joining') return;
            keepDraftForLogin(village.villageId, state.draft);
            rememberLoginReturnPath(`/village/${village.villageId}`);
            startLogin(provider);
          }}
          onBack={(): void => dispatch({ type: 'backToWriting' })}
        />
      ) : (
        <JoinDialog
          open={state.step === 'joining'}
          purpose="terms"
          onAgree={(): void => {
            if (state.step !== 'joining') return;
            const { draft } = state;
            acceptRequiredTerms()
              .then((): void =>
                dispatch({
                  type: 'termsAccepted',
                  draft,
                  idempotencyKey: crypto.randomUUID(),
                  at: Date.now(),
                }),
              )
              .catch((error: unknown): void =>
                say(villageErrorMessage(error, COPY.error.request)),
              );
          }}
          onBack={(): void => dispatch({ type: 'backToWriting' })}
        />
      )}
      <NoticeDialog
        open={state.step === 'stopped'}
        id="santa-stopped"
        heading={COPY.stopped.heading}
        primary={{
          label: COPY.notice.close,
          onClick: (): void => dispatch({ type: 'closeNotice' }),
        }}
        onClose={(): void => dispatch({ type: 'closeNotice' })}
      >
        {state.step === 'stopped' && <p>{state.message}</p>}
      </NoticeDialog>
      <NoticeDialog
        open={limited !== null}
        id="santa-limited"
        heading={limitCopy.heading}
        primary={{
          label: COPY.notice.close,
          onClick: (): void => dispatch({ type: 'closeNotice' }),
        }}
        onClose={(): void => dispatch({ type: 'closeNotice' })}
      >
        <p>{limitCopy.description}</p>
        {limitedDraft && <p>{COPY.limit.kept}</p>}
      </NoticeDialog>
      <NoticeDialog
        open={state.step === 'making' && state.confirmingCancel}
        id="santa-cancel"
        heading={COPY.cancel.heading}
        primary={{
          label: COPY.cancel.keep,
          onClick: (): void => dispatch({ type: 'keepMaking' }),
        }}
        secondary={{
          label: COPY.cancel.confirm,
          onClick: (): void => dispatch({ type: 'cancel' }),
        }}
        onClose={(): void => dispatch({ type: 'keepMaking' })}
      >
        <p>{COPY.cancel.description}</p>
      </NoticeDialog>
      <PaperDialog
        open={state.step === 'sent'}
        labelledBy="santa-sent"
        onClose={(): void => dispatch({ type: 'closeSent' })}
      >
        {state.step === 'sent' && (
          <div css={centerStyle}>
            <h2 id="santa-sent">{COPY.sent.heading}</h2>
            <div css={sentComicStyle}>
              <Comic
                open
                imageUrl={state.comic.imageUrl}
                title={state.comic.title}
              />
            </div>
            <p>{COPY.sent.description(state.comic.title, owner)}</p>
            <div css={stackStyle}>
              <button
                type="button"
                css={primaryButton}
                onClick={(): void => void navigate('/village/new')}
              >
                {COPY.sent.makeMine}
              </button>
              <button
                type="button"
                css={plainButton}
                onClick={(): void => dispatch({ type: 'closeSent' })}
              >
                {COPY.sent.close}
              </button>
            </div>
          </div>
        )}
      </PaperDialog>
    </>
  );
};

export default FriendView;

const centerStyle = css`
  text-align: center;
  & p {
    margin: 0 0 12px;
    line-height: 1.5;
  }
`;

const sentComicStyle = css`
  margin-bottom: 12px;
`;

const spin = keyframes`
  to { transform: rotate(360deg); }
`;

// 만화를 그리는 동안 조각을 고른다는 것을 글 앞의 작은 고리로 알린다.
const drawingStyle = css`
  gap: 8px;
  &::before {
    content: '';
    flex: none;
    box-sizing: border-box;
    width: 14px;
    height: 14px;
    border: 2px solid rgb(58 36 24 / 22%);
    border-top-color: ${PAPER.red};
    border-radius: 50%;
    animation: ${spin} 0.8s linear infinite;
  }
  @media (prefers-reduced-motion: reduce) {
    &::before {
      animation: none;
    }
  }
`;

// 늦음 문구는 길어서 그대로 두면 다음 줄로 내려가고 취소 단추가 위로 밀린다. 취소 옆에서 두 줄로 접는다.
const slowBarStyle = css`
  flex: 1 1 0;
  min-width: 0;
  line-height: 1.3;
  word-break: keep-all;
`;
