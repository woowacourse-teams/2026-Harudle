package com.harudle.event.santavillage.presentation;

import static org.assertj.core.api.Assertions.assertThat;

import com.harudle.event.santavillage.domain.Scenery;
import com.harudle.event.santavillage.service.dto.SantaVillageView;
import java.net.URI;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SantaVillagePreviewHtmlTest {

    private static final URI PAGE = URI.create("https://www.harudle.com/village/1");
    private static final URI IMAGE = URI.create("https://www.harudle.com/api/v1/public/santa-villages/preview-image");

    @Test
    @DisplayName("공개 닉네임이 없으면 친구가 기다린다는 제목을 쓴다")
    void fallsBackWhenNicknameIsMissing() {
        String html = SantaVillagePreviewHtml.render(village(null, 0), PAGE, IMAGE);

        assertThat(html).contains("<meta property=\"og:title\" content=\"친구가 편지를 기다리고 있어요\">");
    }

    @Test
    @DisplayName("닉네임은 HTML로 해석되지 않게 이스케이프한다")
    void escapesNickname() {
        String html = SantaVillagePreviewHtml.render(village("<script>\"", 0), PAGE, IMAGE);

        assertThat(html)
                .doesNotContain("<script>\"")
                .contains("<meta property=\"og:title\" content=\"&lt;script&gt;&quot;님이 편지를 기다리고 있어요\">");
    }

    @Test
    @DisplayName("편지가 있으면 쌓인 수를 알려 준다")
    void describesLetterCount() {
        String html = SantaVillagePreviewHtml.render(village("연준", 3), PAGE, IMAGE);

        assertThat(html)
                .contains("<meta property=\"og:title\" content=\"연준님이 편지를 기다리고 있어요\">")
                .contains("<meta property=\"og:description\" content=\"지금까지 3통이 도착했어요. 편지를 쓰면 마을에 조각이 하나 놓여요\">");
    }

    private static SantaVillageView village(String nickname, int letterCount) {
        return new SantaVillageView(UUID.randomUUID(), nickname, null, List.of(), Scenery.empty(), letterCount, null,
                null);
    }
}
