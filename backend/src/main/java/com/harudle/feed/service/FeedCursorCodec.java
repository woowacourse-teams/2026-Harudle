package com.harudle.feed.service;

import com.harudle.feed.query.FeedCursor;
import com.harudle.feed.query.FeedSort;
import com.harudle.feed.service.exception.InvalidFeedCursorException;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.time.DateTimeException;
import java.time.Instant;
import java.util.Base64;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

@Component
public class FeedCursorCodec {
    private static final int VERSION = 1;
    private static final int AUTHOR_VERSION = 2;
    private static final int MAX_ENCODED_LENGTH = 128;

    public String encode(FeedCursor cursor) {
        try {
            var bytes = new ByteArrayOutputStream();
            try (var output = new DataOutputStream(bytes)) {
                output.writeInt(cursor.authorId() == null ? VERSION : AUTHOR_VERSION);
                output.writeUTF(cursor.sort().name());
                output.writeBoolean(cursor.categoryId() != null);
                if (cursor.categoryId() != null) {
                    output.writeLong(cursor.categoryId());
                }
                output.writeLong(cursor.publishedAt().getEpochSecond());
                output.writeInt(cursor.publishedAt().getNano());
                output.writeLong(cursor.feedId().getMostSignificantBits());
                output.writeLong(cursor.feedId().getLeastSignificantBits());
                output.writeInt(cursor.likeCount());
                if (cursor.authorId() != null) {
                    output.writeLong(cursor.authorId().getMostSignificantBits());
                    output.writeLong(cursor.authorId().getLeastSignificantBits());
                }
            }
            return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes.toByteArray());
        } catch (IOException exception) {
            throw new IllegalStateException("피드 커서를 만들 수 없습니다.", exception);
        }
    }

    public @Nullable FeedCursor decode(@Nullable String encoded, FeedSort sort, @Nullable Long categoryId) {
        return decode(encoded, sort, categoryId, null);
    }

    public @Nullable FeedCursor decodeAuthor(@Nullable String encoded, UUID authorId) {
        return decode(encoded, FeedSort.LATEST, null, Objects.requireNonNull(authorId));
    }

    private @Nullable FeedCursor decode(@Nullable String encoded, FeedSort sort, @Nullable Long categoryId,
            @Nullable UUID authorId) {
        if (encoded == null) {
            return null;
        }
        if (encoded.isBlank() || encoded.length() > MAX_ENCODED_LENGTH) {
            throw new InvalidFeedCursorException();
        }
        try (var input = new DataInputStream(new ByteArrayInputStream(Base64.getUrlDecoder().decode(encoded)))) {
            int expectedVersion = authorId == null ? VERSION : AUTHOR_VERSION;
            if (input.readInt() != expectedVersion) {
                throw new InvalidFeedCursorException();
            }
            FeedSort cursorSort = FeedSort.valueOf(input.readUTF());
            Long cursorCategory = input.readBoolean() ? input.readLong() : null;
            long seconds = input.readLong();
            int nanos = input.readInt();
            if (nanos < 0 || nanos >= 1_000_000_000) {
                throw new InvalidFeedCursorException();
            }
            UUID feedId = new UUID(input.readLong(), input.readLong());
            int likeCount = input.readInt();
            UUID cursorAuthor = authorId == null ? null : new UUID(input.readLong(), input.readLong());
            FeedCursor cursor = new FeedCursor(cursorSort, cursorCategory, Instant.ofEpochSecond(seconds, nanos),
                    feedId, likeCount, cursorAuthor);
            if (input.available() != 0 || cursorSort != sort || !Objects.equals(cursorCategory, categoryId)
                    || !Objects.equals(cursorAuthor, authorId)) {
                throw new InvalidFeedCursorException();
            }
            return cursor;
        } catch (IOException | IllegalArgumentException | DateTimeException exception) {
            throw new InvalidFeedCursorException();
        }
    }
}
