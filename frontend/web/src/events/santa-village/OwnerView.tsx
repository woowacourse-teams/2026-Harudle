import { useCallback, useEffect, useReducer, useState } from 'react';
import type { LetterId, Mailbox, Village } from './api/types';
import {
  createVillage,
  getMailbox,
  markLettersSeen,
  updateMyVillage,
  villageErrorMessage,
} from './api/villageApi';
import { SANTA_VILLAGE_COPY } from './copy';
import { creatingState, ownerReducer } from './flow/ownerFlow';
import { PIECE_CATALOG, type VillageWorld } from './scene/engine/village';
import { daysUntil } from './session';
import type { SoundEffect } from './sound/villageSound';
import Comic, { comicSeed } from './ui/Comic';
import CreatePanel from './ui/CreatePanel';
import {
  barStyle,
  barTextStyle,
  dockStyle,
  glassButtonStyle,
  statusStyle,
} from './ui/dock';
import { canvasToBlob } from './ui/savePhoto';
import LetterCard from './ui/LetterCard';
import MailboxDialog from './ui/MailboxDialog';
import { bigButton, PaperCanvas } from './ui/paper';
import PieceTools from './ui/PieceTools';
import ShareSheet from './ui/ShareSheet';
import { iconCanvas } from './scene/engine/village';
import { toSceneLetters, type VillageWorldHandle } from './useVillageWorld';

const COPY = SANTA_VILLAGE_COPY;
const drawPlane = (): HTMLCanvasElement => iconCanvas('plane', 150);

interface OwnerViewProps {
  readonly setHandlers: VillageWorldHandle['setHandlers'];
  readonly world: VillageWorld;
  // 아직 마을이 없으면 null이고, 편지가 모이는 곳을 고르는 판을 연다.
  readonly village: Village | null;
  readonly status: string;
  readonly say: (text: string) => void;
  readonly playSound: (effect: SoundEffect) => void;
  readonly onVillage: (village: Village) => void;
}

