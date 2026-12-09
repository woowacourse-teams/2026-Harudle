import { useCallback, useEffect, useRef, useState } from 'react';

const STATUS_MS = 3000;

// 마을 위에 잠깐 떠오르는 한 줄 안내. 새 안내가 오면 앞의 것을 바로 바꾼다.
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
