const CAROL_KEY = 'harudle.santa-village-carol';

export const readCarolOn = (): boolean => {
  try {
    return localStorage.getItem(CAROL_KEY) === 'on';
  } catch {
    return false;
  }
};

export const keepCarolOn = (on: boolean): void => {
  try {
    if (on) localStorage.setItem(CAROL_KEY, 'on');
    else localStorage.removeItem(CAROL_KEY);
  } catch {
    // 사파리 비공개 창처럼 저장하지 못하면 다음에 들어올 때 꺼진 채로 시작한다.
  }
};
