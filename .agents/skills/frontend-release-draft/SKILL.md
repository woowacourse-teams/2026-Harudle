---
name: frontend-release-draft
description: "하루들 웹 프론트엔드의 다음 릴리스 버전과 CHANGELOG, 업데이트 소식 초안을 만들 때 사용한다. develop-frontend를 dev로 올리기 전, 또는 Frontend Release Guard 검사가 실패했을 때 운영(main)에 없는 PR을 모아 버전 등급을 제안하고 기존 문체로 변경 내역을 쓴 뒤 chore/web-version-X.Y.Z PR을 준비한다. 태그나 GitHub Release 생성, dev 반영에는 사용하지 않는다."
---

# 하루들 웹 릴리스 초안

`develop-frontend`에 모인 변경을 하나의 릴리스 후보로 정리한다. 버전 등급과 변경 문장은 제안이며, 최종 판단은 릴리스 담당자와 PR 승인자가 한다.

## 먼저 읽을 것

- `frontend/web/docs/releases.md`: 버전을 올리는 시점과 Major, Minor, Patch 기준, 웹 버전 검사 규칙
- `frontend/web/CHANGELOG.md`: 최근 항목 2~3개의 문체와 구성
- `.github/scripts/frontend-release-rules.mjs`: 웹 변경으로 보는 파일과 제외하는 파일

저장소 문서를 스킬에 복사해 두지 않는다. 실행할 때마다 최신 파일을 다시 읽는다.

## 절차

1. `git fetch origin main develop-frontend` 후 `origin/develop-frontend`에서 `chore/web-version-X.Y.Z` 브랜치를 만든다. 버전이 정해지기 전에는 임시 이름을 쓰고, 버전을 정한 뒤 이름을 맞춘다.
2. 저장소 루트에서 `node .github/scripts/collect-frontend-release.mjs`를 실행한다. 출력은 운영 버전(`baseVersion`), 현재 버전(`headVersion`), 운영에 없는 병합 PR 목록(`pullRequests`), PR 없이 들어간 커밋(`directCommits`)이다. `gh` 로그인이 필요하다.
3. `shipsWebChange`가 `true`인 PR이 없으면 버전을 올리지 않는다. 그 사실과 이유만 보고하고 멈춘다.
4. 버전을 정한다.
   - `headVersion`이 이미 `baseVersion`보다 높으면 QA 중 수정이다. 버전을 유지하고 같은 버전 항목을 다시 쓴다.
   - 아니면 `shipsWebChange`가 `true`인 PR만 `releases.md` 표에 대입해 가장 높은 등급을 고른다. 관리자 화면, 의존성, nginx, 테스트, 문서만 바뀐 PR은 등급 판단에서 뺀다.
   - 등급마다 근거 PR 번호를 적는다. 경계에 있으면 대안 등급과 이유도 함께 적는다.
5. `frontend/web/CHANGELOG.md` 맨 위에 `## X.Y.Z` 항목을 쓴다.
   - 사용자에게 새로 생긴 기능은 `### 주요 기능`, 수정과 개선은 `### 개선 및 수정`에 둔다. 해당 항목이 없으면 그 소제목을 만들지 않는다.
   - 커밋 제목이 아니라 사용자가 겪는 변화를 기존 항목처럼 "…합니다." 문장으로 쓴다. 여러 PR이 같은 변화를 만들면 한 줄로 합친다.
   - PR 본문에 없는 효과를 만들거나 과장하지 않는다. 사용자에게 보이지 않는 PR은 넣지 않는다.
6. 회원에게 알릴 변경이 있으면 `frontend/web/src/domain/patch-notes/patchNotes.ts`의 `PATCH_NOTES` 맨 앞에 `{ version: 'X.Y.Z', items: [{ title, description }] }`를 추가한다. 기준은 `releases.md`의 "업데이트 소식 작성"을 따른다.
   - CHANGELOG 항목 중 회원이 알면 좋은 것만 고른다. 실험, 운영 변경, 관리자 화면은 넣지 않는다.
   - `title`은 기능 이름처럼 짧게, `description`은 "…어요." 한 문장으로 쓴다. 3개 이하로 둔다.
   - QA 중 수정이면 같은 버전 항목을 고친다. 알릴 변경이 없는 Patch면 항목을 만들지 않고 그 판단을 PR 본문에 적는다.
7. `frontend/web/package.json`의 `version`을 바꾼다. CHANGELOG와 `patchNotes.ts` 외의 파일은 수정하지 않는다.
8. `node .github/scripts/check-frontend-release.mjs`로 검사를 통과하는지 확인한다. `frontend/web`에서 `pnpm test src/domain/patch-notes`도 통과시킨다.
9. 커밋 메시지는 기존 버전 커밋처럼 `chore(FE): 웹 버전 X.Y.Z 업데이트와 변경 내역 작성`으로 쓴다. 사용자가 요청한 경우에만 커밋, push, PR 생성을 한다.
10. `develop-frontend` 대상 PR 본문에 다음을 쓴다. 승인자가 이 내용으로 등급과 문장을 검토한다.
    - 정한 버전과 등급 근거 PR
    - CHANGELOG 문장마다 근거 PR 번호
    - 업데이트 소식 문장과 고른 이유, 또는 소식을 만들지 않은 이유
    - 제외한 PR과 이유, `directCommits`가 있으면 그 목록
    - AI로 만든 초안이라는 표시

## 하지 않는 일

- Git 태그와 GitHub Release를 만들지 않는다. 운영 배포 확인 뒤 `Frontend Release` 워크플로로 만든다.
- `dev`, `stage`, `main`에 직접 반영하지 않는다.
- 이미 운영에 나간 버전 번호를 다시 쓰지 않는다.
