import { afterEach, describe, expect, it, jest } from '@jest/globals';
import type { PatchNote } from '../domain/patch-notes/patchNotes';
import { PATCH_NOTE_SEEN_VERSION_LOCAL_STORAGE_KEY } from './constants';
import { findUnseenPatchNote, markPatchNoteSeen } from './patchNoteNotice';

const NOTES: readonly PatchNote[] = [
  { version: '2.10.0', items: [{ title: '검색', description: '검색' }] },
  { version: '2.11.0', items: [{ title: '소식', description: '소식' }] },
];

afterEach(() => {
  localStorage.clear();
  jest.restoreAllMocks();
});

describe('findUnseenPatchNote 테스트', () => {
  it('본 기록이 없으면 최신 소식을 보여준다', () => {
    expect(findUnseenPatchNote('2.11.0', NOTES)?.version).toBe('2.11.0');
  });

  it('저장된 값이 버전 형식이 아니면 본 기록이 없는 것으로 본다', () => {
    localStorage.setItem(PATCH_NOTE_SEEN_VERSION_LOCAL_STORAGE_KEY, 'broken');
    expect(findUnseenPatchNote('2.11.0', NOTES)?.version).toBe('2.11.0');
  });

  it('이전 버전까지만 봤으면 최신 소식을 보여준다', () => {
    markPatchNoteSeen('2.10.0');
    expect(findUnseenPatchNote('2.11.0', NOTES)?.version).toBe('2.11.0');
  });

  it('최신 소식을 이미 봤으면 보여주지 않는다', () => {
    markPatchNoteSeen('2.11.0');
    expect(findUnseenPatchNote('2.11.0', NOTES)).toBeNull();
  });

  it('소식이 없는 버전에서는 아직 보지 않은 직전 소식을 보여준다', () => {
    markPatchNoteSeen('2.10.0');
    expect(findUnseenPatchNote('2.11.1', NOTES)?.version).toBe('2.11.0');
  });

  it('소식이 없는 버전에서 직전 소식을 봤으면 보여주지 않는다', () => {
    markPatchNoteSeen('2.11.0');
    expect(findUnseenPatchNote('2.11.1', NOTES)).toBeNull();
  });

  it('현재 버전보다 새 버전의 소식은 보여주지 않는다', () => {
    expect(findUnseenPatchNote('2.9.0', NOTES)).toBeNull();
  });

  it('저장소를 읽을 수 없으면 보여주지 않는다', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(findUnseenPatchNote('2.11.0', NOTES)).toBeNull();
  });
});

describe('markPatchNoteSeen 테스트', () => {
  it('현재 앱 버전을 본 기록으로 남긴다', () => {
    expect(markPatchNoteSeen('2.11.0')).toBe(true);
    expect(
      localStorage.getItem(PATCH_NOTE_SEEN_VERSION_LOCAL_STORAGE_KEY),
    ).toBe('2.11.0');
  });

  it('저장소에 쓸 수 없으면 false를 반환한다', () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(markPatchNoteSeen('2.11.0')).toBe(false);
  });
});
