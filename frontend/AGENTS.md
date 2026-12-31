# Frontend agent instructions

## Project context

이 파일은 `frontend/` 전체에 적용한다. 현재 구현된 애플리케이션은
`frontend/web`이다.

프론트엔드의 브랜치, 커밋, 실행 규칙과 프로젝트 설명은
[`web/README.md`](web/README.md)를 따른다.

규칙은 이 문서와 `pnpm lint`가 전부다. `web/docs/adr/`은 결정의 배경을 적은 기록이며,
작업할 때는 읽지 않는다. 이 문서의 규칙을 바꾸려 할 때만 읽는다.

## Decision boundaries

다음 변경은 사용자 요청이나 이 문서에 명시적인 근거가 없는 한, 기존
코드만 보고 새로운 방식을 임의로 도입하지 않는다.

- 새로운 외부 라이브러리 또는 workspace 의존성 추가
- 기존 아키텍처의 의존 방향 변경
- 인증 또는 보안 흐름 변경
- `shared/`에 새로운 전역 추상화 또는 공용 패턴 도입
- 이 문서의 규칙과 다른 구현 방식 도입

근거를 찾을 수 없다면 결정과 이유를 작업 보고에 남기고 진행한다.

아래 코드는 서비스 화면과 같은 기준으로 관리하지 않는다. 다른 코드를 구현할 때
아래 코드를 따라야 할 기존 패턴의 근거로 삼지 않는다. 같은 패턴이 아래 위치에만
있으면 새로운 방식으로 보고, 결정과 이유를 작업 보고에 남기고 진행한다.

- `web/src/pages/landing/`: 랜딩 화면
- `web/src/pages/admin/`: 관리자 화면
- `web/src/mocks/`: 개발 서버와 E2E에서만 켜는 MSW 목 서버
- `web/src/events/`: 이벤트 화면
- 실험이 끝나면 지울 PostHog 실험 코드. 예: `web/src/posthog/searchEntryExperiment.ts`,
  `web/src/pages/feed/guest-trial/useGuestTrialExperiment.tsx`

다음을 새로 쓰기 전에 대안과 트레이드오프를 검토하고, 결정과 이유를 작업 보고에
남기고 진행한다.
상태 없이 계산할 수 있는지, CSS만으로 풀 수 있는지를 먼저 검토한다.

- `useState`, `useEffect`, 커스텀 Hook 등 상태와 부수 효과
- `ResizeObserver`, 이벤트 리스너, 타이머 등 브라우저 내장 API

## Existing building blocks

새로 만들기 전에 아래에 이미 있는지 확인한다. 같은 일을 하는 코드를 다시 만들지 않는다.

| 필요한 것 | 쓸 것 |
| --- | --- |
| 요청 상태 | `ApiRequest<T>` (`web/src/shared/api.ts`) |
| 실패 응답 | `isProblemDetails`로 검증한 뒤 `RequestError` (`web/src/shared/api.ts`) |
| 에러 문구 | `ERROR_MESSAGES` (`web/src/shared/errorMessage.ts`) |
| 앱 안에서 열렸는지 확인 | `isNativeApp` (`web/src/shared/bridge.ts`) |
| 토스트, 모달, 바텀시트 | `ToastContext`, `Modal`, `ConfirmModal`, `BottomSheet` (`web/src/shared/`) |
| 로딩 표시, 당겨서 새로고침 | `LoadingSpinner`, `PullToRefresh` (`web/src/shared/`) |
| 오늘 날짜, 일기 날짜 표시, 객체 확인 | `getToday`, `formatDiaryDate`, `isRecord` (`web/src/shared/utils.ts`) |

## Lint

- `web/eslint-suppressions.json`은 규칙을 넣기 전부터 있던 위반의 목록이다. 새 위반을 이
  파일에 추가하지 않는다. 기존 위반을 고쳤으면 `pnpm lint --prune-suppressions`로 목록에서 지운다.

## Tooling and validation

- Node.js 24를 사용한다. 의존성은 `frontend/`에서 `pnpm install`로 설치한다.
- Web 변경을 완료하기 전에 `frontend/web`에서 `pnpm typecheck`, `pnpm lint`,
  `pnpm format:check`, `pnpm test`를 실행한다. `pnpm build`만으로 타입 검사가 실행된다고
  간주하지 않는다.
- Playwright E2E는 `pnpm test:e2e:affected`로 실행한다. 바뀐 파일이 영향을 주는 스펙만 골라
  실행하고, 전체가 영향받으면 실행하지 않고 이유를 알려 준다.
- 전체 E2E와 배포용 빌드는 PR CI가 `pnpm check`로 실행한다. E2E에 필요한 Chromium
  설치와 MSW 설정은 [`web/README.md`](web/README.md)를 따른다. `frontend/package.json`에는
  통합 검사 스크립트가 없으므로 루트에서 검사 명령을 추측하지 않는다.

## Code placement and components

- 특정 페이지에서만 쓰는 UI, Hook, 상태, API 코드는
  `web/src/pages/<page>/`에 함께 둔다.
- 특정 페이지에 결합되지 않은 도메인 타입, API, 비즈니스 로직은
  `web/src/domain/<domain>/`에 둔다.
