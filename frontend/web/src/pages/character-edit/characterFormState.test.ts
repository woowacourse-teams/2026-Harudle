import { describe, expect, it } from '@jest/globals';
import {
  addAlias,
  createFormState,
  toCharacterInput,
  validateForm,
} from './characterFormState';

const LIMITS = { name: '민지', maxCount: 2, maxLength: 20 };

describe('캐릭터 입력 상태', (): void => {
  it('이름과 외형 설명의 앞뒤 공백을 지우고 빈 외형은 보내지 않는다', (): void => {
    const input = toCharacterInput({
      ...createFormState('FRIEND'),
      name: ' 민지 ',
      appearance: '  ',
    });

    expect(input).toEqual({
      role: 'FRIEND',
      name: '민지',
      aliases: [],
      appearance: null,
    });
    expect(
      toCharacterInput({
        ...createFormState('FRIEND'),
        name: '민지',
        appearance: ' 검은 단발 ',
      }).appearance,
    ).toBe('검은 단발');
  });

  it('이름이 없거나 구분자를 쓰면, 반려동물의 외형이 없으면 저장하지 않는다', (): void => {
    expect(validateForm(createFormState('FRIEND')).name).toBeDefined();
    expect(
      validateForm({ ...createFormState('FRIEND'), name: '민지|지우' }).name,
    ).toBeDefined();
    expect(
      validateForm({ ...createFormState('PET'), name: '콩이' }).appearance,
    ).toBeDefined();
    expect(
      validateForm({ ...createFormState('FRIEND'), name: '민지' }),
    ).toEqual({});
  });
});

describe('별칭 추가', (): void => {
  it('앞뒤 공백을 지우고 추가한다', (): void => {
    expect(addAlias([], ' 민지야 ', LIMITS)).toEqual({
      aliases: ['민지야'],
      error: null,
    });
  });

  it.each([
    ['이름과 같은 별칭', [], '민지'],
    ['이미 있는 별칭', ['민지야'], '민지야'],
    ['구분자를 쓴 별칭', [], '민지,지우'],
    ['개수를 넘는 별칭', ['a', 'b'], 'c'],
  ])('%s는 추가하지 않는다', (_, aliases, alias): void => {
    const result = addAlias(aliases, alias, LIMITS);

    expect(result.aliases).toEqual(aliases);
    expect(result.error).not.toBeNull();
  });

  it('이름이 이미 추가한 별칭과 같으면 별칭 오류를 돌려준다', (): void => {
    expect(
      validateForm({
        ...createFormState('FRIEND'),
        name: ' 민지야 ',
        aliases: ['민지야'],
      }),
    ).toEqual({ aliases: '이미 추가한 별칭이에요.' });
  });
});
