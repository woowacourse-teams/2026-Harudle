package com.harudle.dailytopic.domain;

import java.time.LocalDate;
import java.util.List;

/** 등록된 주제가 없는 날에 쓰는 예비 주제다. 날짜 순서대로 돌아가므로 이틀 연속 같은 주제가 나오지 않는다. */
public record FallbackDailyTopic(String topic, String message) {

    private static final List<FallbackDailyTopic> TOPICS = List.of(
            new FallbackDailyTopic("예상치 못하게 웃었던 순간", "오늘 예상치 못하게 웃었던 순간을 네컷만화로 남겨보세요!"),
            new FallbackDailyTopic("가장 맛있었던 한 입", "오늘 가장 맛있었던 한 입을 네컷만화로 남겨보세요!"),
            new FallbackDailyTopic("고마웠던 사람", "오늘 고마웠던 사람과의 순간을 네컷만화로 남겨보세요!"),
            new FallbackDailyTopic("살짝 당황했던 순간", "오늘 살짝 당황했던 순간을 네컷만화로 남겨보세요!"),
            new FallbackDailyTopic("나를 칭찬하고 싶은 일", "오늘 나를 칭찬하고 싶은 일을 네컷만화로 남겨보세요!"),
            new FallbackDailyTopic("길에서 본 풍경", "오늘 길에서 눈에 띈 풍경을 네컷만화로 남겨보세요!"),
            new FallbackDailyTopic("기억에 남는 대화", "오늘 기억에 남는 대화를 네컷만화로 남겨보세요!"),
            new FallbackDailyTopic("잠깐 쉬어간 시간", "오늘 잠깐 쉬어간 시간을 네컷만화로 남겨보세요!"),
            new FallbackDailyTopic("새롭게 알게 된 것", "오늘 새롭게 알게 된 것을 네컷만화로 남겨보세요!"),
            new FallbackDailyTopic("오늘의 작은 실수", "오늘의 작은 실수를 네컷만화로 웃어넘겨 보세요!")
    );

    public static FallbackDailyTopic of(LocalDate date) {
        return TOPICS.get(Math.floorMod(date.toEpochDay(), TOPICS.size()));
    }
}
