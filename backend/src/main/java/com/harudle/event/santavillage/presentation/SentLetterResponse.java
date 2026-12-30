package com.harudle.event.santavillage.presentation;

import com.harudle.event.santavillage.domain.VillagePiece;
import java.util.UUID;

record SentLetterResponse(UUID letterId, VillagePiece piece) {
}
