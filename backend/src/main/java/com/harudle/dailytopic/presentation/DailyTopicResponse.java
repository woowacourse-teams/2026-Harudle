package com.harudle.dailytopic.presentation;

import java.time.LocalDate;

record DailyTopicResponse(LocalDate date, String topic, String message) {
}
