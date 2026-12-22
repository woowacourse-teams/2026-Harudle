import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react';
import { PATCH_NOTES } from '../domain/patch-notes/patchNotes';
import { PATCH_NOTE_SEEN_VERSION_LOCAL_STORAGE_KEY } from './constants';
import PatchNoteModal from './PatchNoteModal';

jest.mock('../assets/images/favicon.png', () => 'favicon.png');

const latest = PATCH_NOTES[PATCH_NOTES.length - 1];

beforeEach(() => {
  Object.defineProperty(globalThis, '__APP_VERSION__', {
    configurable: true,
    value: latest.version,
  });
  // JSDOM에 없는 dialog API를 보완한다. 닫을 때는 브라우저처럼 close 이벤트를 보낸다.
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement): void {
        this.setAttribute('open', '');
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement): void {
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
      },
    },
  });
});

afterEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
});

describe('업데이트 소식 모달', () => {
  it('아직 보지 않은 소식을 열고, 확인하면 현재 버전을 기록한다', () => {
    render(<PatchNoteModal />);

    expect(
      screen.getByRole('dialog', { name: '하루들이 새로워졌어요' }),
    ).toHaveAttribute('open');
    expect(screen.getByText(`${latest.version} 업데이트`)).toBeInTheDocument();
    expect(screen.getByText(latest.items[0].title)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '확인했어요' }));

    expect(screen.getByRole('dialog', { hidden: true })).not.toHaveAttribute(
      'open',
    );
    expect(
      localStorage.getItem(PATCH_NOTE_SEEN_VERSION_LOCAL_STORAGE_KEY),
    ).toBe(latest.version);
  });

  it('배경을 눌러 닫아도 본 것으로 기록한다', () => {
    render(<PatchNoteModal />);

    fireEvent.click(screen.getByRole('dialog'));

    expect(
      localStorage.getItem(PATCH_NOTE_SEEN_VERSION_LOCAL_STORAGE_KEY),
    ).toBe(latest.version);
  });

  it('이미 본 버전이면 열지 않는다', () => {
    localStorage.setItem(
      PATCH_NOTE_SEEN_VERSION_LOCAL_STORAGE_KEY,
      latest.version,
    );

    render(<PatchNoteModal />);

    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
  });

  it('다른 창이 열려 있으면 열지 않고 기록도 남기지 않는다', () => {
    const other = document.createElement('dialog');
    other.setAttribute('open', '');
    document.body.append(other);

    render(<PatchNoteModal />);

    expect(
      document.querySelector('[aria-labelledby="patch-note-title"]'),
    ).not.toHaveAttribute('open');
    expect(
      localStorage.getItem(PATCH_NOTE_SEEN_VERSION_LOCAL_STORAGE_KEY),
    ).toBeNull();
  });
});
