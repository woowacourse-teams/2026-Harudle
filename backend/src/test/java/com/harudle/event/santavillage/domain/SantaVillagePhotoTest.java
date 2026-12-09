package com.harudle.event.santavillage.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.harudle.event.santavillage.domain.exception.SantaVillagePhotoInvalidException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

class SantaVillagePhotoTest {

    private static final byte[] JPEG_START = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF};

    @Test
    @DisplayName("FF D8 FF로 시작하고 8MiB 이하면 사진으로 받는다")
    void acceptsJpegUpToLimit() {
        byte[] largest = jpeg(SantaVillagePhoto.MAX_BYTES);

        assertThat(SantaVillagePhoto.of(JPEG_START).bytes()).containsExactly(JPEG_START);
        assertThat(SantaVillagePhoto.of(largest).size()).isEqualTo(8 * 1024 * 1024);
    }

    @Test
    @DisplayName("받은 배열을 나중에 바꿔도 사진 내용은 바뀌지 않는다")
    void copiesBytes() {
        byte[] bytes = jpeg(4);
        SantaVillagePhoto photo = SantaVillagePhoto.of(bytes);

        bytes[3] = 9;
        photo.bytes()[3] = 9;

        assertThat(photo.bytes()).containsExactly(jpeg(4));
    }

    @ParameterizedTest
    @MethodSource("invalidPhotos")
    @DisplayName("비었거나 JPEG가 아니거나 8MiB를 넘으면 거절한다")
    void rejectsInvalidPhoto(byte[] bytes) {
        assertThatThrownBy(() -> SantaVillagePhoto.of(bytes)).isInstanceOf(SantaVillagePhotoInvalidException.class);
    }

    private static Stream<byte[]> invalidPhotos() {
        return Stream.of(
                null,
                new byte[0],
                new byte[] {(byte) 0xFF, (byte) 0xD8},
                new byte[] {(byte) 0x89, 'P', 'N', 'G'},
                "RIFF0000WEBP".getBytes(StandardCharsets.US_ASCII),
                new byte[] {(byte) 0xFF, (byte) 0xD8, 0x00},
                jpeg(SantaVillagePhoto.MAX_BYTES + 1)
        );
    }

    private static byte[] jpeg(int length) {
        byte[] bytes = new byte[length];
        System.arraycopy(JPEG_START, 0, bytes, 0, Math.min(length, JPEG_START.length));
        Arrays.fill(bytes, Math.min(length, JPEG_START.length), length, (byte) 1);
        return bytes;
    }
}
