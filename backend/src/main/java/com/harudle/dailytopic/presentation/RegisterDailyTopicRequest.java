package com.harudle.dailytopic.presentation;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

record RegisterDailyTopicRequest(
        @NotBlank(message = "추천 주제는 필수입니다.")
        @Size(max = 100, message = "추천 주제는 100자 이하여야 합니다.")
        String topic,
        @NotBlank(message = "알림 문구는 필수입니다.")
        @Size(max = 200, message = "알림 문구는 200자 이하여야 합니다.")
        String message
) {
}
