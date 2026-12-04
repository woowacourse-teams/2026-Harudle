export const AUTHENTICATED_STORAGE_STATE = {
  cookies: [],
  origins: [
    {
      origin: 'http://localhost:5173',
      localStorage: [
        {
          name: 'harudle.has-ever-logged-in',
          value: 'true',
        },
        {
          name: 'harudle.has-completed-oauth',
          value: 'true',
        },
        // 업데이트 소식 모달이 다른 화면 조작을 가리지 않도록 이미 본 것으로 둔다.
        {
          name: 'harudle:patch-note-seen-version',
          value: '999.0.0',
        },
      ],
    },
  ],
};
