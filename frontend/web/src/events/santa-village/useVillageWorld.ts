import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type { Village } from './api/types';
import {
  createVillageWorld,
  type SceneEvents,
  type SceneLetter,
  type VillageWorld,
} from './scene/engine/village';

export type SceneHandlers = Omit<SceneEvents, 'onReady'>;

const IGNORE: SceneHandlers = {
  onMainTap: (): void => {},
  onMainMove: (): void => {},
  onPieceTap: (): void => {},
  onSelect: (): void => {},
  onChange: (): void => {},
};

export interface VillageWorldHandle {
  readonly hostRef: RefObject<HTMLDivElement | null>;
  readonly world: VillageWorld | null;
  readonly ready: boolean;
  // 장면은 한 번만 만들고, 지금 화면의 주인이나 친구 흐름이 손길을 받도록 바꿔 끼운다.
  readonly setHandlers: (handlers: SceneHandlers) => void;
}

export const useVillageWorld = (): VillageWorldHandle => {
  const hostRef = useRef<HTMLDivElement>(null);
  const handlers = useRef<SceneHandlers>(IGNORE);
  const [world, setWorld] = useState<VillageWorld | null>(null);
  const [ready, setReady] = useState(false);

  useEffect((): (() => void) | undefined => {
    const host = hostRef.current;
    if (!host) return undefined;
    const created = createVillageWorld(host, {
      onReady: (): void => setReady(true),
      onMainTap: (): void => handlers.current.onMainTap(),
      onMainMove: (): void => handlers.current.onMainMove(),
      onPieceTap: (letterId): void => handlers.current.onPieceTap(letterId),
      onSelect: (selection): void => handlers.current.onSelect(selection),
      onChange: (): void => handlers.current.onChange(),
    });
    setWorld(created);
    return (): void => {
      created.dispose();
      setWorld(null);
      setReady(false);
    };
  }, []);

  const setHandlers = useCallback((next: SceneHandlers): void => {
    handlers.current = next;
  }, []);

  return { hostRef, world, ready, setHandlers };
};

export const toSceneLetters = (village: Village): SceneLetter[] =>
  village.pieces.map(({ letterId, kind, look, size, placement }) => ({
    id: letterId,
    kind,
    look,
    size,
    placement,
  }));
