import '@testing-library/jest-dom/jest-globals';
import { jest } from '@jest/globals';

// jsdom에서 제공하지 않는 요소 스크롤 API를 테스트에서 호출할 수 있게 한다.
if (typeof HTMLElement !== 'undefined') {
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
    configurable: true,
    writable: true,
    value: jest.fn<HTMLElement['scrollTo']>(),
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value: jest.fn<HTMLElement['scrollIntoView']>(),
  });
}

// jsdom에서 제공하지 않는 크기 관찰 API를 테스트에서 만들 수 있게 한다. 크기 변화 알림은 보내지 않는다.
if (typeof ResizeObserver === 'undefined') {
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    writable: true,
    value: class {
      observe = jest.fn<ResizeObserver['observe']>();
      unobserve = jest.fn<ResizeObserver['unobserve']>();
      disconnect = jest.fn<ResizeObserver['disconnect']>();
    },
  });
}
