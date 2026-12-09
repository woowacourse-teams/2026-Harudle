package com.harudle.event.santavillage.service.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.harudle.event.santavillage.domain.Look;
import com.harudle.event.santavillage.domain.PieceKind;
import java.net.URI;
import java.time.Instant;
import java.util.UUID;

/** 편지함의 편지 하나. 개봉 전이거나 이미지 주소를 만들지 못했으면 comic은 null이다. */
public record MailboxLetter(
        UUID letterId,
        String senderName,
        String title,
        PieceKind kind,
        Look look,
        @JsonProperty("isNew") boolean isNew,
        Instant createdAt,
        Comic comic
) {

    public record Comic(URI imageUrl, Instant imageUrlExpiresAt) {
    }
}
