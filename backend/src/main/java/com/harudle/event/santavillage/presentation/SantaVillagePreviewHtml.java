package com.harudle.event.santavillage.presentation;

import com.harudle.event.santavillage.service.dto.SantaVillageView;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import org.springframework.web.util.HtmlUtils;

/** 공유 수집기에 주는 HTML. 주인의 공개 닉네임과 편지 수만 넣고 편지 내용은 넣지 않는다. */
final class SantaVillagePreviewHtml {

    private static final String REDIRECT_SCRIPT = "const target = new URL(document.querySelector('link[rel=canonical]').href);"
            + "if (target.origin !== window.location.origin || target.pathname !== window.location.pathname) {"
            + "target.search = window.location.search; target.hash = window.location.hash;"
            + "window.location.replace(target.href);}";

    private SantaVillagePreviewHtml() {
    }

    static String contentSecurityPolicy() {
        try {
            String hash = Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256")
                    .digest(REDIRECT_SCRIPT.getBytes(StandardCharsets.UTF_8)));
            return "default-src 'none'; script-src 'sha256-" + hash
                    + "'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("산타마을 공유 페이지 보안 정책을 만들 수 없습니다.", exception);
        }
    }

    static String render(SantaVillageView village, URI villageUrl, URI imageUrl) {
        String title = escape(village.ownerNickname() == null
                ? "하루들 산타마을" : village.ownerNickname() + "의 산타마을");
        String description = escape(village.letterCount() == 0
                ? "첫 네컷만화 편지를 기다리고 있어요"
                : "네컷만화 편지가 %d통 쌓였어요. %d번째 편지를 써 주세요"
                        .formatted(village.letterCount(), village.letterCount() + 1));
        String page = escape(villageUrl.toASCIIString());
        String image = escape(imageUrl.toASCIIString());
        return """
                <!doctype html>
                <html lang="ko">
                <head>
                  <meta charset="UTF-8">
                  <meta name="viewport" content="width=device-width, initial-scale=1.0">
                  <title>%s</title>
                  <link rel="canonical" href="%s">
                  <meta name="description" content="%s">
                  <meta property="og:type" content="website">
                  <meta property="og:site_name" content="하루들">
                  <meta property="og:title" content="%s">
                  <meta property="og:description" content="%s">
                  <meta property="og:url" content="%s">
                  <meta property="og:image" content="%s">
                  <meta property="og:image:type" content="image/jpeg">
                  <meta property="og:image:width" content="1200">
                  <meta property="og:image:height" content="630">
                  <meta property="og:image:alt" content="편지를 든 곰 인형과 크리스마스 트리, 눈 덮인 작은 집">
                  <meta name="twitter:card" content="summary_large_image">
                  <meta name="twitter:title" content="%s">
                  <meta name="twitter:description" content="%s">
                  <meta name="twitter:image" content="%s">
                </head>
                <body>
                  <p><a href="%s">하루들 산타마을 구경하기</a></p>
                  <script>%s</script>
                </body>
                </html>
                """.formatted(title, page, description, title, description, page, image,
                title, description, image, page, REDIRECT_SCRIPT);
    }

    private static String escape(String value) {
        return HtmlUtils.htmlEscape(value, StandardCharsets.UTF_8.name());
    }
}
