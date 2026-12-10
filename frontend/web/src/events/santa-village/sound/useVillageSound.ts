import { useCallback, useEffect, useRef, useState } from 'react';
import { keepCarolOn, readCarolOn } from './carolPreference';
import {
  createVillageSound,
  type SoundEffect,
  type VillageSound,
} from './villageSound';

export interface VillageSoundHandle {
  readonly carolOn: boolean;
  readonly toggleCarol: () => void;
  readonly play: (effect: SoundEffect) => void;
}

export const useVillageSound = (): VillageSoundHandle => {
  const sound = useRef<VillageSound | null>(null);
  const [carolOn, setCarolOn] = useState(readCarolOn);
  // 손길 핸들러가 다시 만들어지지 않고도 지금 값을 읽게 한다.
  const carolRef = useRef(carolOn);

  useEffect((): (() => void) => {
    const created = createVillageSound();
    sound.current = created;
    return (): void => {
      created.dispose();
      sound.current = null;
    };
  }, []);

  // 기억된 켜짐은 들어오자마자 틀 수 없다. 브라우저는 사용자가 누른 뒤에만 소리를 낸다.
  useEffect((): (() => void) | undefined => {
    if (!carolRef.current) return undefined;
    const start = (): void => {
      if (carolRef.current) sound.current?.setCarol(true);
      stop();
    };
    const stop = (): void => {
      window.removeEventListener('pointerup', start, true);
      window.removeEventListener('keydown', start, true);
    };
    window.addEventListener('pointerup', start, true);
    window.addEventListener('keydown', start, true);
    return stop;
  }, []);

  const toggleCarol = useCallback((): void => {
    const next = !carolRef.current;
    carolRef.current = next;
    setCarolOn(next);
    keepCarolOn(next);
    sound.current?.setCarol(next);
  }, []);

  const play = useCallback((effect: SoundEffect): void => {
    sound.current?.play(effect);
  }, []);

  return { carolOn, toggleCarol, play };
};
