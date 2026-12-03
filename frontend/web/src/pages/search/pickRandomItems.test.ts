import { describe, expect, it } from '@jest/globals';
import { pickRandomItems } from './pickRandomItems';

describe('pickRandomItems', (): void => {
  const items = ['a', 'b', 'c', 'd', 'e'] as const;

  it('목록에서 겹치지 않게 count개를 뽑는다', (): void => {
    const picked = pickRandomItems(items, 3);

    expect(picked).toHaveLength(3);
    expect(new Set(picked).size).toBe(3);
    picked.forEach((item): void => {
      expect(items).toContain(item);
    });
  });

  it('같은 난수열이면 같은 결과를 뽑는다', (): void => {
    const random = (): number => 0;

    expect(pickRandomItems(items, 3, random)).toEqual(
      pickRandomItems(items, 3, random),
    );
  });

  it('원본 목록을 바꾸지 않는다', (): void => {
    const original = ['a', 'b', 'c'];

    pickRandomItems(original, 2);

    expect(original).toEqual(['a', 'b', 'c']);
  });

  it('목록보다 많이 뽑으면 목록 전체를 돌려준다', (): void => {
    expect(pickRandomItems(items, 10)).toHaveLength(items.length);
  });
});
