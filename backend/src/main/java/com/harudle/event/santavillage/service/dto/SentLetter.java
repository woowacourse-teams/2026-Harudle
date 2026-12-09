package com.harudle.event.santavillage.service.dto;

import com.harudle.event.santavillage.domain.VillagePiece;

/** created가 false면 같은 생성으로 먼저 보낸 편지를 그대로 돌려준 것이다. */
public record SentLetter(boolean created, VillagePiece piece) {
}
