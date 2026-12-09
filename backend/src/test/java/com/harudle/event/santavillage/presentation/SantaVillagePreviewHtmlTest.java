package com.harudle.event.santavillage.presentation;

import static org.assertj.core.api.Assertions.assertThat;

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
    @DisplayName("공개 닉네임이 없으면 하루들 산타마을을 제목으로 쓴다")
    void fallsBackWhenNicknameIsMissing() {
        String html = SantaVillagePreviewHtml.render(village(null, 0), PAGE, IMAGE);

        assertThat(html).contains("<meta property=\"og:title\" content=\"하루들 산타마을\">");
    }

    @Test
    @DisplayName("닉네임은 HTML로 해석되지 않게 이스케이프한다")
    void escapesNickname() {
        String html = SantaVillagePreviewHtml.render(village("<script>\"", 0), PAGE, IMAGE);

        assertThat(html)
                .doesNotContain("<script>\"")
                .contains("<meta property=\"og:title\" content=\"&lt;script&gt;&quot;의 산타마을\">");
    }

    @Test
    @DisplayName("편지가 있으면 쌓인 수와 다음 편지 번호를 알려 준다")
    void describesLetterCount() {
        String html = SantaVillagePreviewHtml.render(village("연준", 3), PAGE, IMAGE);

        assertThat(html)
                .contains("<meta property=\"og:title\" content=\"연준의 산타마을\">")
                .contains("<meta property=\"og:description\" content=\"네컷만화 편지가 3통 쌓였어요. 4번째 편지를 써 주세요\">");
    }

    private static SantaVillageView village(String nickname, int letterCount) {
        return new SantaVillageView(UUID.randomUUID(), nickname, null, List.of(), letterCount, null, null);
    }
}
