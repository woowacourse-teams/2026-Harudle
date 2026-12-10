import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { keepCarolOn, readCarolOn } from './carolPreference';

beforeEach((): void => {
  localStorage.clear();
});

afterEach((): void => {
  jest.restoreAllMocks();
});

describe('오르골 캐롤 기억', () => {
  it('처음 들어오면 꺼져 있다', () => {
    expect(readCarolOn()).toBe(false);
  });

  it('켜 두면 다음에도 켜져 있고, 끄면 다시 꺼진다', () => {
    keepCarolOn(true);
    expect(readCarolOn()).toBe(true);
    keepCarolOn(false);
    expect(readCarolOn()).toBe(false);
  });

  it('저장소를 쓸 수 없는 브라우저에서는 꺼진 채로 시작하고 멈추지 않는다', () => {
    keepCarolOn(true);
    const blocked = (): never => {
      throw new DOMException('막힘', 'SecurityError');
    };
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    expect(readCarolOn()).toBe(false);
    expect((): void => keepCarolOn(true)).not.toThrow();
  });
});
