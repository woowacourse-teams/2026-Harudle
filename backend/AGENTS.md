# 백엔드 작업 안내

## 실행과 테스트

`backend/`에서 실행한다. PowerShell에서는 `./gradlew` 대신 `.\gradlew.bat`을 쓴다.

- 로컬 실행은 [환경 변수와 PostgreSQL 준비](README.md#로컬-실행) 후 `./gradlew bootRun`
- 일반 테스트 전체는 `./gradlew test`
- 한 클래스만 실행하는 예는 `./gradlew test --tests 'com.harudle.category.service.CategoryCreateServiceTest'`

DB 통합 테스트에는 Docker가 필요하다. 일기 원문 전환 도구는 일반 테스트에 포함되지 않아 `./gradlew maintenanceTest`로 따로 검증한다.
테스트 범위는 변경의 영향과 위험에 따라 정한다. 자세한 설정은 [README의 테스트 절](README.md#테스트)에 있다.

## 테스트 간 간섭 방지

- [공통 설정](src/test/java/com/harudle/support/)으로 같은 Spring 실행 환경을 재사용하는 테스트는 DB도 공유한다.
  테스트가 바꾼 상태는 실행 후 복원한다. 다른 스레드에서 커밋한 데이터는 테스트의 변경을 취소해도 남는다.
- 공유 DB를 비우면 다른 테스트의 데이터도 사라진다. `Flyway.clean()`을 쓰거나 이전 DB 구조를 검증할 때는 별도 컨테이너를 사용한다.
- 공유 MockMvc 환경에서 `.with(csrf())`는 다른 테스트의 토큰 저장 방식을 바꿀 수 있다.
  CSRF 검사가 필요한 정상 요청은 실제 쿠키와 `X-XSRF-TOKEN` 헤더로 검증한다.
