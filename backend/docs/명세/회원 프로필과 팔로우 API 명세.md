# 회원 프로필과 팔로우 API 명세

모든 경로는 활성 회원의 Bearer 인증이 필요하다. 대상 ID는 표준 UUID 형식을 사용한다. 팔로우를 변경하는 요청은 본문 없이 보낸다. 응답에는 `Cache-Control: no-store`를 적용한다. 공개 프로필의 범위와 관계 저장 방식은 [관련 ADR](<../adr/마이페이지와 팔로우>)을 따른다.

| 요청 | 결과 |
| --- | --- |
| `GET /api/v1/users/{userId}/profile` | 회원 프로필, 팔로워·팔로잉 수, 요청자의 팔로우 여부 |
| `GET /api/v1/users/{userId}/feeds` | 해당 회원이 게시한 공개 만화를 최신순으로 조회 |
| `GET /api/v1/users/{userId}/followers` | 해당 회원을 팔로우한 회원 목록 |
| `GET /api/v1/users/{userId}/following` | 해당 회원이 팔로우한 회원 목록 |
| `PUT /api/v1/users/{userId}/follow` | 본인이 대상을 팔로우한다. 이미 팔로우 중이어도 `204` |
| `DELETE /api/v1/users/{userId}/follow` | 본인 방향의 팔로우를 해제한다. 이미 관계가 없어도 `204` |

프로필 조회 예시

```json
{
  "id": "0a5c44fe-b06b-4682-b224-ea395ca6c784",
  "nickname": "초록",
  "profileImageUrl": "https://www.harudle.com/profile-images/v1/3.png",
  "profileImageUrlExpiresAt": null,
  "followerCount": 7,
  "followingCount": 5,
  "isFollowing": true
}
```

`isFollowing`은 로그인한 회원이 응답에 표시된 대상을 팔로우하는지 나타낸다. 목록 응답은 `items`, `nextCursor`, `hasNext`를 반환한다. 관계 목록의 각 항목에는 ID, 닉네임, 사진 URL과 만료 시각, `isFollowing`을 담는다. 게시물 항목은 [기존 피드 API](<피드 API 명세.md>)의 Feed 응답을 사용한다.

개인 프로필 사진의 서명 URL 발급이 저장소 문제로 실패하면, 위 네 조회 경로는 해당 회원의 저장된 기본 이미지 URL을 사용한다. 이때 만료 시각은 `null`이며 팔로우 수, 목록 항목과 다음 페이지는 그대로 제공한다. 조회 때문에 저장된 사진은 변경하지 않는다.

목록은 `size` 1~50을 받으며 기본값은 20이다. 다음 페이지에는 받은 `nextCursor`를 같은 회원과 같은 목록 종류에 넣는다. 서로 다른 회원과 목록의 커서를 바꿔 사용할 수 없다. 목록과 집계는 요청자가 볼 수 있는 회원만 포함한다.

대상 프로필 조회와 팔로우 생성은 차단·탈퇴·공개 프로필 미배정 때문에 대상을 볼 수 없으면 `404 FOLLOW_TARGET_NOT_FOUND`를 반환한다. 다른 회원이나 목록의 커서를 사용하면 `400 INVALID_CURSOR`, 자기 자신에게 관계 변경을 요청하면 `400 INVALID_FOLLOW`를 반환한다. 실패 응답은 하루들 API의 공통 Problem Details 형식을 사용한다.

본인의 공개 프로필이 아직 배정되지 않았다면 팔로우 생성은 `409 PUBLIC_PROFILE_NOT_ASSIGNED`를 반환한다. 본인의 기존 관계는 해제할 수 있다.