const OwnerView = ({
  setHandlers,
  world,
  village,
  status,
  say,
  playSound,
  onVillage,
}: OwnerViewProps) => {
  const [state, dispatch] = useReducer(ownerReducer, village, (initial) =>
    initial
      ? { step: 'viewing' as const }
      : creatingState({
          kind: 'tree',
          look: PIECE_CATALOG.tree.defaultLook,
          yaw: 0,
        }),
  );
  const [mailbox, setMailbox] = useState<Mailbox | null>(null);
  const [letterId, setLetterId] = useState<LetterId | null>(null);
  const owner = COPY.ownerName(village?.ownerNickname ?? null, true);
  const dDay = village ? daysUntil(village.opensAt) : 0;

  const loadMailbox = useCallback((): void => {
    getMailbox()
      .then(setMailbox)
      .catch((error: unknown): void =>
        say(villageErrorMessage(error, COPY.error.load)),
      );
  }, [say]);

  useEffect((): void => {
    if (village) loadMailbox();
  }, [village, loadMailbox]);

  const creatingMain = state.step === 'creating' ? state.main : null;
  useEffect((): void => {
    if (creatingMain) world.setMain(creatingMain);
  }, [world, creatingMain]);

  // 편집하는 동안에는 장면이 옮긴 자리를 쥐고 있다. 서버의 마을이 바뀔 때만 장면을 맞춘다.
  useEffect((): void => {
    if (!village) return;
    world.setMain(village.main);
    world.setLetters(toSceneLetters(village));
    world.setScenery(village.scenery);
  }, [world, village]);

  const sceneMode =
    state.step === 'creating'
      ? 'create'
      : state.step === 'editing'
        ? 'edit'
        : 'view';
  useEffect((): void => {
    world.setMode(sceneMode);
  }, [world, sceneMode]);

  const newCount =
    mailbox?.letters.filter((letter) => letter.isNew).length ?? 0;
  const letterCount = village?.letterCount ?? 0;
  useEffect((): void => {
    world.setMainBadge(
      village
        ? newCount
          ? COPY.owner.newLetters(newCount)
          : COPY.owner.mailboxBadge(letterCount)
        : null,
    );
  }, [world, village, newCount, letterCount]);

  // 편지함은 둘러보는 중에만 열린다. 열린 편지함을 여는 순간에만 봉인 뜯는 소리를 낸다.
  const unsealable =
    state.step === 'viewing' &&
    mailbox?.opened === true &&
    mailbox.letters.length > 0;
  useEffect((): void => {
    setHandlers({
      onMainTap: (): void => {
        if (unsealable) playSound('unseal');
        setLetterId(null);
        loadMailbox();
        dispatch({ type: 'openMailbox' });
      },
      onMainMove: (): void => say(COPY.owner.mainFixed),
      onPieceTap: setLetterId,
      onSelect: (selection): void => dispatch({ type: 'select', selection }),
      onChange: (): void => dispatch({ type: 'changed' }),
    });
  }, [setHandlers, loadMailbox, unsealable, playSound, say]);

  const create = (): void => {
    if (state.step !== 'creating') return;
    dispatch({ type: 'createRequested' });
    createVillage(state.main)
      .then((created): void => {
        dispatch({ type: 'created' });
        onVillage(created);
        say(COPY.create.done);
      })
      .catch((error: unknown): void => {
        dispatch({ type: 'createFailed' });
        say(villageErrorMessage(error, COPY.error.request));
      });
  };

  const finishEdit = (): void => {
    if (state.step !== 'editing' || !village) return;
    dispatch({ type: 'finishEdit' });
    if (!state.dirty) {
      say(COPY.owner.editSaved);
      return;
    }
    const edits = world.edits();
    updateMyVillage({
      main: { ...village.main, yaw: edits.mainYaw },
      placements: edits.placements.map(({ id, placement }) => ({
        letterId: id,
        placement,
      })),
      ...(edits.scenery.length > 0 && { scenery: edits.scenery }),
    })
      .then((next): void => {
        dispatch({ type: 'saved' });
        onVillage(next);
        say(COPY.owner.editSaved);
      })
      .catch((error: unknown): void => {
        dispatch({ type: 'saveFailed' });
        // 저장하지 못한 자리는 서버의 마을로 되돌린다.
        world.setMain(village.main);
        world.setLetters(toSceneLetters(village));
        world.setScenery(village.scenery);
        say(villageErrorMessage(error, COPY.error.save));
      });
  };

  const makingPhoto =
    state.step === 'sharing' && state.photo.status === 'making';
  useEffect((): (() => void) | undefined => {
    if (!makingPhoto) return undefined;
    let active = true;
    // 찍기는 메인 스레드를 막는다. 창이 열린 프레임이 그려진 다음 프레임에 찍어야 누르자마자 창이 보인다.
    let frame = requestAnimationFrame((): void => {
      frame = requestAnimationFrame((): void => {
        const canvas = world.shootStory({
          kicker: COPY.share.story.kicker,
          title: COPY.title(owner),
          headline: COPY.share.story.headline(letterCount),
          cta: COPY.share.story.cta(letterCount),
          letterCount,
        });
        canvasToBlob(canvas).then(
          (blob): void => {
            if (!active) return;
            dispatch({
              type: 'sharePhotoReady',
              shot: { blob, url: URL.createObjectURL(blob) },
            });
          },
          (): void => {
            if (active) dispatch({ type: 'sharePhotoFailed' });
          },
        );
      });
    });
    return (): void => {
      active = false;
      cancelAnimationFrame(frame);
    };
  }, [makingPhoto, world, owner, letterCount]);

  const sharePhoto = state.step === 'sharing' ? state.photo : null;
  const shot = sharePhoto?.status === 'ready' ? sharePhoto.shot : null;
  useEffect(
    (): (() => void) => (): void => {
      if (shot) URL.revokeObjectURL(shot.url);
    },
    [shot],
  );

  const closeMailbox = (): void => {
    dispatch({ type: 'close' });
    if (newCount === 0) return;
    markLettersSeen()
      .then(loadMailbox)
      .catch((): void => {});
  };

  if (state.step === 'creating')
    return (
      <CreatePanel
        main={state.main}
        saving={state.saving}
        onKind={(kind): void =>
          dispatch({
            type: 'chooseMain',
            kind,
            look: PIECE_CATALOG[kind].defaultLook,
          })
        }
        onLook={(key, value): void =>
          dispatch({ type: 'setMainLook', key, value })
        }
        onStart={create}
      />
    );

  const letter = mailbox?.letters.find((item) => item.letterId === letterId);
  const selection = state.step === 'editing' ? state.selection : null;

  return (
    <>
      {letter && state.step === 'viewing' && (
        <LetterCard
          heading={COPY.letter.whose(
            letter.senderName,
            PIECE_CATALOG[letter.kind].name,
          )}
          body={
            mailbox?.opened
              ? COPY.letter.title(letter.title)
              : COPY.letter.locked(COPY.letter.title(letter.title), dDay)
          }
        >
          {mailbox?.opened ? (
            <Comic
              open
              imageUrl={letter.comic?.imageUrl ?? null}
              title={COPY.letter.title(letter.title)}
            />
          ) : (
            <Comic open={false} seed={comicSeed(letter.letterId)} />
          )}
        </LetterCard>
      )}
      <div css={dockStyle}>
        {selection && (
          <PieceTools
            key={selection.target}
            name={PIECE_CATALOG[selection.kind].name}
            done={{
              label: COPY.tools.done,
              onClick: (): void => world.deselect(),
            }}
            yawDeg={selection.yawDeg}
            onTurn={(deg): void => world.turnSelected(deg)}
          />
        )}
        <p role="status" css={statusStyle}>
          {status}
        </p>
        <div css={barStyle}>
          <span css={barTextStyle}>
            {state.step === 'editing'
              ? COPY.owner.editing
              : mailbox?.opened
                ? COPY.owner.openedCount(letterCount)
                : COPY.owner.count(letterCount, dDay)}
          </span>
          <button
            type="button"
            css={glassButtonStyle}
            disabled={state.step === 'saving'}
            onClick={(): void => {
              if (state.step === 'editing') finishEdit();
              else {
                setLetterId(null);
                dispatch({ type: 'startEdit' });
                say(COPY.owner.editStart);
              }
            }}
          >
            {state.step === 'editing'
              ? COPY.owner.editDone
              : state.step === 'saving'
                ? COPY.owner.editSaving
                : COPY.owner.edit}
          </button>
          {state.step !== 'editing' && (
            <button
              type="button"
              css={bigButton}
              onClick={(): void => {
                if (village) dispatch({ type: 'openShare' });
              }}
            >
              <PaperCanvas draw={drawPlane} />
              {COPY.owner.share}
            </button>
          )}
        </div>
      </div>
      <MailboxDialog
        open={state.step === 'mailbox'}
        owner={owner}
        mailbox={mailbox}
        dDay={dDay}
        onClose={closeMailbox}
        onFocus={(id): void => {
          closeMailbox();
          world.focus(id);
        }}
      />
      <ShareSheet
        photo={sharePhoto}
        link={{
          text: COPY.share.lines,
          url: `${window.location.origin}/village/${village?.villageId ?? ''}`,
        }}
        onClose={(): void => dispatch({ type: 'close' })}
        onDone={say}
      />
    </>
  );
};

export default OwnerView;
