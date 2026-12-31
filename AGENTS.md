# 하루들 작업 컨텍스트

백엔드 작업 전에는 `backend/AGENTS.md`를, 프론트엔드 작업 전에는 `frontend/AGENTS.md`를 먼저 읽는다.

## 작업별 참고 자료

| 작업 | 확인 위치 |
| --- | --- |
| 백엔드 코드와 테스트 | [실행 명령과 테스트 주의사항](backend/AGENTS.md), [API 명세](backend/docs/명세/) |
| 프론트엔드 코드 | [frontend/AGENTS.md](frontend/AGENTS.md) |
| 일기 원문과 외부 전송 | [암호화와 키 교체](backend/docs/diary-source-text-encryption.md), [약관과 동의](<backend/docs/adr/약관과 동의/>) |
| 이미지 생성과 저장 | [생성 작업 설정](deploy/README.md#이미지-생성-작업-처리기-설정), [저장소 분리](docs/image-storage-isolation.md) |
| 부하 테스트 | [중단 후 재시작 전 정리](backend/load-test/README.md#dev-백엔드를-재시작해야-할-때) |
| 서버 접속 | [Session Manager 접속과 대상 확인](deploy/server-access.md) |
| 배포와 운영 | [배포 안내](deploy/README.md), [백엔드 릴리스](backend/docs/releases.md), [모니터링](deploy/monitoring/README.md), [운영 기록](deploy/operations-history.md) |
| 프록시·HTTPS·OAuth 경로 | [Host Nginx 예시](deploy/nginx/harudle.conf.example), [Frontend Nginx](frontend/nginx/default.conf) |

dev와 prod 모두 Spring 프로필이 `prod`다. 서버 작업 전에는 `DEPLOY_ENV`와 배포 그룹으로 환경을 구분한다.
DB 주소는 배포 환경과 별도로 설정하므로 데이터 변경 전에는 실제 연결 대상을 확인한다.
비밀번호, 개인 키, 인증 파일 내용은 저장소나 로그에 남기지 않는다.

## 런타임 구성

```mermaid
flowchart TB
    browser["사용자 브라우저<br/>harudle.com / www.harudle.com / dev.harudle.com"]

    subgraph ec2["EC2 · Amazon Linux 2023 ARM64 · ap-northeast-2"]
        host["Host Nginx + Certbot<br/>80 / 443 · HTTPS 종료"]

        subgraph docker["Docker Compose · harudle · app bridge network"]
            frontend["Frontend Nginx · 80<br/>React 정적 파일 제공"]
            backend["Backend API"]
        end

        host -->|"127.0.0.1:3000 → 80 (기본값)"| frontend
        frontend -->|"API / OAuth · backend:8080"| backend
    end

    s3[("S3")]
    browser -->|"HTTPS"| host
    backend -->|"이미지 저장·조회 / Presigned URL 발급"| s3
    browser -->|"Presigned GET · 이미지 직접 조회"| s3
```

- Frontend Nginx는 `/api/**`, `/oauth2/**`, `/login/oauth2/**`를
  `backend:8080`으로 전달한다. `/scalar`, `/v3/api-docs`도 프록시 경로에 포함되며,
  API 문서의 활성화 여부는 백엔드 설정으로 결정한다.
- TLS는 호스트에서 종료된다. 인증·리다이렉트 변경 시 두 Nginx와 백엔드의
  전달 헤더 설정을 함께 확인한다.
- 백엔드는 DB에 저장한 S3 Object Key로 Presigned GET URL을 발급하고,
  브라우저가 S3에서 직접 이미지를 가져온다. 기본 URL 유효 시간은 `15m`이며
  `S3_ACCESS_URL_TTL`로 설정한다. 브라우저의 이미지 fetch에는 S3 CORS 설정이 필요하다.
- 피드 `shareUrl`의 `/feeds/{feedId}` 형식은 유지한다. Nginx가 알려진 공유 수집기만 공개 OG HTML로 연결한다.
  고정 JPEG는 매 요청 익명 공개 여부를 검사한다. CDN과 배포 조건은 [피드 공유 미리보기](backend/docs/feed-open-graph.md)를 따른다.

| 구성 | 연결·설정 | 자원·역할 |
| --- | --- | --- |
| Frontend | `127.0.0.1:${APP_PORT:-3000} → 80` | Nginx + React, 메모리 `192m` |

## 배포 구성

EC2에서는 Gradle·Node 빌드를 수행하지 않는다. 네이티브 의존성과 베이스 이미지를
바꿀 때는 최종 이미지의 `linux/arm64` 호환성을 확인한다.

현재 작업 트리에는 PR 검증용 `.github/workflows/test.yml`과 배포 확인 후 수동으로
실행하는 `.github/workflows/frontend-release.yml`, `.github/workflows/backend-release.yml`이 정의되어 있다.
`develop-frontend → dev` PR에서는 `.github/workflows/frontend-release-guard.yml`이 운영(main)에 없는
웹 변경의 버전과 CHANGELOG를 검사한다. 관찰 기간이라 아직 필수 체크가 아니며 기준은 `frontend/web/docs/releases.md`를 따른다.

프론트엔드 PR CI는 타입 검사, 린트, 형식 검사, 테스트, Playwright E2E와 배포용 빌드를 실행한다.
E2E 전에 Chromium과 시스템 의존성을 설치하고 `USE_MSW=true`로 모의 API를 활성화한다.
E2E가 실패하면 스크린샷과 트레이스를 HTML 보고서에 남긴다. CI 실행 상세에서 `playwright-report`를 7일간 내려받을 수 있다.
CodeBuild는 프론트엔드 입력이 같으면 이전 이미지를 재사용하고, 다르면 새 이미지를
빌드한다. 배포 브랜치에 PR 없이 직접 변경을 넣으면 PR 검사를 거치지 않는다.

## 로그와 지표 수집

- 배포 Compose의 Backend·Frontend 로그는 Docker `awslogs` 드라이버로
  환경별 CloudWatch Logs 그룹에 전송한다. 루트 `compose.yaml`의 `json-file`과 구분한다.
- Frontend `/health`는 Nginx의 응답 여부를 확인한다. DB와 S3, Gemini의 실제 기능은
  각각의 기능 검증과 로그로 확인한다.
- API 완료 로그에 요청별 S3와 R2 확인 횟수, URL 서명 시간, 피드 데이터 조회 시간을 기록한다.
  프론트엔드 Nginx는 응답 추적 ID와 프록시 시간을 JSON으로 남긴다. 호스트 Nginx 예시에도
  같은 형식이 있지만 실제 HTTPS 설정에는 별도로 적용해야 한다. 필드 뜻과 CloudWatch 필터
  적용 순서는 [요청 지연 확인 절차](deploy/monitoring/request-latency.md)를 따른다.
