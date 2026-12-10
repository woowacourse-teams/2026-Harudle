import { useCallback, useEffect, useRef, useState } from 'react';

const STATUS_MS = 3000;

export const useStatus = (): readonly [string, (text: string) => void] => {
  const [text, setText] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const say = useCallback((next: string): void => {
    if (timer.current) clearTimeout(timer.current);
    setText(next);
    timer.current = setTimeout((): void => setText(''), STATUS_MS);
  }, []);

  useEffect(
    (): (() => void) => (): void => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return [text, say];
};
