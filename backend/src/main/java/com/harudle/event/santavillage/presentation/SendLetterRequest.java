package com.harudle.event.santavillage.presentation;

import com.harudle.common.validation.CodePointLength;
import com.harudle.common.validation.WellFormedUnicode;
import com.harudle.event.santavillage.domain.LetterPiece;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

record SendLetterRequest(
        @NotBlank(message = "보내는 사람 이름은 필수입니다.")
        @WellFormedUnicode
        @CodePointLength(max = 12, message = "보내는 사람 이름은 {max}자 이하여야 합니다.")
        String senderName,

        @NotNull(message = "네컷만화 생성 ID는 필수입니다.")
        UUID generationId,

        @NotNull(message = "조각은 필수입니다.")
        LetterPiece piece
) {

    @Override
    public String toString() {
        return "SendLetterRequest[senderName=<redacted>, generationId=" + generationId + "]";
    }
}
