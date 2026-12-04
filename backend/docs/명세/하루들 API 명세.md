# 하루들 API 명세

## 1. 문서 개요

이 문서는 사용자가 작성한 일기를 AI가 하나의 4컷 이미지로 생성하고, 결과를 히스토리에 저장·조회·공유하는
MVP의 HTTP API 명세입니다.

피드 게시·공개 목록/상세·삭제 및 개인 일기 연동의 추가 명세는 [피드 API 명세](<피드 API 명세.md>)를 참고합니다.

현재 버전은 다음 조건을 전제로 합니다.

- Kakao OAuth2 로그인 지원
- 생성 API는 일기와 대기 작업을 저장한 뒤 반환하며, 이미지는 서버의 작업 처리기가 생성
- 생성 접수 완료와 이미지 생성 완료를 구분하며, 프론트엔드 연결은 별도 작업
- 생성 ID로 상태를 조회하는 API를 제공하며 SQS는 사용하지 않음. 새 피드의 푸시 예약은 피드 명세의 Outbox 계약을 따름
- 하나의 일기당 하나의 4컷 이미지 생성
- 사용자당 KST 기준 하루 최대 3회 생성
- 동일한 일기 텍스트도 다시 생성할 수 있으며 각 요청은 일일 생성 횟수에 포함
- 완성 이미지는 S3에 저장하고 API는 접근 가능한 임시 URL 반환
- 오류 응답은 RFC 9457 Problem Details 형식 사용

## 2. 공통 규칙

### 2.1 Base URL

```text
/api/v1
```

OAuth2 인증 시작 및 콜백 경로는 Spring Security 기본 경로를 사용하므로 `/api/v1` 외부에 위치합니다.

### 2.2 인증

인증이 필요한 API는 서비스 Access Token을 사용합니다.

```http
Authorization: Bearer {accessToken}
```

