# 하루들 Web

하루의 기록을 네 컷 이미지로 만들어 주는 하루들 서비스의 웹 애플리케이션입니다.

## 빠르게 시작하기

### 요구 환경

- Node.js 24
- pnpm 11.20.0

### 실행

```bash
cd frontend
corepack enable
pnpm install
cd web
pnpm dev
```

개발 서버는 `http://localhost:5173`에서 실행됩니다. 개발 환경에서는 MSW가 자동으로 활성화되며, Mock이 없는 요청은 그대로 서버로 전달됩니다.

홈(`/`)은 첫 방문부터 로그인 없이 공개 피드를 제공합니다. 브랜드 소개와 로그인 없는 1회 네컷만화 체험은 `/landing`에서 제공합니다. 게스트 체험 결과 조회는 `/landing/result/:diaryId`를 사용합니다. 관련 UI와 체험 코드는 `src/pages/landing/`에 함께 둡니다.

### 인증 후 돌아오는 경로

로그인 결과는 `/auth/callback`에서 처리하고, 구글 재인증을 거친 탈퇴 결과는
`/withdrawal/callback?withdrawal=success` 또는 `?withdrawal=failed`에서 처리합니다.
탈퇴 성공 시 로그인 정보를 정리하고 홈으로 이동하며, 실패 시 설정 화면으로 돌아갑니다.
탈퇴 콜백에서는 로그인 토큰을 요청하지 않고, 세션 복원과 약관 검사 없이 결과를 처리합니다.
백엔드도 탈퇴 결과를 새 경로로 보내는 변경과 함께 반영해야 합니다.

### Mock API 설정

로컬 개발에서는 `.env`의 `USE_MSW` 값으로 MSW 사용 여부를 설정합니다.

```text
USE_MSW=true  # Mock API 사용
USE_MSW=false # 실제 API 사용
```

설정을 변경한 뒤 개발 서버를 다시 실행해야 합니다.

```bash
pnpm dev
```

명령을 실행할 때 일시적으로 값을 변경할 수도 있습니다.

```bash
USE_MSW=false pnpm dev
```

`USE_MSW`는 development 빌드에서만 적용되며, production 빌드에서는 MSW가 실행되지 않습니다.

## 기술 스택

| 구분      | 기술                             |
| --------- | -------------------------------- |
| UI        | React, TypeScript, React Router  |
| 스타일링  | Emotion                          |
| 빌드      | Webpack, Babel                   |
| 테스트    | Jest, React Testing Library, MSW |
| 코드 품질 | ESLint, Prettier                 |
| 모노레포  | pnpm Workspace                   |

## 코드 위치 정하기

```text
src/
├── pages/       # 특정 페이지에서만 사용하는 UI, Hook, 상태, API
├── shared/      # 여러 페이지에서 사용하는 UI와 범용 코드
├── styles/      # 전역 스타일과 디자인 토큰
├── mocks/       # MSW Handler
├── assets/      # 이미지와 아이콘
└── test/        # 공통 테스트 설정
```

- 페이지 전용 코드는 `pages/<페이지>/`에 함께 두고, 페이지 내부 폴더는 최대 1 depth까지만 사용합니다.
- 특정 페이지에 종속되지 않는 도메인 타입, API, 비즈니스 로직이 생기면 `domain/<도메인>/`을 만듭니다.
- `shared/`로 옮기기 전, 실제로 여러 페이지에서 같은 책임으로 사용되는지 확인합니다.

## 개발 규칙

### 컴포넌트

- 화면이 나뉘어 보인다는 이유만으로 분리하지 않습니다. 부모가 몰라도 되는 상태, 이벤트, Loading/Error UX 등의 독립적인 책임이 있을 때 분리합니다.
- 공통화는 다른 페이지에서 2회 또는 같은 페이지에서 3회 반복될 때 검토합니다. 횟수보다 **같은 이유로 변경되는지**를 우선합니다.

### 스타일

- Emotion의 `css` prop을 사용하고 컴포넌트와 스타일을 같은 `.tsx` 파일에 둡니다.
- 렌더링 흐름을 먼저 읽을 수 있도록 스타일 선언은 컴포넌트 아래에 둡니다.
- 여러 화면에서 공유하는 디자인 값은 `styles/theme.ts`의 토큰을 사용합니다.

### API

- `response.json()` 결과는 `unknown`으로 받고 타입 가드로 검증한 뒤 사용합니다.
- Problem Details 오류는 공통 `isProblemDetails`와 `RequestError`를 사용합니다.
- 인증이 필요한 요청은 `shared/auth.ts`의 `authFetch`를 사용합니다.

### 테스트

- 테스트 파일은 대상 코드 옆에 `*.test.ts` 또는 `*.test.tsx`로 작성합니다.
- Jest 테스트에서 API 동작이 필요하면 `jest.mock`으로 API 모듈을 대체합니다.
- 개발 서버와 Playwright E2E는 실제 서버 대신 `mocks/`의 MSW Handler를 사용합니다.
- Playwright E2E는 PR CI에 포함되지 않으므로 핵심 흐름을 바꾸면 `pnpm test:e2e`로 직접 실행합니다.

## 브랜치와 배포 흐름

```text
작업 브랜치(예시: feat/home-page, fix/oauth-error)
        ↓
develop-frontend
        ↓
dev
        ↓
stage ── CI/CD → dev.harudle.com
        ↓
main ── CI/CD → harudle.com
```

