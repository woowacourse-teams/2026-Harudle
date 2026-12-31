# 색상 토큰 사용 기준

`theme.colors`는 색상이 화면에서 맡는 역할을 기준으로 선택합니다.

| 분류         | 용도                                  | 예시                                          |
| ------------ | ------------------------------------- | --------------------------------------------- |
| `foreground` | 글자와 아이콘                         | `neutral`, `neutralMuted`, `brand`, `onBrand` |
| `background` | 화면과 요소의 배경                    | `surface`, `brandSolid`, `brandWeak`          |
| `stroke`     | 외곽선, 구분선, 포커스 표시           | `outline`, `divider`, `critical`, `focusRing` |
| `shadow`     | 그림자와 사진 위 어두운 덧칠의 바탕색 | `neutral`, `brand`                            |

- 마스크 아이콘은 CSS의 `background-color`로 그리더라도 `foreground`를 사용합니다.
- `outline`은 카드·입력창 등 요소의 외곽선, `divider`는 항목, 영역 사이 구분선에 사용합니다.
- 같은 색상값이어도 역할이 다르면 토큰을 분리합니다. 내부 팔레트는 값만 공유하며 컴포넌트에서 직접 참조하지 않습니다.
- `background.brandWeak`는 넓은 브랜드 배경과 연한 브랜드 강조 영역에 공통으로 사용합니다.
- `stroke.focusRing`은 포커스 표시의 공통 색상이며 불투명도는 35%입니다.
- `background.scrollbarThumb`은 스크롤바 막대에 사용합니다. 외곽선과 같은 값이어도 함께 바뀌지 않도록 분리합니다.
- `onBrand`는 브랜드 배경 위에 올라가는 글자 또는 아이콘에 사용합니다.
- 실제 사용처가 있고 같은 목적으로 함께 변경할 값만 공통 토큰으로 추가합니다. 관리자 화면의 별도 색조는 관리자 화면 코드에 둡니다.
- 그림자와 그라데이션에도 색상 값을 직접 적지 않습니다. 그림자는 `shadow.neutral`, `shadow.brand`에 투명도를 섞어 씁니다. 예: `color-mix(in srgb, ${theme.colors.shadow.neutral} 6%, transparent)`. 그라데이션은 역할 토큰을 이어 씁니다.
- `kakaoLogin`, `googleLogin`, `appleLogin`은 각 공급자의 디자인 가이드가 지정한 로그인 버튼 색입니다. 다른 곳에 쓰거나 값을 바꾸지 않습니다.
- 특정 기능 안에서만 쓰는 색도 역할 토큰으로 추가합니다. 예: `stroke.timeline`, `background.timelineMarker`.

# 서비스 화면 폭

- 가운데 서비스 화면의 최대 폭은 `global.css`의 `--app-max-width`로 관리합니다. 화면 폭에 맞춰 위치나 너비를 계산할 때는 숫자 대신 `var(--app-max-width)`를 사용합니다.
- 미디어 쿼리에는 CSS 변수를 쓸 수 없습니다. 폭을 바꾸면 `global.css`의 배경색 기준(`min-width: 481px`)과 `DesktopAppDownloadPanel`의 표시 기준도 함께 확인합니다.
