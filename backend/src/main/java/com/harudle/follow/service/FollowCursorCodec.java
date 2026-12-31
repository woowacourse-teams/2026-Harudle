package com.harudle.follow.service;

import com.harudle.common.validation.CanonicalUuidParser;
import com.harudle.follow.query.FollowCursor;
import com.harudle.follow.query.FollowDirection;
import com.harudle.follow.service.exception.InvalidFollowCursorException;
import java.nio.charset.StandardCharsets;
import java.time.DateTimeException;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

@Component
class FollowCursorCodec {
    private static final int MAX_ENCODED_LENGTH = 256;
    private static final Instant MIN_TIME = Instant.parse("0001-01-01T00:00:00Z");
    private static final Instant MAX_TIME = Instant.parse("9999-12-31T23:59:59.999999Z");

    String encode(UUID ownerId, FollowDirection direction, FollowCursor cursor) {
        String payload = String.join("|", "1", direction.name(), ownerId.toString(),
                cursor.createdAt().toString(), cursor.relatedUserId().toString());
        return Base64.getUrlEncoder().withoutPadding().encodeToString(payload.getBytes(StandardCharsets.UTF_8));
    }

    @Nullable FollowCursor decode(UUID ownerId, FollowDirection direction, @Nullable String encoded) {
        if (encoded == null) {
            return null;
        }
        if (encoded.length() > MAX_ENCODED_LENGTH) {
            throw new InvalidFollowCursorException();
        }
        try {
            byte[] bytes = Base64.getUrlDecoder().decode(encoded);
            if (!Base64.getUrlEncoder().withoutPadding().encodeToString(bytes).equals(encoded)) {
                throw new InvalidFollowCursorException();
            }
            return parse(ownerId, direction, new String(bytes, StandardCharsets.UTF_8));
        } catch (IllegalArgumentException | DateTimeException exception) {
            throw new InvalidFollowCursorException();
        }
    }

    private static FollowCursor parse(UUID ownerId, FollowDirection direction, String payload) {
        String[] fields = payload.split("\\|", -1);
        if (fields.length != 5 || !"1".equals(fields[0]) || !direction.name().equals(fields[1])
                || !ownerId.toString().equals(fields[2])) {
            throw new InvalidFollowCursorException();
        }
        Instant time = Instant.parse(fields[3]);
        if (time.isBefore(MIN_TIME) || time.isAfter(MAX_TIME) || time.getNano() % 1_000 != 0) {
            throw new InvalidFollowCursorException();
        }
        UUID relatedId = CanonicalUuidParser.parse(fields[4]).orElseThrow(InvalidFollowCursorException::new);
        return new FollowCursor(time, relatedId);
    }
}