- UI나 유틸을 `web/src/shared/`로 옮기기 전에 여러 페이지에서 같은 책임으로
  사용되는지 확인한다.
- 화면이 시각적으로 나뉜다는 이유만으로 컴포넌트를 분리하거나 공통화하지
  않는다. 부모가 몰라도 되는 상태, 이벤트, Loading/Error UX 등의 독립적인
  책임이 있을 때 분리한다. 공통화는 다른 페이지에서 2회 또는 같은 페이지에서
  3회 반복될 때 검토하되, 같은 이유로 변경되는지를 우선한다.
- 컴포넌트 분리·공통화, Hook·Context 도입 등 구조를 바꾸기 전에 다음을 확인한다.
  - 지금 해결하려는 구체적인 문제가 무엇이며, 이 구조가 없으면 무엇이 어려워지는가?
  - 추출한 Hook이나 컴포넌트가 하나의 책임만 갖는가? 데이터 조회, 검증, 모달 상태, 변경
    요청, 라우팅, 포맷팅을 한곳에 섞지 않는다.
  - 이름만으로 역할과 사용 기준을 알 수 있는가? 여러 파일을 열어야 의도를 알 수 있는
    범용 이름을 피한다.
- 같은 이유로 변경되는 코드는 가까이 두고, 컴포넌트가 API 응답 구조나 저장 방식까지
  알지 않게 한다. 현재 요구사항에 필요한 범위만 변경한다.
- 구현 후에는 어떤 경계를 선택했고 왜 그런지를 1~3문장으로 설명한다.

## Styling

- 스타일을 추가하거나 공통 컴포넌트로 옮기기 전에 `web/src/styles/reset.css`와
  `global.css`의 로딩 여부와 적용 범위를 확인한다. 대상 요소에 이미 적용되는
  값은 중복 선언하지 않고, 덮어쓰기가 필요한 경우에만 명시한다.
- 컴포넌트와 해당 스타일을 같은 `.tsx` 파일에 둔다.

## TypeScript

- 상태마다 필요한 데이터가 다르면 판별 유니온으로 표현하고, 상태에 종속된
  필드를 하나의 객체에 선택적 속성으로 나열하지 않는다.
- 허용된 값이 정해진 역할·상태·월 등은 `string`·`number` 대신 리터럴
  유니온으로 제한한다.
- 같은 의미의 타입과 라이브러리 제공 타입은 재사용한다. 일부 속성이나 함수
  시그니처는 `Pick`, `Parameters`, `typeof` 등으로 추출한다.
- 한 매개변수가 다른 매개변수의 타입이나 전달 필요 여부를 결정하면 제네릭,
  매핑 타입 또는 튜플로 관계를 표현해 잘못된 인자 조합을 막는다.
- JSX 인라인 이벤트의 매개변수는 추론을 사용하고, 분리한 DOM 핸들러에는 대상 요소가
  포함된 React 이벤트 타입을 지정한다. DOM 이벤트가 필요 없는 콜백에는
  `() => void`, `(value: T) => void`처럼 필요한 값만 전달한다.
- 읽기 전용 속성은 `readonly`, 상수 객체·배열은 `as const`, 읽기 전용 배열
  인자는 `readonly T[]` 또는 `ReadonlyArray<T>`로 표현한다.
- 타입 가드가 필드·중첩 구조·리터럴을 실제로 확인하는지 검토하고 잘못된
  입력을 거부하는지 테스트한다.
- 타입 가드 통과 후 내부 전달에서는 동일한 구조 검증을 반복하지 않는다.
  구조 검사와 날짜·개수·길이 등 도메인 검증의 차이를 구분한다.

## API and authentication boundaries

- `response.json()`, 브라우저 저장소, `catch`로 받은 에러 등 외부 경계의 값은 `unknown`으로
  받고, 직접 작성한 타입 가드나 `instanceof`로 필수 필드, 중첩 구조와 허용 리터럴을
  검증한 뒤 사용한다.
- Access Token은 메모리에만 두고 `localStorage`, `sessionStorage` 또는 쿠키에
  영속화하지 않는다. Refresh Token을 JavaScript에서 읽거나 저장하지 않는다.
- 인증 흐름을 수정할 때 기존 Single-Flight 갱신, 원 요청 최대 1회 재시도,
  중복 세션 만료 처리 방지를 보존한다. Refresh/logout처럼 쿠키를 사용하는 상태
  변경 요청에는 발급받은 CSRF Token을 `X-XSRF-TOKEN` 헤더로 보낸다.

## Tests

- 테스트는 대상 코드 옆에 `*.test.ts` 또는 `*.test.tsx`로 둔다.
- 테스트는 렌더링 → 입력 → 제출 → 오류 → 재시도 → 성공처럼 실제 사용자 흐름을 우선한다.
- Jest 테스트에서 API 동작이 필요하면 `jest.mock`으로 API 모듈을 대체한다.
  개발 서버와 Playwright E2E에서는 실제 서버 대신 `web/src/mocks/`의 MSW
  Handler와 `x-msw-scenario` 시나리오를 사용한다.
- Playwright E2E는 PR CI에 포함되지 않는다. 핵심 흐름을 바꾸면 `pnpm test:e2e`로
  로컬에서 실행한다.