- Access Token은 FE 메모리에 보관합니다.
- 원본 Refresh Token은 Secure, HttpOnly Cookie에 보관합니다.
- 서버는 Refresh Token의 해시만 저장합니다.
- OAuth Provider 토큰과 서비스 Access/Refresh Token은 구분합니다.
- 로그아웃은 만료되지 않은 Access Token을 요구하지 않으며 Refresh Token Cookie로 현재 세션을 식별합니다.
- Bearer 인증 API의 POST·PUT·PATCH·DELETE에는 CSRF Cookie/Header를 요구하지 않습니다. 기존에 보내던 CSRF 값이 있어도 Bearer 요청에는 영향을 주지 않습니다.
- 쿠키를 사용하는 `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, `POST /api/v1/guest/session`, `POST /api/v1/guest/diaries`는 `XSRF-TOKEN` Cookie와 같은 값의 `X-XSRF-TOKEN` Header가 필요합니다. Bearer Header를 함께 보내도 CSRF 검증을 생략하지 않습니다.
- 새 쿠키 기반 변경 API를 추가하면 `CookieApiCsrfProtectionMatcher`의 대상 경로에도 등록합니다. 이 경로 목록을 보안 필터와 OpenAPI가 함께 사용합니다.
- 소유권 확인과 `/api/v1/admin/**`의 ADMIN 권한 검증은 서버에서 수행합니다.

### 2.3 Content Type

정상 JSON 요청과 응답:

```http
Content-Type: application/json
```

오류 응답:

```http
Content-Type: application/problem+json
```

### 2.4 날짜와 시간

- 날짜는 `YYYY-MM-DD` 형식을 사용합니다.
- 시간은 타임존이 포함된 ISO-8601 형식을 사용합니다.
- 일일 생성 횟수는 `Asia/Seoul` 기준 요청 날짜로 계산합니다.
- `diaryDate`가 과거여도 사용량은 실제 API 요청 날짜에 차감됩니다.

### 2.5 생성 요청 멱등성

일기 생성 요청에는 클라이언트가 생성한 UUID를 전달합니다.

```http
Idempotency-Key: 7e5cc251-fdde-4cc0-a54e-2c8142750609
```

처리 규칙:

- 서버는 `v1\n{userId}\n{diaryDate}\n{sourceText}` UTF-8 바이트를 SHA-256으로 해시한 소문자 64자리 요청 지문을
  저장합니다.
- 멱등성 키는 사용량을 차감하기 전에 원자적으로 선점하거나 기존 기록을 조회합니다.
- 같은 키와 같은 요청이 `SUCCEEDED` 상태라면 AI를 재호출하지 않고 기존 결과를 반환합니다.
- 같은 키와 같은 요청이 `PENDING` 또는 유효한 `PROCESSING` 상태라면 `200`과 저장된 작업 상태를 반환합니다.
- 같은 키와 같은 요청이 `FAILED` 상태라면 AI를 재호출하거나 사용량을 다시 차감하지 않고 저장된 실패를 반환합니다.
- 같은 키를 다른 요청 본문에 사용하면 `409 IDEMPOTENCY_KEY_CONFLICT`를 반환합니다.
- 실패한 생성을 다시 시도하려면 새로운 `Idempotency-Key`를 사용해야 하며 새 요청은 일일 생성 횟수에 포함됩니다.
- 다른 키로 같은 일기 텍스트를 요청하는 것은 허용하며 일일 생성 횟수를 새로 차감합니다.
- 사용량은 새 멱등성 키를 선점한 요청에만 원자적으로 차감합니다.

`status`가 `PROCESSING`이고 `updated_at`이 현재 시각에서 서버 설정의 처리 제한 시간을 뺀 시각보다 이전이면 고아
작업으로 판단해 `FAILED`와 `GENERATION_INTERRUPTED`로 원자적으로 전환합니다. 이후 같은 키의 요청에는 저장된 실패를
반환합니다.

### 2.6 이미지 URL

- DB의 S3 Object Key는 외부에 노출하지 않습니다.
- 인증된 일기 조회 및 공개 피드 조회 시 만료 시간이 있는 Presigned URL을 반환합니다.
- 안정적인 공유 주소와 만료되는 실제 이미지 URL은 구분합니다.

## 3. API 목록

### 3.1 인증 및 사용자

회원 프로필, 작성자별 게시물과 팔로우 관계 API는 [회원 프로필과 팔로우 API 명세](<회원 프로필과 팔로우 API 명세.md>)를 따른다.

| Method | Endpoint | 인증 | 설명 |
| --- | --- | ---: | --- |
| `GET` | `/oauth2/authorization/kakao` | 불필요 | Kakao OAuth 로그인 시작 |
| `GET` | `/login/oauth2/code/kakao` | 불필요 | Kakao OAuth 콜백 |
| `GET` | `/oauth2/authorization/google` | 불필요 | Google 로그인 시작 |
| `GET` | `/login/oauth2/code/google` | 불필요 | Google 로그인 콜백 |
| `GET` | `/api/v1/auth/csrf` | 불필요 | Cookie 기반 요청에 사용할 CSRF Token 발급 |
| `POST` | `/api/v1/auth/refresh` | Refresh Token | Access Token 발급·재발급 |
| `POST` | `/api/v1/auth/logout` | 불필요 | Refresh Token Cookie를 이용한 현재 로그인 세션 종료 |
| `POST` | `/api/v1/guest/session` | 불필요 | 로그인 전 체험용 게스트 세션 발급 또는 재사용 |
| `GET` | `/api/v1/me` | 필요 | 내 프로필 조회 |
| `POST` | `/api/v1/me/withdrawal` | 필요 | 회원 탈퇴 시작 |
| `POST` | `/api/v1/public/apple/notifications` | 애플 서명 | 애플 계정 변경 알림 |
| `PATCH` | `/api/v1/me/profile` | 필요 | 닉네임과 프로필 이미지 통합 변경 |
| `PATCH` | `/api/v1/me/profile-image` | 필요 | 내 기본 프로필 이미지 변경 |
| `POST` | `/api/v1/me/profile-image` | 필요 | 내 개인 프로필 이미지 업로드 |

### 3.2 일기 및 생성

| Method | Endpoint | 인증 | 설명 |
| --- | --- | ---: | --- |
| `POST` | `/api/v1/diaries` | 필요 | 일기 작성 및 4컷 이미지 생성 접수 |
| `POST` | `/api/v1/guest/diaries` | 게스트 세션 | 로그인 전 1회 일기 작성 및 4컷 이미지 생성 접수 |
| `GET` | `/api/v1/guest/diaries/{diaryId}` | 게스트 세션 | 게스트 세션에 연결된 일기 생성 결과 조회 |
| `GET` | `/api/v1/diary-generations/{generationId}` | 필요 | 본인의 생성 작업 상태 조회 |
| `GET` | `/api/v1/guest/diary-generations/{generationId}` | 게스트 세션 | 현재 게스트 세션의 생성 작업 상태 조회 |
| `POST` | `/api/v1/guest/diary-claim` | 필요 + 게스트 세션 | 게스트 체험 일기를 가입한 회원에게 옮기기 |
| `GET` | `/api/v1/me/generation-usage` | 필요 | 오늘 생성 사용량 조회 |
| `GET` | `/api/v1/diaries` | 필요 | 연·월 기준 내 일기 조회 |
| `GET` | `/api/v1/diaries/{diaryId}` | 필요 | 일기·생성 결과 및 연결된 활성 피드 ID 상세 조회 |
| `DELETE` | `/api/v1/diaries/{diaryId}` | 필요 | 일기 삭제 |

### 3.3 피드 게시 및 공유

| Method | Endpoint | 인증 | 설명 |
| --- | --- | ---: | --- |
| `POST` | `/api/v1/feeds` | 필요 | 기존 일기의 만화를 카테고리에 공개 게시 |
| `GET` | `/api/v1/feeds` | 선택 | 최신순·인기순, 카테고리 필터와 커서로 공개 목록 조회 |
| `GET` | `/api/v1/feeds/{feedId}` | 선택 | 공개 피드 상세 조회 |
| `DELETE` | `/api/v1/feeds/{feedId}` | 필요 | 본인 피드 소프트 삭제 및 미발송 푸시 취소 |

### 3.4 카테고리

| Method | Endpoint | 인증 | 설명 |
| --- | --- | ---: | --- |
| `GET` | `/api/v1/categories` | 불필요 | 활성 카테고리 목록 |
| `GET` | `/api/v1/admin/categories` | ADMIN | 활성·비활성 전체 카테고리 목록 |
| `POST` | `/api/v1/admin/categories` | ADMIN | 카테고리 추가 |
| `PATCH` | `/api/v1/admin/categories/{categoryId}` | ADMIN | 카테고리 수정과 비활성화 |

두 목록 조회 API는 `sortOrder` 오름차순, 같은 순서에서는 `id` 오름차순으로 정렬한 JSON 배열을 반환한다.
`id`는 JSON 숫자이며, 항목이 없으면 `[]`를 반환한다.

```json
[
  { "id": 1, "name": "일상", "sortOrder": 0, "active": true },
  { "id": 2, "name": "우테코", "sortOrder": 1, "active": true }
]
```

관리자 목록은 비로그인 요청에 `401`, 일반 회원 요청에 `403`을 반환한다.

카테고리 추가 요청은 다음과 같다. 관리자 Bearer 인증이 필요하며 CSRF 토큰은 요구하지 않는다.

```json
{ "name": "여행", "sortOrder": 2 }
```

- 이름은 앞뒤 공백 제거와 NFC 정규화 후 1~20자이며 영문 대소문자는 구분한다.
- `sortOrder`는 0 이상의 정수다. 생략하면 활성과 비활성 전체 항목의 최대 순서에 1을 더한다. 항목이 없으면 0이다.
- 새 항목은 `active=true`로 저장하고 `201`과 생성된 Category 객체를 반환한다.
- 비활성 항목과도 이름이 중복되면 `409 CATEGORY_NAME_ALREADY_USED`, 잘못된 입력은 `400 VALIDATION_ERROR`다.

수정은 관리자 Bearer 인증으로 호출하며 CSRF 토큰을 요구하지 않는다.

```json
{ "name": "우테코 생활", "sortOrder": 2, "active": false }
```

- 보낸 항목만 수정하고 `200`과 수정된 Category 객체를 반환한다. 이름과 순서 검증은 생성과 같다.
- 빈 요청과 명시적인 `null`은 `400 VALIDATION_ERROR`, 없는 ID는 `404 CATEGORY_NOT_FOUND`, 이름 중복은 `409 CATEGORY_NAME_ALREADY_USED`다.
- 비활성화 후에도 기존 피드의 카테고리 조회는 유지되며 새 게시만 거부한다. `active=true`로 다시 활성화할 수 있다.
- 수정은 카테고리 행을 잠그고 같은 행의 게시 검증과 순서대로 처리한다. 삭제 API는 제공하지 않는다.

### 3.5 관리자 회원 목록과 통계

| Method | Endpoint | 인증 | 설명 |
| --- | --- | ---: | --- |
| `GET` | `/api/v1/admin/users` | ADMIN | 회원 검색, 정렬과 페이지 조회 |
| `GET` | `/api/v1/admin/users/{userId}` | ADMIN | 회원 상세와 최근 생성 이력 조회 |
| `GET` | `/api/v1/admin/stats` | ADMIN | 현재 회원 수와 오늘 가입 수 |

세 API는 비로그인 요청에 `401`, 일반 회원 요청에 `403`을 반환한다. 게스트 사용자는 목록과 통계에 포함하지 않는다.

회원 목록의 Query Parameter는 다음과 같다.

| 이름 | 기본값 | 설명 |
| --- | --- | --- |
| `query` | 빈 값 | 이름이나 닉네임의 일부(대소문자 무시) 또는 정확한 사용자 ID. 빈 값이면 전체 조회 |
| `sort` | `CREATED_AT` | `NAME`, `CREATED_AT`, `REMAINING_COUNT` 중 하나 |
| `direction` | `DESC` | `ASC` 또는 `DESC` |
| `page` | `0` | 0부터 시작하는 페이지 번호 |
| `size` | `20` | 1~100 |

- `sort`와 `direction`은 대문자 값만 허용한다. 알 수 없는 값은 `400 VALIDATION_ERROR`다.
- `NAME`은 실명을 DB 기본 정렬 규칙으로 정렬한다. `REMAINING_COUNT`는 한국 시간 오늘의 남은 생성 횟수로 정렬한다.
  오늘 사용량 기록이 없는 회원은 사용자별 일일 한도 전체를 남은 횟수로 계산한다.
- 정렬 값이 같으면 사용자 ID를 같은 방향으로 정렬한다.

```json
{
  "content": [
    {
      "id": "08d69a34-6d70-4d42-a158-671bc67733c9",
      "name": "김하루",
      "nickname": "SunnyHaru",
      "status": "ACTIVE",
      "createdAt": "2026-08-25T01:00:00Z",
      "lastLoginAt": "2026-08-25T01:00:10Z",
      "generationUsage": {
        "usageDate": "2026-08-25",
        "usedCount": 2,
        "limitCount": 3,
        "remainingCount": 1
      },
      "generatedDiaryCount": 12
    }
  ],
  "page": 0,
  "size": 20,
  "totalElements": 1,
  "totalPages": 1,
  "hasNext": false
}
```

- `nickname`은 공개 프로필을 배정하기 전이면 `null`이다.
- `generatedDiaryCount`는 생성에 성공한 일기 수다. 회원이 삭제한 일기도 포함하며 실패하거나 진행 중인 생성은 세지 않는다.

회원 상세 응답은 목록 항목의 `id`, `name`, `nickname`, `status`, `createdAt`, `lastLoginAt`, `generationUsage`와
최근 생성 이력 5건인 `recentGenerations`를 반환한다. `nickname`은 목록과 같이 공개 프로필을 배정하기 전이면 `null`이다.

통계 응답은 다음과 같다.

```json
{ "memberCount": 1520, "todaySignupCount": 7 }
```

- `memberCount`는 탈퇴하지 않은 회원 수다. 이용 정지 회원과 관리자도 포함한다.
- `todaySignupCount`는 `memberCount`에 포함되는 회원 중 한국 시간 오늘 0시 이후에 가입한 회원 수다.
  회원 탈퇴는 회원 행을 삭제하므로 오늘 가입한 뒤 탈퇴한 회원은 세지 않는다.

## 4. 인증 및 사용자 API

### 4.1 Kakao OAuth 로그인 시작

```http
GET /oauth2/authorization/kakao
```

사용자를 Kakao 인증 화면으로 리다이렉트합니다.

### 4.2 Kakao OAuth 콜백

```http
GET /login/oauth2/code/kakao?code={authorizationCode}&state={state}
```

Spring Security가 콜백을 처리합니다.

1. Kakao 사용자 식별자를 확인합니다.
2. 서비스 사용자와 OAuth 계정을 생성하거나 조회합니다.
3. Refresh Token을 Secure, HttpOnly Cookie로 설정합니다.
4. FE 로그인 완료 페이지로 리다이렉트합니다.
5. FE는 Access Token 발급 API를 호출합니다.

이메일만 같다는 이유로 서로 다른 OAuth 계정을 자동으로 병합하지 않습니다.

### 4.2.1 Google 로그인

```http
GET /oauth2/authorization/google
```

`openid`, `email`, `profile` 범위로 구글 인증 화면에 리다이렉트합니다. 구글은 다음 콜백으로 인증 결과를 전달합니다.

```http
GET /login/oauth2/code/google?code={authorizationCode}&state={state}
```

Spring Security가 인증 결과와 `state`를 검증한 뒤 기존 로그인 성공 처리기를 호출합니다.
회원은 `GOOGLE`과 구글 사용자 식별자 `sub`로 찾습니다. 카카오와 이메일이 같아도 계정은 합치지 않습니다.
신규 회원의 `name`에는 구글 이름을 저장하고, 이름이 없으면 자동 닉네임을 사용합니다. 공개 `nickname`은
자동 생성합니다. 소셜 이름은 최초 가입 때만 저장하고, 재로그인 때는 기존 이름을 유지합니다. Refresh Token Cookie 발급과 프론트엔드
리다이렉트는 위의 카카오 로그인과 같은 처리를 사용합니다.

### 4.2.2 회원 탈퇴

```http
POST /api/v1/me/withdrawal
Authorization: Bearer {하루들 Access Token}
```

하루들은 로그인 방식을 확인해 연결을 해제하고 회원 정보를 삭제합니다. 일기 생성이 대기 중이거나
진행 중이면 `409`를 반환합니다. 실패 시 프론트는 `실패했어요!`를 표시합니다.

카카오 회원은 연결 해제와 삭제가 끝나면 다음 결과를 반환합니다. 애플 회원도 삭제가 끝나면 같은 결과를
반환하되, 직접 연결 해제가 필요한 경우 `appleManualUnlinkRequired`가 `true`입니다.

```json
{"status": "COMPLETED", "authorizationUrl": null, "appleManualUnlinkRequired": false}
```

`appleManualUnlinkRequired`가 `true`이면 탈퇴는 완료된 상태입니다. 프론트는 사용자가 Apple 계정 설정의
`Apple로 로그인`에서 하루들을 직접 제거하도록 안내합니다. 자세한 순서는
[Apple 지원 안내](https://support.apple.com/ko-kr/guide/iphone/iph238921d37/ios)를 참고합니다.

애플 탈퇴 시 DB에 저장한 토큰을 클라이언트별로 사용해 연결 해제를 요청합니다. 일부 토큰을 사용할 수 없으면
사용 가능한 토큰은 해제하고 직접 해제를 안내합니다. 토큰 조회나 복호화에 실패하면 탈퇴를 중단합니다.

구글 회원은 탈퇴하기 전에 가입한 구글 계정으로 다시 인증해야 합니다.

```json
{"status": "AUTHENTICATION_REQUIRED", "authorizationUrl": "/oauth2/authorization/google?withdrawal={요청값}", "appleManualUnlinkRequired": false}
```

프론트는 탈퇴 시작 요청에서 세션 쿠키를 받아 응답의 경로로 브라우저를 이동합니다. 다른 출처에서 요청할 때는
쿠키를 주고받도록 `credentials: "include"`가 필요합니다. 구글 인증 이후에도 같은 세션 쿠키가 필요합니다.
서버는 구글 계정을 확인하고 연결을 해제한 뒤 회원 정보를 삭제합니다.
인증 취소나 DB 삭제 실패 시 회원 정보는 유지됩니다. 구글 연결 해제 후 DB 삭제에 실패했다면 같은 구글
계정으로 다시 인증하고 탈퇴를 재시도합니다.

처리 결과는 기존 프론트 복귀 주소에 `withdrawal=success` 또는 `withdrawal=failed`로 전달합니다.
프론트는 이 값을 일반 로그인 결과와 구분하고 실패 시 `실패했어요!`를 표시합니다.

애플에서 연결 해제 또는 애플 계정 삭제가 발생하면 아래 경로로 알림을 받습니다.

```http
POST /api/v1/public/apple/notifications
Content-Type: application/json
```

```json
{"payload": "{애플이 서명한 알림 JWT}"}
```

서버는 애플 서명과 발급자, 대상 앱과 알림 시각을 확인합니다. `consent-revoked`와 `account-deleted`는
일기 생성 중이어도 해당 애플 회원을 삭제합니다. 연결 해제가 발생한 시각보다 나중에 새로 가입한 회원은
삭제하지 않습니다. 가입 시각과 알림 시각을 구분할 수 없으면 자동 삭제를 건너뜁니다.
애플 Developer 설정에 이 공개 HTTPS 주소를 등록해야 알림을 받을 수 있습니다.

### 4.3 Access Token 발급·재발급

```http
POST /api/v1/auth/refresh
```

브라우저가 Refresh Token Cookie를 자동으로 전송합니다.

```http
HTTP/1.1 200 OK
Cache-Control: no-store
```

```json
{
  "accessToken": "eyJhbGciOi...",
  "tokenType": "Bearer",
  "expiresIn": 1800
}
```

### 4.4 로그아웃

```http
POST /api/v1/auth/logout
Cookie: refresh_token={refreshToken}
```

만료되지 않은 Access Token은 요구하지 않습니다. Refresh Token Cookie가 있으면 서버에 저장된 토큰 해시를 찾아 현재
세션을 폐기하고, Cookie는 설정할 때와 동일한 속성으로 삭제합니다. Cookie가 없거나 토큰이 만료·폐기·위조된 경우에도
Cookie를 삭제하고 동일하게 성공 처리합니다.

```http
HTTP/1.1 204 No Content
```

### 4.5 내 프로필 조회

```http
GET /api/v1/me
Authorization: Bearer {accessToken}
```

```http
HTTP/1.1 200 OK
```

```json
{
  "id": "08d69a34-6d70-4d42-a158-671bc67733c9",
  "name": "하루들",
  "nickname": "행복한 고양이",
  "profileImageUrl": "https://www.harudle.com/profile-images/v1/3.png",
  "profileImageUrlExpiresAt": null,
  "email": "harudle.official@gmail.com",
  "role": "USER",
  "oauthProviders": ["kakao"],
  "createdAt": "2026-08-06T10:30:00+09:00"
}
```

공개 프로필이 아직 배정되지 않은 기존 회원은 `nickname`, `profileImageUrl`, `profileImageUrlExpiresAt`이 `null`입니다.
기본 이미지 URL은 `PROFILE_IMAGE_BASE_URL` 설정과 이미지 번호로 구성하고 만료 시각은 `null`입니다.
개인 사진이 있으면 기본 이미지 대신 S3 서명 URL과 `profileImageUrlExpiresAt`을 반환합니다.
만료 시각은 `2026-10-21T00:15:00Z` 형식이며 기본 유효 시간은 15분입니다. `S3_ACCESS_URL_TTL` 설정을 따릅니다.
주소가 만료되면 해당 API를 다시 조회합니다. DB 저장 경로는 응답에 포함하지 않습니다.
주소 발급에 실패하면 `503 PROFILE_IMAGE_STORAGE_ERROR`를 반환하며 기존 사진은 유지합니다.

### 4.6 게스트 세션 발급

먼저 CSRF Token을 발급받습니다.

```http
GET /api/v1/auth/csrf
```

응답 본문의 Token을 `X-XSRF-TOKEN` Header에 넣고, CSRF Cookie가 함께 전송되도록 요청합니다.

```http
POST /api/v1/guest/session
Cookie: XSRF-TOKEN={csrfToken}
X-XSRF-TOKEN: {csrfToken}
```

- Access Token은 요구하지 않습니다.
- 유효한 `guest_session` Cookie가 있으면 기존 게스트 세션을 재사용합니다.
- Cookie가 없거나 저장된 세션과 일치하지 않거나 만료되었으면 새 게스트 세션을 발급합니다.
- 원문 게스트 Token은 HttpOnly Cookie로만 전달하고 DB에는 SHA-256 해시만 저장합니다.
- 운영 환경에서는 `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/api/v1/guest` 속성을 사용합니다.
- CSRF Header가 없거나 Cookie의 CSRF Token과 일치하지 않으면 `403 Forbidden`을 반환합니다.

```http
HTTP/1.1 204 No Content
Cache-Control: no-store
Set-Cookie: guest_session={guestToken}; Path=/api/v1/guest; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax
```

### 4.7 내 기본 프로필 이미지 변경

```http
PATCH /api/v1/me/profile-image
Authorization: Bearer {accessToken}
Content-Type: application/json
```

요청:

```json
{
  "imageCode": 7
}
```

- `imageCode`는 필수이며 1~10 사이의 정수입니다.
- 로그인한 사용자의 기본 이미지만 변경하며 닉네임은 유지합니다.
- Bearer 인증을 사용하므로 CSRF Cookie/Header는 요구하지 않습니다.
- 검증이나 저장에 실패하면 기존 프로필을 유지합니다.
- 개인 이미지 파일 업로드는 같은 경로의 `POST`를 사용합니다. 이 API는 기본 이미지 선택에 사용합니다.
- DB 변경이 확정된 뒤 해당 회원의 삭제 대기 작업을 정리합니다. 삭제 실패 시 기본 이미지 변경은 유지하고 다음 이미지 변경에서 재시도합니다.

성공 응답은 본문이 없습니다.

```http
HTTP/1.1 204 No Content
Cache-Control: no-store
```

저장 후 FE는 `GET /api/v1/me`로 새 `profileImageUrl`을 조회해 화면에 반영합니다.

| HTTP 상태 | 오류 코드 | 상황 |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | 이미지 번호 누락, `null` 또는 허용 범위 초과 |
| `401` | `UNAUTHORIZED` | Access Token 누락 또는 유효하지 않은 토큰 |
| `401` | `INVALID_CURRENT_USER` | 사용자가 없거나 탈퇴했거나 연결된 OAuth 계정이 없음 |
| `409` | `PUBLIC_PROFILE_NOT_ASSIGNED` | 공개 프로필이 아직 배정되지 않음 |

프로필 사진 변환은 백엔드 한 대당 1건만 실행합니다. 처리 중인 추가 업로드는 `503 PROFILE_IMAGE_CAPACITY_EXCEEDED`를 반환하므로 잠시 후 다시 시도합니다. 통합 프로필 변경 API에도 같은 제한을 적용합니다.

### 4.8 내 개인 프로필 이미지 업로드

```http
POST /api/v1/me/profile-image
Authorization: Bearer {accessToken}
Content-Type: multipart/form-data; boundary={boundary}
```

`image` 항목으로 파일 한 장을 전송합니다.

```shell
curl -X POST 'http://localhost:8080/api/v1/me/profile-image' \
  -H 'Authorization: Bearer {accessToken}' \
  -F 'image=@profile.png'
```

- 원본은 최대 5MiB(5 × 1024 × 1024바이트)의 JPEG 또는 PNG입니다. 실제 파일 내용으로 형식을 확인합니다.
- 빈 파일, 손상된 사진, 2500만 픽셀을 넘는 사진은 거절합니다.
- 가운데를 정사각형으로 자르고 최대 512 × 512픽셀의 WebP로 저장합니다. 작은 사진은 확대하지 않으며 회전 보정은 하지 않습니다.
- 닉네임과 기본 이미지 번호는 유지하고 개인 사진 경로만 변경합니다.
- Bearer 인증을 사용하며 CSRF Cookie/Header는 요구하지 않습니다.
- 변환과 S3 업로드는 DB 트랜잭션 밖에서 실행하고 회원 상태를 다시 확인한 뒤 DB 경로를 변경합니다.
- DB 저장 후 해당 회원의 삭제 대기 작업을 정리합니다. 삭제 실패 시 업로드는 성공으로 유지하고 다음 이미지 변경에서 재시도합니다.
- DB 저장 실패가 확정되면 새 파일을 정리합니다. 결과가 불명확하면 회원 잠금 조회로 현재 참조를 확인한 뒤 정리합니다.

성공 응답은 본문이 없습니다.

```http
HTTP/1.1 204 No Content
Cache-Control: no-store
```

| HTTP 상태 | 오류 코드 | 상황 |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | 파일 누락, 빈 파일, 손상된 사진 또는 픽셀 수 초과 |
| `401` | `UNAUTHORIZED` | Access Token 누락 또는 유효하지 않은 토큰 |
| `401` | `INVALID_CURRENT_USER` | 사용자가 없거나 탈퇴했거나 연결된 OAuth 계정이 없음 |
| `409` | `PUBLIC_PROFILE_NOT_ASSIGNED` | 공개 프로필이 아직 배정되지 않음 |
| `413` | `PAYLOAD_TOO_LARGE` | 원본 파일이 5MiB 초과 또는 공용 요청 크기 제한 초과 |
| `415` | `UNSUPPORTED_MEDIA_TYPE` | JPEG/PNG가 아니거나 요청이 multipart/form-data 형식이 아님 |
| `503` | `PROFILE_IMAGE_STORAGE_ERROR` | S3 저장 실패 또는 저장소 연결 비활성화 |
| `503` | `PROFILE_IMAGE_CAPACITY_EXCEEDED` | 사진 처리 중 추가 업로드 요청 |

저장 성공 후 `GET /api/v1/me`와 피드를 다시 조회하면 새 개인 사진이 반영됩니다.
내 정보의 `profileImageUrl`, 피드와 댓글의 `author.profileImageUrl`, 알림의 `actor.profileImageUrl`은 현재 사진을 사용합니다.
각 이미지 URL과 같은 객체에 `profileImageUrlExpiresAt`을 반환합니다. 개인 사진은 만료 시각이 있고 기본 이미지는 `null`입니다.
기존 글과 댓글도 다시 조회할 때 바뀐 사진을 표시합니다. 다른 사람이 열어둔 화면을 실시간으로 갱신하지는 않습니다.
탈퇴 회원의 댓글은 이미지 URL과 만료 시각이 모두 `null`이며, 알림의 탈퇴한 행위자는 기존처럼 `actor: null`입니다.

### 4.9 닉네임과 프로필 이미지 통합 변경

하나의 모달에서 저장할 때 사용하는 API입니다. 변경한 항목만 `multipart/form-data`로 보냅니다.
로그인 인증은 `Authorization: Bearer {accessToken}`을 사용하며 CSRF Cookie/Header는 필요하지 않습니다.

| 항목 | 보내는 값 | 생략하면 |
| --- | --- | --- |
| `nickname` | 기존 규칙에 맞는 1~10자 닉네임 | 현재 닉네임 유지 |
| `imageCode` | 기본 이미지 번호 1~10 | 파일도 없으면 현재 사진 유지 |
| `image` | 5MiB 이하 JPEG 또는 PNG 파일 한 장 | 번호도 없으면 현재 사진 유지 |

적어도 한 항목은 보내야 합니다. `imageCode`와 `image`를 동시에 보내거나 빈 닉네임을 보내면 거절합니다.
사진 제한과 변환 규칙은 개인 사진 업로드 API와 같습니다.

닉네임과 기본 이미지 변경 예시:

```shell
curl -X PATCH 'http://localhost:8080/api/v1/me/profile' \
  -H 'Authorization: Bearer {accessToken}' \
  -F 'nickname=새닉네임' \
  -F 'imageCode=7'
```

개인 사진으로 바꾸려면 `imageCode` 대신 `-F 'image=@profile.png'`를 보냅니다.
닉네임만 바꾸려면 사진 항목을, 사진만 바꾸려면 `nickname`을 생략합니다.

- 성공 응답은 본문 없는 `204 No Content`이며 `Cache-Control: no-store`를 반환합니다.
- 닉네임, 사진 정보, 닉네임 후보 사용 상태와 이전 파일의 삭제 작업은 한 DB 트랜잭션에서 확정합니다.
- 닉네임 중복이나 사진 DB 저장 실패 시 닉네임과 사진 정보를 모두 이전 상태로 유지합니다. 새로 업로드한 파일만 기존 정리 규칙에 따라 처리합니다.
- 사진 변환과 업로드는 DB 트랜잭션 밖에서 처리합니다. 업로드 실패 시 닉네임도 바뀌지 않습니다.
- 이전 사진 삭제만 실패하면 새 프로필은 유지하고 다음 이미지 변경에서 정리를 재시도합니다.
- 저장 성공 후 `GET /api/v1/me`를 다시 조회해 닉네임과 사진을 반영합니다. 재조회 실패는 이미 성공한 저장을 취소하지 않습니다.
- 기존 `/nickname`과 `/profile-image` API는 그대로 사용할 수 있습니다.

| HTTP 상태 | 오류 코드 | 상황 |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | 변경 항목 없음, 잘못된 닉네임이나 이미지 번호, 사진 두 종류 동시 전달, 잘못된 파일 |
| `401` | `UNAUTHORIZED` | Access Token 누락 또는 유효하지 않은 토큰 |
| `401` | `INVALID_CURRENT_USER` | 사용자가 없거나 탈퇴했거나 연결된 OAuth 계정이 없음 |
| `409` | `NICKNAME_ALREADY_IN_USE` | 다른 회원이 사용 중인 닉네임 |
| `409` | `PUBLIC_PROFILE_NOT_ASSIGNED` | 공개 프로필이 아직 배정되지 않음 |
| `413` | `PAYLOAD_TOO_LARGE` | 원본 파일이 5MiB 초과 또는 공용 요청 크기 제한 초과 |
| `415` | `UNSUPPORTED_MEDIA_TYPE` | JPEG/PNG가 아니거나 요청이 multipart/form-data 형식이 아님 |
| `503` | `PROFILE_IMAGE_STORAGE_ERROR` | S3 저장 실패 또는 저장소 연결 비활성화 |
| `503` | `PROFILE_IMAGE_CAPACITY_EXCEEDED` | 사진 처리 중 추가 업로드 요청 |

## 5. 일기 및 생성 API

### 5.1 일기 작성 및 4컷 생성

```http
POST /api/v1/diaries
Authorization: Bearer {accessToken}
Idempotency-Key: 7e5cc251-fdde-4cc0-a54e-2c8142750609
Content-Type: application/json
```

요청:

```json
{
  "diaryDate": "2026-08-06",
  "sourceText": "오늘 친구와 카페에 가서 오래 이야기했다."
}
```

검증 조건:

- `diaryDate`: 필수
- `sourceText`: 필수, 1~300자
- `Idempotency-Key`: 필수 UUID
- KST 기준 하루 최대 3회 생성

동작:

1. 요청 값과 Idempotency Key를 검증합니다.
2. 정의된 정규 표현으로 인증 사용자 ID, `diaryDate`, `sourceText`의 SHA-256 요청 지문을 계산합니다.
3. 접수 트랜잭션의 DB 잠금을 얻습니다. 같은 키가 있으면 요청 지문을 검사합니다. 같은 요청은 기존 상태와 결과 또는 저장된 오류를 반환합니다. 다른 요청은 `409`로 거절합니다.
4. 새 요청은 `PENDING`과 `PROCESSING`의 합이 `GENERATION_WORKER_CONCURRENCY`보다 적을 때만 일기와 작업을 저장합니다. 이미 상한에 도달했으면 `503 GENERATION_CAPACITY_EXCEEDED`로 거절합니다. 거절된 요청은 일기와 작업을 저장하지 않고 사용량도 차감하지 않습니다.
5. 새 키를 선점한 경우에만 일일 사용량 행을 원자적으로 생성 또는 증가시키고 생성 가능 횟수를 확인합니다.
6. 한도를 초과하면 전체 트랜잭션을 롤백하고 `429 DAILY_GENERATION_LIMIT_EXCEEDED`를 반환합니다.
7. DB 트랜잭션을 커밋합니다.
8. 이미지 생성을 기다리지 않고 일기 ID, 생성 ID, `PENDING` 상태와 사용량을 반환합니다.

작업 처리기는 별도로 대기 작업을 선점하고 `PROCESSING`으로 변경합니다. 선점 트랜잭션이 끝나면
스토리보드와 이미지를 생성하고 S3에 저장합니다. 마지막으로 같은 생성 기록에 성공 또는 실패를 저장합니다.

접수 상한은 현재 백엔드 한 대의 동시 실행 수와 같습니다. 선점 전 작업도 상한에 포함합니다.
회원과 게스트, 부하 테스트가 이 상한을 함께 사용합니다. 같은 요청의 재전송은 기존 작업으로 처리합니다.
기본 설정에서 저장한 지 120초 이상 지난 `PENDING` 작업은 자동 만료 대상입니다.
5초 간격으로 확인해 `FAILED`와 `GENERATION_PENDING_TIMEOUT` 오류를 저장합니다.
만료된 작업은 실행하지 않습니다. 실제 실패 저장 시점은 확인 간격과 DB 처리 시간에 따라 늦어질 수 있습니다.
이미 `PROCESSING`인 작업에는 이 대기 제한을 적용하지 않습니다.

일일 사용량 행은 PostgreSQL의 원자적 Upsert로 최초 행 생성과 증가를 함께 처리합니다. 최초 생성과 관리자 한도 변경이
동시에 실행될 때는 사용자 행 잠금으로 두 작업을 직렬화하며, 사용 횟수가 제한보다 작은 경우에만 증가합니다.

외부 AI API 호출 중에는 DB 트랜잭션이나 DB 커넥션을 점유하지 않습니다.

신규 접수 응답:

```http
HTTP/1.1 202 Accepted
Location: /api/v1/diaries/6b66acba-0136-4822-8a59-f355dd7c977d
```

```json
{
  "id": "6b66acba-0136-4822-8a59-f355dd7c977d",
  "diaryDate": "2026-08-06",
  "sourceText": "오늘 친구와 카페에 가서 오래 이야기했다.",
  "createdAt": "2026-08-06T20:10:23+09:00",
  "generation": {
    "id": "17ac16ef-c45a-40bb-92ea-aed37659ef1c",
    "status": "PENDING",
    "title": null,
    "imageUrl": null,
    "imageUrlExpiresAt": null,
    "completedAt": null
  },
  "usage": {
    "usageDate": "2026-08-06",
    "usedCount": 2,
    "limitCount": 3,
    "remainingCount": 1
  }
}
```

멱등 재요청으로 기존 결과를 반환하는 경우:

```http
HTTP/1.1 200 OK
```

현재 구현 범위:

- 신규 접수는 `202 Accepted`, 같은 요청의 기존 상태와 결과는 `200 OK`로 반환합니다.
- `202`는 작업을 접수했다는 뜻입니다. 응답의 `id`는 일기 ID, `generation.id`는 생성 작업 ID입니다.
- `Location`은 기존 일기 상세 조회 주소를 가리킵니다. 상태를 반복 조회할 때는 `generation.id`로 생성 상태 조회 API를 호출합니다.
- `PENDING`과 `PROCESSING`은 이미지 생성 완료를 뜻하지 않습니다. 이미지 URL과 완료 시간은 `null`입니다.
- 프론트엔드의 상태 조회와 모달 연결은 별도 작업입니다.

### 5.2 게스트 일기 작성 및 4컷 생성

게스트 세션을 먼저 발급한 뒤 요청합니다.

```http
POST /api/v1/guest/diaries
Cookie: guest_session={guestToken}; XSRF-TOKEN={csrfToken}
X-XSRF-TOKEN: {csrfToken}
Idempotency-Key: 7e5cc251-fdde-4cc0-a54e-2c8142750609
Content-Type: application/json
```

```json
{
  "diaryDate": "2026-08-20",
  "sourceText": "오늘 친구와 카페에 가서 오래 이야기했다."
}
```

동작:

1. 원문 게스트 Token을 SHA-256으로 해시해 게스트 세션을 쓰기 잠금으로 조회합니다.
2. 만료된 세션은 `401 GUEST_SESSION_EXPIRED`로 거절합니다.
3. 미사용 세션이면 공통 접수 상한을 확인하고 게스트 사용자 ID로 일기와 `PENDING` 생성 기록을 저장합니다. 상한에 도달했으면 `503 GENERATION_CAPACITY_EXCEEDED`로 거절하고 체험 횟수도 차감하지 않습니다.
4. 같은 트랜잭션에서 `guest_sessions.diary_id`와 `used_at`을 기록합니다.
5. 게스트 생성은 회원의 `daily_generation_usage`를 조회하거나 변경하지 않습니다.
6. 트랜잭션을 커밋한 뒤 이미지 생성을 기다리지 않고 접수 결과를 반환합니다. 이미지는 작업 처리기가 생성합니다.
7. 사용한 세션의 동일한 키와 동일한 요청은 기존 결과를 반환하고 다시 생성하지 않습니다.
8. 사용한 세션에서 새로운 키로 생성하면 `409 GUEST_TRIAL_ALREADY_USED`를 반환합니다.
9. 회원이 일기를 가져간 세션이면 같은 키와 같은 요청이어도 기존 결과를 반환하지 않고 `409 GUEST_TRIAL_ALREADY_USED`를 반환합니다.

게스트 사용권은 AI 호출 완료 시점이 아니라 일기 생성을 선점한 시점에 사용됩니다. 외부 생성이 실패하더라도 다른 키로 두
번째 일기를 만들 수 없으며, 동일한 키의 재요청은 저장된 실패 결과를 반환합니다.

신규 접수 응답:

```http
HTTP/1.1 202 Accepted
Location: /api/v1/guest/diaries/593363cb-1dc3-46bc-a858-5926f7601ca9
Cache-Control: no-store
```

```json
{
  "id": "593363cb-1dc3-46bc-a858-5926f7601ca9",
  "diaryDate": "2026-08-20",
  "sourceText": "오늘 친구와 카페에 가서 오래 이야기했다.",
  "createdAt": "2026-08-20T09:00:00+09:00",
  "generation": {
    "id": "17ac16ef-c45a-40bb-92ea-aed37659ef1c",
    "status": "PENDING",
    "title": null,
    "imageUrl": null,
    "imageUrlExpiresAt": null,
    "completedAt": null
  }
}
```

신규 접수는 `202 Accepted`로 반환합니다. 응답의 `id`는 일기 ID, `generation.id`는 생성 작업 ID입니다.
`Location`은 기존 게스트 일기 조회 주소를 가리킵니다.
동일한 멱등 요청의 대기 상태, 처리 중 상태 또는 기존 성공 결과는 `200 OK`로 반환합니다.
게스트 응답에는 회원 일일 사용량을 포함하지 않습니다.

### 5.3 게스트 일기 결과 조회

```http
GET /api/v1/guest/diaries/593363cb-1dc3-46bc-a858-5926f7601ca9
Cookie: guest_session={guestToken}
```

- Access Token과 CSRF Header는 요구하지 않습니다.
- 현재 게스트 세션의 `diary_id`와 요청한 `diaryId`가 같아야 합니다.
- 일기의 실제 소유자가 세션의 게스트 사용자와 일치해야 합니다.
- 다른 세션에 연결된 일기는 존재 여부를 노출하지 않고 `404 DIARY_NOT_FOUND`를 반환합니다.
- 공개 공유 API가 아니며, 게스트 세션 Cookie를 가진 브라우저만 조회할 수 있습니다.

```http
HTTP/1.1 200 OK
Cache-Control: no-store
```

응답 본문은 게스트 생성 응답과 동일합니다.

### 5.3.1 게스트 체험 일기 가져오기

로그인 전에 작성한 게스트 체험 일기를 가입한 회원에게 옮깁니다. 요청 본문은 없습니다.

```http
POST /api/v1/guest/diary-claim
Authorization: Bearer {accessToken}
Cookie: guest_session={guestToken}; XSRF-TOKEN={csrfToken}
X-XSRF-TOKEN: {csrfToken}
```

- 회원 Access Token과 CSRF Header가 필요합니다. 대상 게스트 세션은 `guest_session` Cookie로 식별합니다.
- 약관 동의 검사 대상입니다. 현재 약관에 동의하지 않은 회원은 `403 TERMS_ACCEPTANCE_REQUIRED`를 받습니다.
- 게스트 세션 Cookie가 없거나, 저장된 세션과 일치하지 않거나, 만료되었으면 `401`이 아닌
  `404 GUEST_DIARY_CLAIM_NOT_FOUND`를 반환합니다. 클라이언트가 Access Token 만료로 오인하지 않게 하기 위함입니다.

동작:

1. 회원 행을 잠그고, 게스트 세션을 쓰기 잠금으로 조회합니다.
2. 회원 ID가 게스트 사용자 ID와 같으면 `403 FORBIDDEN`을 반환합니다.
3. 같은 회원이 이미 가져간 세션이면 처음 결과를 그대로 `200 OK`로 반환합니다.
4. 다른 회원이 가져간 세션이면 `409 GUEST_DIARY_ALREADY_CLAIMED`를 반환합니다.
5. 회원이 다른 게스트 세션을 이미 가져갔으면 `409 GUEST_DIARY_CLAIM_LIMIT_EXCEEDED`를 반환합니다. 회원당 한 번만 가져올 수 있습니다.
6. 이미지 생성이 끝난(`SUCCEEDED`) 일기만 옮깁니다. 일기가 없거나 삭제되었거나, 생성이 아직 끝나지 않았으면(`PENDING`, `PROCESSING`)
   `404 GUEST_DIARY_CLAIM_NOT_FOUND`를 반환합니다. 생성에 실패한 일기는 이미 숨겨져 있으므로 이에 해당합니다.
7. 일기 작성자를 회원으로 바꾸고 세션에 가져간 회원과 시각을 기록합니다. 동시 요청으로 회원당 1회 제한에 걸리면 `409 GUEST_DIARY_CLAIM_LIMIT_EXCEEDED`를 반환합니다.
8. 성공하면 게스트 세션 Cookie를 만료합니다. 실패하면 Cookie를 유지합니다.
   서버의 게스트 세션은 남지만, 가져간 세션으로 게스트 생성 요청을 다시 보내면 `409 GUEST_TRIAL_ALREADY_USED`로 거절합니다.

생성 도중에 가입한 경우의 체험 일기는 옮기지 않습니다. 정상 흐름에서는 게스트 결과 화면에서 생성 완료를 확인한 뒤 가입하므로
가져오는 시점에 생성이 끝나 있습니다.

```http
HTTP/1.1 200 OK
Cache-Control: no-store
Set-Cookie: guest_session=; Path=/api/v1/guest; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure; HttpOnly; SameSite=Lax
```

```json
{
  "diaryId": "593363cb-1dc3-46bc-a858-5926f7601ca9",
  "diaryDate": "2026-08-20",
  "generationStatus": "SUCCEEDED",
  "claimedAt": "2026-08-20T09:05:00+09:00"
}
```

`generationStatus`는 생성이 끝난 일기만 가져오므로 항상 `SUCCEEDED`입니다.

### 5.4 오늘 생성 사용량 조회

```http
GET /api/v1/me/generation-usage
Authorization: Bearer {accessToken}
```

```http
HTTP/1.1 200 OK
```

```json
{
  "usageDate": "2026-08-06",
  "usedCount": 2,
  "limitCount": 3,
  "remainingCount": 1
}
```

사용 기록이 없는 날:

```json
{
  "usageDate": "2026-08-06",
  "usedCount": 0,
  "limitCount": 3,
  "remainingCount": 3
}
```

### 5.5 생성 작업 상태 조회

회원은 Access Token으로 조회합니다. `generationId`에는 접수 응답의 `generation.id`를 사용합니다.

```http
GET /api/v1/diary-generations/17ac16ef-c45a-40bb-92ea-aed37659ef1c
Authorization: Bearer {accessToken}
```

게스트는 현재 세션 쿠키로 조회합니다. Access Token과 CSRF 헤더는 필요하지 않습니다.

```http
GET /api/v1/guest/diary-generations/17ac16ef-c45a-40bb-92ea-aed37659ef1c
Cookie: guest_session={guestToken}
```

두 API는 같은 응답 형식을 사용합니다. 조회에 성공하면 생성 상태와 관계없이 `200 OK`입니다.
매번 현재 상태를 확인하도록 `Cache-Control: no-store`를 반환합니다.

```json
{
  "id": "17ac16ef-c45a-40bb-92ea-aed37659ef1c",
  "status": "SUCCEEDED",
  "diaryId": "6b66acba-0136-4822-8a59-f355dd7c977d",
  "errorCode": null,
  "action": null
}
```

| 상태 | 뜻 | `diaryId` | `errorCode` | `action` |
| --- | --- | --- | --- | --- |
| `PENDING` | 실행 대기 | `null` | `null` | `null` |
| `PROCESSING` | 이미지 생성 중 | `null` | `null` | `null` |
| `SUCCEEDED` | 생성 완료 | 완성된 일기의 ID | `null` | `null` |
| `FAILED` | 생성 실패 | `null` | 저장된 생성 오류 코드 | 사용자에게 표시할 상황 설명과 다음 행동 |

실패 상태의 `errorCode`는 `AI_PROVIDER_ERROR`, `AI_PROVIDER_CONNECTION_ERROR`, `AI_PROVIDER_SERVER_ERROR`,
`AI_PROVIDER_CONFIGURATION_ERROR`, `AI_PROVIDER_REQUEST_REJECTED`, `AI_PROVIDER_RATE_LIMITED`,
`AI_PROVIDER_TIMEOUT`, `AI_CONTENT_BLOCKED`, `AI_OUTPUT_TRUNCATED`, `AI_RESPONSE_PROCESSING_ERROR`, `GENERATION_INTERNAL_ERROR`,
`GENERATION_INTERRUPTED`, `GENERATION_PENDING_TIMEOUT`, `IMAGE_STORAGE_ERROR` 중 하나입니다.
작업이 실패한 것은 상태 조회 API의 오류가 아니므로 `200 OK`와 `FAILED`로 반환합니다.

기본 설정에서 저장한 지 120초 이상 지난 `PENDING` 작업은 대기 만료 대상입니다.
5초 간격으로 확인하며, 실패 저장이 끝나면 회원과 게스트에게 각 이용 조건에 맞는 `action`을 반환합니다.
실제 실패 저장 시점은 확인 간격과 DB 처리 시간에 따라 늦어질 수 있습니다.
대기 만료는 `PROCESSING` 작업에는 적용하지 않습니다.

```http
HTTP/1.1 200 OK
Cache-Control: no-store
Content-Type: application/json
```

회원의 대기 만료 응답:

```json
{
  "id": "17ac16ef-c45a-40bb-92ea-aed37659ef1c",
  "status": "FAILED",
  "diaryId": null,
  "errorCode": "GENERATION_PENDING_TIMEOUT",
  "action": "대기 시간이 지나 생성을 시작하지 못했어요. 잠시 후 다시 생성해 주세요."
}
```

게스트의 대기 만료 응답:

```json
{
  "id": "17ac16ef-c45a-40bb-92ea-aed37659ef1c",
  "status": "FAILED",
  "diaryId": null,
  "errorCode": "GENERATION_PENDING_TIMEOUT",
  "action": "대기 시간이 지나 체험 생성을 시작하지 못했어요. 로그인 후 다시 생성해 주세요."
}
```

대기 만료 시 일기는 숨기고, 회원의 생성 횟수는 요청을 접수한 사용 날짜에 한 번 돌려줍니다.
게스트의 체험 사용 상태는 유지합니다. 생성 기록은 남으므로 같은 요청 키를 다시 보내도 새 작업을 만들지 않습니다.

- 회원은 로그인한 사용자가 소유한 작업만 조회할 수 있습니다.
- 게스트는 세션의 소유자와 세션에 연결된 일기를 모두 확인합니다.
- 존재하지 않는 작업과 다른 사람의 작업은 모두 `404 GENERATION_NOT_FOUND`로 반환합니다.
- 실패 처리로 일기가 소프트 삭제되어도 본인은 `FAILED`와 오류 코드를 확인할 수 있습니다.
- 사용자가 삭제한 대기 또는 처리 중 또는 성공한 일기는 `404 GENERATION_NOT_FOUND`로 반환합니다.
- 인증이 없으면 회원은 `401 UNAUTHORIZED`, 게스트는 `401 GUEST_SESSION_REQUIRED`입니다.
- 만료된 게스트 세션은 `401 GUEST_SESSION_EXPIRED`, UUID 형식이 아닌 ID는 `400 VALIDATION_ERROR`입니다.
- 이 조회는 상태를 바꾸거나 작업을 선점하지 않습니다. 이미지 URL도 발급하지 않습니다.
- `SUCCEEDED`를 받으면 `diaryId`로 기존 일기 상세 API를 호출합니다. `FAILED`를 받으면 반복 조회를 끝내고 `action`을 텍스트로 표시합니다.
- `action`은 버튼 종류나 이동 경로를 지정하는 값이 아닙니다. 문구를 해석해 동작을 결정하지 않습니다.
- 프론트가 모르는 `errorCode`여도 유효한 `action` 문자열이 있으면 표시합니다. 문구가 없거나 잘못된 형식이면 기존 일반 안내를 표시합니다.

## 6. 히스토리 API

### 6.1 월간 조회

```http
GET /api/v1/diaries?year=2026&month=8
Authorization: Bearer {accessToken}
```

Query Parameter:

| 이름 | 필수 | 설명 |
| --- | ---: | --- |
| `year` | O | 조회 연도 |
| `month` | O | 조회 월, 1~12 |

해당 월의 모든 날짜를 최신 날짜부터 내림차순으로 반환합니다. 일기가 없는 날짜도 `exist: false`로 포함하며,
같은 날짜의 일기는 생성 시각이 최신인 순서로 반환합니다.

R2가 활성화되어 있으면 피드와 월간 조회는 API 요청마다 응답의 첫 이미지에서 S3를 확인해 사용할 저장소를 한 번 선택합니다.
선택 결과는 같은 응답 안에서만 공유하며, 나머지 이미지의 S3 존재 여부는 확인하지 않습니다. 다음 요청은 다시 확인하고,
동시에 들어온 요청도 서로의 선택 결과를 공유하지 않습니다.
S3를 선택하면 기존 `image-240.webp` 썸네일 URL을 발급합니다. R2를 선택하면 같은 폴더에서 PNG, JPG, WebP 순서로
원본을 찾아 그 URL을 `thumbnailUrl`에 넣습니다. R2에 별도 썸네일 파일은 필요하지 않습니다.
R2 원본 탐색은 응답 전체가 공유하는 시간 예산 안에서 수행합니다. 원본 부재, 조회 오류 또는 예산 소진 시 해당 항목의
기존 S3 URL을 반환하고 모든 날짜와 일기 데이터를 유지합니다. 빈 달은 저장소를 확인하지 않습니다. 응답 필드는 유지하고 URL은 매번 새로 발급합니다.

```http
HTTP/1.1 200 OK
```

```json
{
  "year": 2026,
  "month": 8,
  "days": [
    {
      "date": "2026-08-06",
      "exist": true,
      "items": [
        {
          "id": "6b66acba-0136-4822-8a59-f355dd7c977d",
          "title": "비가 와도 나는 괜찮았다.",
          "thumbnailUrl": "https://presigned-s3-url.example/..."
        },
        {
          "id": "37d5b686-f260-42bd-a1bd-c82ae381c21c",
          "title": "친구와 보낸 저녁",
          "thumbnailUrl": "https://presigned-s3-url.example/..."
        }
      ]
    },
    {
      "date": "2026-08-05",
      "exist": false,
      "items": []
    }
  ]
}
```

### 6.2 일기 상세 조회

```http
GET /api/v1/diaries/{diaryId}
Authorization: Bearer {accessToken}
```

본인이 소유한 삭제되지 않은 일기만 조회할 수 있습니다.

```http
HTTP/1.1 200 OK
```

```json
{
  "id": "6b66acba-0136-4822-8a59-f355dd7c977d",
  "diaryDate": "2026-08-06",
  "sourceText": "오늘 친구와 카페에 가서 오래 이야기했다.",
  "createdAt": "2026-08-06T20:10:23+09:00",
  "generation": {
    "id": "17ac16ef-c45a-40bb-92ea-aed37659ef1c",
    "status": "SUCCEEDED",
    "title": "친구와 보낸 카페 시간",
    "imageUrl": "https://presigned-s3-url.example/...",
    "imageUrlExpiresAt": "2026-08-06T20:20:23+09:00",
    "completedAt": "2026-08-06T20:11:42+09:00"
  },
  "publishedFeedId": null
}
```

일기가 없거나 삭제된 경우 `404 DIARY_NOT_FOUND`를 반환합니다.
`publishedFeedId`는 연결된 활성 피드의 UUID입니다. 게시 전 또는 피드 삭제 후에는 null, 삭제 후 재게시하면 새 피드 ID를 반환합니다.
본인 소유 확인 후 게시 여부를 조회합니다. 다른 사용자의 일기는 `403 FORBIDDEN`입니다.

### 6.3 일기 삭제

```http
DELETE /api/v1/diaries/{diaryId}
Authorization: Bearer {accessToken}
```

```http
HTTP/1.1 204 No Content
```

처리 규칙:

- 본인 소유의 일기가 존재하면 소프트 삭제합니다.
- 기존 공유 링크 데이터가 있으면 같은 트랜잭션에서 정리합니다.
- 일기와 연결된 활성 피드에 같은 삭제 시각을 기록하고 미발송 푸시를 취소합니다. 기존 공유 링크 정리와 함께 같은 트랜잭션에서 처리하며 하나라도 실패하면 모두 롤백합니다.
- 연결 피드가 없거나 이미 삭제됐으면 일기만 삭제하며 푸시 포트를 호출하지 않습니다. 푸시 구현이 없으면 취소를 생략하고 일기·연결 피드 삭제와 공유 링크 정리를 정상 처리합니다.
- 삭제된 일기와 피드는 각각 상세 조회에서 `404 DIARY_NOT_FOUND`, `404 FEED_NOT_FOUND`입니다. 공개 목록과 반응 쓰기에서도 제외합니다.
- 생성 기록·이미지 객체와 기존 반응·인앱 알림 행은 유지합니다. 연결 데이터 조회와 알림 미읽음 수의 제외는 각 담당 영역에서 처리합니다.
- 이미 사용한 일일 생성 횟수는 복구하지 않습니다.
- 일기가 이미 삭제됐거나 존재하지 않아도 `204 No Content`를 반환합니다.
- 동일한 일기 텍스트로 다시 생성할 수 있으며 생성 횟수는 새로 차감됩니다.

## 7. 피드 공유

기존 일기 공유 API를 피드 게시·공개 목록·상세 조회로 대체합니다.
작성자는 완성된 만화를 확인하고 카테고리를 선택해 게시합니다. 게시된 피드만 공개 주소로 공유할 수 있습니다.
요청·응답 및 오류의 상세 명세는 [피드 API 명세](<피드 API 명세.md>)를 참고합니다.

### 7.1 공개 게시

```http
POST /api/v1/feeds
Authorization: Bearer {accessToken}
Content-Type: application/json
```

```json
{
  "diaryId": "550e8400-e29b-41d4-a716-446655440002",
  "categoryId": 1
}
```

본인의 삭제되지 않은 일기이고 이미지 생성이 완료됐으며 선택한 카테고리가 활성 상태여야 합니다.
성공하면 `201 Created`, `Location: /api/v1/feeds/{feedId}`와 `shareUrl`을 포함한 Feed 응답을 반환합니다.
같은 일기의 중복 게시는 `409 DIARY_ALREADY_PUBLISHED`를 반환합니다.

### 7.2 공개 상세 조회와 주소 공유

```http
GET /api/v1/feeds/{feedId}
```

비로그인 상태에서도 조회할 수 있습니다. 로그인 사용자는 좋아요 여부와 소유 여부도 확인할 수 있습니다.
공개 응답에는 만화 이미지·공개 작성자 정보·카테고리·반응 수·게시 시각·`shareUrl`이 포함됩니다.
개인 일기 원문·제목·이메일·OAuth 정보는 포함하지 않습니다.

`shareUrl`은 환경별 프론트 도메인의 `/feeds/{feedId}` 주소를 유지합니다.
FE는 이 주소를 그대로 복사하거나 Web Share API로 공유합니다. 별도 공유 링크 생성 요청은 필요하지 않습니다.
알려진 공유 수집기는 Nginx 내부 프록시를 통해 `/api/v1/public/feeds/{feedId}`의 피드별 OG HTML을 받습니다.
일반 브라우저는 기존 React 피드 화면을 받습니다. HTML API에 직접 접속하면 원래 피드로 이동합니다.
미리보기 이미지는 `/api/v1/public/feeds/{feedId}/image`에서 만료 시각 없는 고정 주소의 JPEG로 제공합니다.
두 경로 모두 매 요청마다 현재 익명 공개 범위를 검사하며 삭제·숨김 상태에서는 `404 FEED_NOT_FOUND`입니다.
미리보기 이미지의 처리 한도를 넘으면 `503 FEED_PREVIEW_CAPACITY_EXCEEDED`와 `Retry-After: 5`를 반환합니다.
저장소 또는 변환 실패는 `503 IMAGE_STORAGE_ERROR`이며, HTML과 이미지의 실패 응답도 `no-store`입니다.
개인 일기와 일반 피드 `imageUrl`의 서명·만료 정책은 유지합니다.
선택 CDN 설정과 자세한 동작은 [피드 공유 미리보기](../feed-open-graph.md)를 따릅니다.
피드나 원본 일기가 삭제됐거나 공개 작성자를 조회할 수 없으면 `404 FEED_NOT_FOUND`를 반환합니다.

기존 `PUT /api/v1/diaries/{diaryId}/share-link`와 `GET /api/v1/public/shares/{shareId}`는 제거합니다.
기존 공유 링크는 피드로 자동 변환하지 않으며 프론트는 게시/상세 조회 API와 `/feeds/{feedId}` 화면으로 전환해야 합니다.

### 7.3 공개 목록 조회

```http
GET /api/v1/feeds?sort=LATEST&categoryId=1&size=20
```

인증은 선택이며 `sort`는 `LATEST`(기본값) 또는 `POPULAR`입니다. `categoryId` 생략 시 모든 카테고리, `size`는 기본 20이며 1~50입니다.
응답은 `items`, `nextCursor`, `hasNext`를 반환합니다. 다음 페이지는 같은 정렬·카테고리 조건에 이전 `nextCursor`를 `cursor`로 전달합니다.
마지막 페이지의 `nextCursor`는 null입니다. 커서 형식 오류와 정렬·카테고리 조건 불일치는 `400 INVALID_CURSOR`입니다.
인기순은 기간 제한 없이 현재 좋아요 수를 기준으로 정렬하므로 페이지 사이의 좋아요 변경에 따른 중복·누락이 허용됩니다.
자세한 정렬·필터·개인화 규칙은 [피드 API 명세](<피드 API 명세.md#공개-목록-조회>)를 참고합니다.

### 7.4 피드 삭제

```http
DELETE /api/v1/feeds/{feedId}
Authorization: Bearer {accessToken}
```

본문 없이 본인 피드를 소프트 삭제하며 성공하면 `204 No Content`를 반환합니다.
타인의 활성 피드는 `403 FORBIDDEN`, 없거나 이미 삭제된 피드는 `404 FEED_NOT_FOUND`입니다. 반복 삭제에도 404를 반환합니다.
원본 일기·생성 기록·이미지와 기존 반응·인앱 알림 행은 유지합니다. 삭제된 피드는 공개 조회와 반응 쓰기에서 제외하며, 연결 데이터 조회·알림 미읽음 수의 제외는 각 담당 영역에서 처리합니다.
개인 일기 상세의 `publishedFeedId`는 null이 됩니다. 재게시하면 새 피드 ID·게시 시각·이벤트를 사용하고 반응 수는 0부터 시작합니다.
실제 푸시 구현이 있으면 피드 상태 변경과 미발송 푸시 취소는 같은 트랜잭션이며, 취소 실패 시 삭제도 롤백합니다. 푸시 구현이 없으면 예약·취소를 생략하고 피드 게시·삭제를 정상 처리합니다. 생략한 푸시는 예약 기록이 없어 나중에 소급 발송하지 않습니다.
개인 일기 삭제 서비스는 `FeedLifecycle`을 호출해 연결된 활성 피드를 같은 트랜잭션에서 삭제합니다. 프론트에서 피드 삭제 API를 별도로 호출하지 않습니다.

## 8. Problem Details 오류 명세

모든 오류는 RFC 9457 Problem Details 형식으로 반환합니다.

```http
HTTP/1.1 429 Too Many Requests
Content-Type: application/problem+json
Retry-After: 13800
```

```json
{
  "type": "urn:harudle:problem:daily-generation-limit-exceeded",
  "title": "Daily generation limit exceeded",
  "status": 429,
  "detail": "오늘 생성 가능한 횟수를 모두 사용했습니다.",
  "instance": "/api/v1/diaries",
  "code": "DAILY_GENERATION_LIMIT_EXCEEDED",
  "traceId": "019d71beebed75b19e45f9c51863bcbd",
  "action": "오늘 만들 수 있는 횟수를 모두 사용했어요. 내일 다시 생성해 주세요."
}
```

`Retry-After`에는 다음 KST 자정까지 남은 초를 설정합니다.

필드 정의:

| 필드 | 필수 | 설명 |
| --- | ---: | --- |
| `type` | O | `urn:harudle:problem:{오류 코드 slug}` 형식의 오류 식별자 |
| `title` | O | 오류 유형의 짧은 제목 |
| `status` | O | HTTP 상태 코드 |
| `detail` | O | 사용자 또는 개발자가 확인할 상세 메시지 |
| `instance` | O | 오류가 발생한 요청 경로 |
| `code` | O | 클라이언트 분기 처리용 서비스 오류 코드 |
| `traceId` | O | 로그 및 모니터링 추적 ID |
| `action` | X | 생성 및 관련 접수와 조회 오류에서 사용자에게 표시할 상황 설명과 다음 행동. 제공하지 않는 오류는 필드 생략 |
| `errors` | X | 필드 검증 오류 목록 |

검증 오류 예시:

```json
{
  "type": "urn:harudle:problem:validation-error",
  "title": "Validation failed",
  "status": 400,
  "detail": "요청 값이 올바르지 않습니다.",
  "instance": "/api/v1/diaries",
  "code": "VALIDATION_ERROR",
  "traceId": "019d71beebed75b19e45f9c51863bcbd",
  "errors": [
    {
      "field": "sourceText",
      "reason": "일기 내용은 필수입니다."
    }
  ]
}
```

### 오류 코드 목록

| HTTP | Code | 설명 |
| ---: | --- | --- |
| `400` | `VALIDATION_ERROR` | 요청 형식 또는 필드 검증 실패 |
| `400` | `INVALID_IDEMPOTENCY_KEY` | 멱등성 키 누락 또는 형식 오류 |
| `400` | `INVALID_CURSOR` | 잘못된 피드 커서 또는 정렬·카테고리 조건 불일치 |
| `401` | `UNAUTHORIZED` | 인증 정보 없음 또는 Access Token 만료 |
| `401` | `GUEST_SESSION_REQUIRED` | 게스트 세션 Cookie가 없거나 저장된 세션과 일치하지 않음 |
| `401` | `GUEST_SESSION_EXPIRED` | 게스트 세션이 만료됨 |
| `401` | `INVALID_REFRESH_TOKEN` | Refresh Token 만료 또는 폐기 |
| `401` | `INVALID_CURRENT_USER` | Access Token은 유효하지만 현재 사용자를 확인할 수 없음 |
| `403` | `FORBIDDEN` | 다른 사용자의 리소스 접근 |
| `403` | `INVALID_CSRF_TOKEN` | 쿠키를 사용하는 인증·게스트 변경 요청의 CSRF Token 누락 또는 불일치 |
| `404` | `API_NOT_FOUND` | 존재하지 않는 API 경로 요청 |
| `404` | `DIARY_NOT_FOUND` | 상세 조회·피드 게시 대상 일기가 없거나 삭제됨 |
| `404` | `GENERATION_NOT_FOUND` | 생성 작업이 없거나 본인 소유 또는 게스트 세션 연결 조건에 맞지 않음 |
| `404` | `GUEST_DIARY_CLAIM_NOT_FOUND` | 가져올 게스트 세션이나 생성이 끝난 체험 일기가 없음. 세션 Cookie 누락·만료, 생성 중 포함 |
| `404` | `FEED_NOT_FOUND` | 공개 피드가 없거나 피드/원본 일기가 삭제됨 |
| `404` | `CATEGORY_NOT_FOUND` | 게시하거나 목록을 조회할 카테고리가 없음 |
| `405` | `METHOD_NOT_ALLOWED` | 지원하지 않는 HTTP 메서드 요청 |
| `406` | `NOT_ACCEPTABLE` | 생성할 수 없는 응답 미디어 타입 요청 |
| `409` | `GENERATION_FAILED` | 생성 결과가 실패 상태임 |
| `409` | `DIARY_NOT_PUBLISHABLE` | 피드에 게시할 만화 생성이 완료되지 않음 |
| `409` | `DIARY_ALREADY_PUBLISHED` | 일기의 활성 피드가 이미 존재함 |
| `409` | `CATEGORY_INACTIVE` | 비활성 카테고리에 신규 게시 |
| `503` | `FEED_UNAVAILABLE` | 필요한 카테고리·프로필·좋아요 포트가 아직 연결되지 않음 |
| `409` | `IDEMPOTENCY_KEY_CONFLICT` | 동일 키를 다른 요청 본문에 사용 |
| `409` | `GUEST_TRIAL_ALREADY_USED` | 게스트 세션의 로그인 전 1회 사용권을 이미 사용함 |
| `409` | `GUEST_DIARY_ALREADY_CLAIMED` | 다른 회원이 이미 가져간 게스트 체험 일기 |
| `409` | `GUEST_DIARY_CLAIM_LIMIT_EXCEEDED` | 회원이 게스트 체험 일기를 이미 한 번 가져감 |
| `413` | `PAYLOAD_TOO_LARGE` | 허용 크기를 초과한 요청 본문 |
| `415` | `UNSUPPORTED_MEDIA_TYPE` | 지원하지 않는 요청 미디어 타입 |
| `429` | `DAILY_GENERATION_LIMIT_EXCEEDED` | KST 기준 일일 생성 3회 초과 |
| `500` | `INTERNAL_SERVER_ERROR` | 서버 내부의 예기치 않은 오류 |
| `400` | `AI_CONTENT_BLOCKED` | AI 서비스의 명시적인 콘텐츠 제한으로 생성 중단 |
| `502` | `AI_PROVIDER_ERROR` | 원인을 구분하지 못한 외부 AI 호출 실패 |
| `502` | `AI_PROVIDER_CONNECTION_ERROR` | 우리 서버와 외부 AI 서비스 사이의 연결 실패 |
| `502` | `AI_PROVIDER_SERVER_ERROR` | 외부 AI 서비스의 일시적인 서버 오류 |
| `502` | `AI_PROVIDER_REQUEST_REJECTED` | 외부 AI 서비스가 요청을 거부함. 사용자 입력 문제로 단정하지 않음 |
| `502` | `AI_OUTPUT_TRUNCATED` | AI 출력 토큰 한도에 도달해 생성 결과가 잘림 |
| `502` | `AI_RESPONSE_PROCESSING_ERROR` | JSON 변환 실패나 이미지 누락 등 AI 응답 처리 실패 |
| `503` | `AI_PROVIDER_CONFIGURATION_ERROR` | 외부 AI 서비스 인증이나 접근 권한 설정 문제 |
| `503` | `AI_PROVIDER_RATE_LIMITED` | 외부 AI 서비스 이용 제한. 사용자 개인의 일일 생성 한도와 구분 |
| `503` | `GENERATION_UNAVAILABLE` | 생성 어댑터 또는 생성 프롬프트를 사용할 수 없음 |
| `503` | `GENERATION_CAPACITY_EXCEEDED` | 미완료 생성 작업이 동시 실행 수에 도달해 신규 접수를 거절함 |
| `503` | `GENERATION_INTERRUPTED` | 서버 중단 등으로 생성 처리가 완료되지 못함 |
| `503` | `GENERATION_PENDING_TIMEOUT` | 접수된 작업이 대기 제한 시간을 넘겨 실행 전에 만료됨 |
| `503` | `IMAGE_STORAGE_ERROR` | 생성 이미지 S3 저장 실패 |
| `504` | `AI_PROVIDER_TIMEOUT` | AI Provider 응답 시간 초과 |

표에 별도 코드가 없는 Spring 표준 오류는 HTTP 상태를 유지하고 `HTTP_{status}` 형식의 `code`를 반환합니다.
모든 API 오류 응답에는 `code`와 `traceId`가 포함되며, FE는 `type`이나 `detail` 문자열 대신 `code`로 분기합니다.

일기 삭제 API (`DELETE /api/v1/diaries/{diaryId}`)는 대상이 없거나 이미 삭제된 경우에도 `204 No Content`를 반환하므로 `DIARY_NOT_FOUND`를 사용하지 않습니다.
피드 삭제 API (`DELETE /api/v1/feeds/{feedId}`)는 대상이 없거나 이미 삭제된 경우 `404 FEED_NOT_FOUND`를 반환하며, 반복 삭제도 동일합니다.

## 9. 생성 실패 처리

- 요청 검증 또는 멱등성 검증에서 실패하면 생성 횟수를 차감하지 않습니다.
- 접수 트랜잭션에서 회원 사용량을 증가시킵니다. 생성 실패와 중단 시에는 기존 사용량 복구 규칙을 적용합니다.
- AI 또는 S3 처리에 실패하면 생성 기록을 `FAILED`로 변경하고 오류 코드와 완료 시간을 저장하며, 연결된 일기를 같은
  트랜잭션에서 소프트 삭제합니다.
- 동일한 Idempotency Key로 실패 요청을 재전송하면 저장된 실패를 반환하며 AI 재호출과 추가 차감은 하지 않습니다.
- 실패한 생성을 새 Idempotency Key로 재시도하면 새로운 요청으로 처리하고 생성 횟수를 차감합니다.
- 이미지 업로드 후 생성 완료 저장 결과가 불명확하면 DB 상태를 다시 확인하고, 성공 결과가 참조할 가능성이 없는 이미지만
  best-effort로 삭제합니다.
- 요청을 거절하는 오류 응답은 RFC 9457 Problem Details 형식으로 반환합니다.
  상태 조회에서 확인한 생성 실패는 `200 OK`와 `FAILED`, 저장된 `errorCode`, 안내 문구인 `action`으로 반환합니다.
- AI 실패는 내부 `errorType`과 `providerFailureType`을 함께 확인해 저장 코드와 응답 코드를 정합니다.
  동일한 멱등성 키로 실패 요청을 다시 보내면 저장된 오류 코드에 맞는 안내 문구를 반환합니다.
- Gemini 응답은 본문이나 이미지를 읽기 전에 프롬프트 차단 사유와 첫 번째 후보의 종료 사유를 확인합니다.
  명시적인 콘텐츠 제한만 `AI_CONTENT_BLOCKED`로 분류하며, 빈 응답이나 이미지 누락만으로 차단을 판단하지 않습니다.
  생성 차단은 보조 AI 호출 대상으로 처리하지 않습니다.
  출력 토큰 한도 도달은 결과 처리까지 실패한 경우에만 `AI_OUTPUT_TRUNCATED`로 분류합니다.
- 생성 실패의 Problem Details 응답에는 원인별 `code`, 미리 정한 한국어 `detail`, 사용자 안내 문구인 `action`을 반환합니다.
  `action`은 사용자에게 필요한 상황과 다음 행동을 설명하며, 서버 설정이나 응답 파싱 같은 기술적인 설명은 제외합니다.
  외부 API 오류 원문과 프롬프트는 노출하지 않습니다.
- 같은 실패를 상태 조회와 같은 키의 재요청으로 확인하면 회원 또는 게스트의 이용 조건에 맞는 동일한 `action`을 반환합니다.
  상태 조회는 `errorCode`, Problem Details는 `code`를 사용합니다. 내부 처리 실패는 각각 `GENERATION_INTERNAL_ERROR`와 `INTERNAL_SERVER_ERROR`로 구분합니다.
- 접수 후 실패한 게스트 체험은 복구하지 않으며 `action`으로 로그인 후 생성을 안내합니다. 콘텐츠 차단은 내용 수정도 함께 안내합니다.
  접수 전 `GENERATION_CAPACITY_EXCEEDED` 거절은 회원 생성 횟수와 게스트 체험을 차감하지 않고, 두 경우 모두 “현재 요청이 많아요. 잠시 후 다시 시도해 주세요.”를 안내합니다.
- `action`은 `GenerationErrorAction`에서 관리하며 DB에 저장하지 않습니다. DB의 기존 `error_code` 문자열 컬럼을 사용하므로 스키마 변경은 필요하지 않습니다.

오류별 실제 안내 문구는 [생성 실패 안내 ADR](<../adr/생성 실패와 사용량 복구/2026-10-26-생성 실패 원인과 다음 행동을 사용자 응답에 제공-작성자 미기재.md>)의 표를 따릅니다.

## 10. 비동기 생성 운영 조건

- 작업 처리기는 백엔드 앱 시작 시 항상 등록됩니다. 동시 실행 수와 확인 간격만 설정합니다.
- 생성 어댑터가 준비되지 않으면 신규 접수를 거절합니다. 같은 요청의 기존 상태와 결과는 반환할 수 있습니다.
- 일반 생성 요청은 저장 완료까지만 기다립니다. 외부 호출 제한 시간은 작업 처리기의 실행에 적용됩니다.
- AI API를 호출하는 동안 DB 트랜잭션이나 DB 커넥션을 점유하지 않습니다.
- 클라이언트가 응답을 받지 못해 재요청하더라도 동일한 `Idempotency-Key`를 사용합니다.
- `PROCESSING` 제한 시간은 외부 호출 전체 제한 시간보다 길게 설정합니다.
- 같은 키가 재요청되면 제한 시간을 넘긴 `PROCESSING`을 `FAILED`로 원자적으로 전환합니다.
- 주기적 복구 스케줄러도 제한 시간을 넘긴 `PROCESSING`을 배치로 선정해 각각 `FAILED`로 전환하고,
  연결된 일기를 같은 트랜잭션에서 소프트 삭제합니다.
- 외부 작업 완료 시 상태 변경은 `PROCESSING` 상태에만 허용해 재요청 복구가 만든 `FAILED` 상태를 덮어쓰지 않습니다.
- 대기 작업 조회 부하와 처리 시간을 측정하고, 필요한 경우 동시 실행 수와 확인 간격을 조정하거나 SQS 도입을 재검토합니다.
- 부하 테스트 API도 같은 대기열과 작업 처리기를 사용합니다. 이 API가 접수한 생성 ID를 메모리에서 가짜 AI 실행기에 연결합니다.
- 테스트 연결은 요청을 받은 백엔드 프로세스에서만 유지됩니다. 서버를 재시작하면 남은 테스트 작업은 일반 작업과 구분할 수 없습니다.
- 부하 테스트 실행기는 dev에서만 등록하며, 일반 작업과 테스트 작업의 동시 실행 수를 함께 제한합니다.
