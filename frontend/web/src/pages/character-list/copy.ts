export const CHARACTER_LIST_COPY = {
  title: '내 캐릭터',
  description: '등록한 캐릭터는 일기에 나오면 항상 같은 모습으로 그려져요.',
  back: '설정으로 돌아가기',
  add: '캐릭터 추가',
  limitReached: (max: number): string =>
    `캐릭터는 ${max}명까지 등록할 수 있어요.`,
  count: (count: number, max: number): string => `${count}/${max}`,
  emptyTitle: '아직 등록한 캐릭터가 없어요',
  emptyDescription: '주인공부터 등록하면 일기 속 내 모습이 늘 같아져요.',
  emptyAction: '주인공 등록하기',
  aliases: (aliases: readonly string[]): string => `별칭 ${aliases.join(', ')}`,
  noAppearance: '기본 모습으로 그려요',
  appearancePending: '외형 반영 준비 중',
  appearanceRejected: '외형은 그림에 반영되지 않아요',
  retry: '다시 불러오기',
} as const;
