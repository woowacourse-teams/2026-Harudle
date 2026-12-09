// E2E가 x-msw-scenario 헤더로 고르는 산타마을 상황이다.
export const SANTA_VILLAGE_SCENARIOS = {
  generationLimit: 'santa-village-generation-limit',
  sendBlocked: 'santa-village-send-blocked',
  // 첫 편지는 저장하지만 응답이 끊긴 것처럼 503을 돌려준다. 다시 보내면 200이 온다.
  sendLostOnce: 'santa-village-send-lost-once',
  photoUnavailable: 'santa-village-photo-unavailable',
} as const;