1. `develop-frontend`에서 `feat/<작업명>` 또는 `fix/<작업명>` 형식의 작업 브랜치를 생성합니다.
2. 작업이 끝나면 `develop-frontend`를 대상으로 PR을 올립니다.
3. QA가 필요한 변경을 `dev`에 병합한 뒤 `stage`에 반영하면 `dev.harudle.com`으로 자동 배포됩니다. `develop-frontend → dev` PR에서는 웹 버전과 CHANGELOG를 검사합니다([릴리스 가이드](./docs/releases.md#dev-반영-전-버전-검사)).
4. 개발 환경에서 QA를 마친 뒤 `stage`를 `main`에 병합하면 프로덕션 환경인 `harudle.com`으로 자동 배포됩니다.

## 릴리스

프론트엔드 버전 증가 기준과 Git 태그, GitHub Release 생성 절차는 [릴리스 가이드](./docs/releases.md), 버전별 변경은 [CHANGELOG](./CHANGELOG.md)에서 확인합니다.

## GitHub Actions 패키지 캐시

PR CI는 `actions/setup-node`의 `cache: pnpm`으로 내려받은 패키지를 저장하고 복원합니다.
매번 `pnpm install --frozen-lockfile`을 실행하며, 타입 검사, 린트와 테스트도 계속 실행합니다.
이 캐시에는 `node_modules`나 프론트 빌드 결과가 포함되지 않습니다.

`develop-frontend`에 패키지 목록, lockfile, pnpm 설정, 패치 또는 CI 설정 변경이 들어오면
별도 워크플로인 [frontend-cache.yml](../../.github/workflows/frontend-cache.yml)이 패키지를 설치하고 캐시를 저장합니다.
소스나 문서만 바뀌면 실행하지 않으며, 이 작업에서는 타입 검사, 린트, 테스트와 빌드를 실행하지 않습니다.
`dev`, `stage`, `main`에는 별도의 패키지 캐시 생성 작업을 추가하지 않습니다.

`develop-frontend` 대상의 다음 PR은 병합 대상 브랜치의 캐시를 가져올 수 있습니다.
PR CI와 같은 Node.js, pnpm 버전과 lockfile 경로를 사용합니다. lockfile이 달라지면 새 캐시를 만듭니다.
병합 후 캐시 생성 실행의 `Post Set up Node.js` 저장 로그를 확인하고, 다음 PR의
`Set up Node.js`에서 해당 캐시를 복원했는지 확인합니다. 캐시가 없어도 패키지를 내려받아 검증을 진행합니다.

## 커밋 메시지

[Angular 컨벤션 기반의 Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0-beta.4/)를 따릅니다.

```text
<type>(<scope>): <한글 요약>

<변경 이유와 추가 설명>
```

- 제목과 본문은 한글로 작성합니다.
- Scope는 `FE` 를 사용합니다.
- 가능하면 빈 줄 다음에 코드만으로 드러나지 않는 변경 이유와 주요 내용을 작성합니다.

주요 Type은 다음과 같습니다.

| Type       | 용도                          |
| ---------- | ----------------------------- |
| `feat`     | 기능 추가                     |
| `fix`      | 버그 수정                     |
| `refactor` | 동작 변경 없는 코드 구조 개선 |
| `test`     | 테스트 추가 또는 수정         |
| `docs`     | 문서 변경                     |
| `chore`    | 그 외 설정 및 유지보수        |

```text
feat(FE): 로그인 화면 구현

OAuth 로그인 진입점과 실패 시 오류 메시지를 추가한다.
```

## 명령어

| 명령어                 | 설명                                     |
| ---------------------- | ---------------------------------------- |
| `pnpm dev`             | 개발 서버 실행                           |
| `pnpm test`            | 테스트 실행                              |
| `pnpm test:watch`      | 테스트 Watch 모드 실행                   |
| `pnpm test:e2e`        | e2e 테스트 실행                          |
| `pnpm test:e2e:ui`     | e2e 테스트를 브라우저에서 실행           |
| `pnpm test:e2e:report` | e2e 테스트 보고서 열기                   |
| `pnpm build`           | 프로덕션 빌드                            |
| `pnpm check`           | 타입, 린트, 포맷, 테스트, E2E, 빌드 검사 |

PR을 올리기 전 `frontend/web`에서 Chromium을 설치하고 MSW를 켠 상태로 `pnpm check`를 실행합니다.

```bash
pnpm exec playwright install chromium
USE_MSW=true pnpm check
```

Playwright 테스트가 실패하면 `pnpm test:e2e:report`로 HTML 보고서를 엽니다.
실패한 테스트에서 브라우저가 열린 경우 스크린샷과 실행 기록(트레이스)을 확인할 수 있습니다.
GitHub Actions에서는 실패 위치가 실행 로그에 표시되고, 같은 보고서를 실행 상세의 **Artifacts**에서 `playwright-report`로 내려받을 수 있습니다. 보고서는 7일간 보관합니다.

결정의 배경과 세부 기준은 [ADR](./docs/adr/README.md)에서 확인할 수 있습니다.

화면 문구는 각 페이지의 `copy.ts`에서 수정합니다. 문구를 바꾸면 [UX 라이팅 가이드](./docs/ux-writing.md)도 함께 갱신합니다.
