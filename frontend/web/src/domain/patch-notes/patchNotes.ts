export interface PatchNoteItem {
  readonly title: string;
  readonly description: string;
}

export interface PatchNote {
  readonly version: string;
  readonly items: readonly PatchNoteItem[];
}

// 사용자에게 알릴 변경만 적는다. 릴리스의 전체 변경은 CHANGELOG.md에 남긴다.
export const PATCH_NOTES: readonly PatchNote[] = [
  {
    version: '2.11.0',
    items: [
      {
        title: '프로필',
        description:
          '하단 설정 탭이 프로필로 바뀌고, 설정은 프로필 화면에서 열 수 있어요.',
      },
      {
        title: '팔로우',
        description:
          '다른 회원을 팔로우하고 팔로워와 팔로잉 목록을 볼 수 있어요.',
      },
      {
        title: '읽지 않은 알림 수',
        description:
          '종 아이콘에서 읽지 않은 알림이 몇 개인지 바로 볼 수 있어요.',
      },
    ],
  },
];

const APP_VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

export const isAppVersion = (value: unknown): value is string => {
  return typeof value === 'string' && APP_VERSION_PATTERN.test(value);
};

// '2.10.0'과 '2.9.0'은 문자열로 비교하면 순서가 뒤집히므로 숫자 단위로 비교한다.
export const compareAppVersion = (a: string, b: string): number => {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);

  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] - right[index];
  }
  return 0;
};

// 알릴 소식이 없는 버전에서는 그 이전의 가장 최근 소식을 고른다.
export const findLatestPatchNote = (
  appVersion: string,
  notes: readonly PatchNote[] = PATCH_NOTES,
): PatchNote | null => {
  let latest: PatchNote | null = null;
  for (const note of notes) {
    if (compareAppVersion(note.version, appVersion) > 0) continue;
    if (!latest || compareAppVersion(note.version, latest.version) > 0) {
      latest = note;
    }
  }
  return latest;
};
