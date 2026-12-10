import { describe, expect, it } from '@jest/globals';
import { createVillageSound } from './villageSound';

describe('Web Audio가 없는 브라우저의 마을 소리', () => {
  it('효과음과 캐롤 요청을 조용히 넘기고 여러 번 정리해도 멈추지 않는다', () => {
    expect(typeof AudioContext).toBe('undefined');
    const sound = createVillageSound();
    expect((): void => {
      sound.play('place');
      sound.setCarol(true);
      sound.setCarol(false);
      sound.dispose();
      sound.dispose();
      sound.play('sent');
    }).not.toThrow();
  });
});
