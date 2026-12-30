package com.harudle.search.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.harudle.search.domain.SearchDocument.VlmDescription;
import com.harudle.search.service.FeedSearchIndexer.Action;
import com.harudle.search.service.port.FeedImage;
import com.harudle.search.service.port.FeedImageReader;
import com.harudle.search.service.port.FeedSearchDocumentStore;
import com.harudle.search.service.port.ImageDescriber;
import com.harudle.search.service.port.ImageDescriber.DescribedImage;
import com.harudle.search.service.port.TextEmbedder;
import com.harudle.search.service.port.TextEmbedder.EmbeddedText;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class FeedSearchIndexerTest {

    private static final UUID FEED = UUID.randomUUID();
    private static final FeedImage IMAGE = new FeedImage(new byte[] {1, 2}, "image/webp");
    private static final VlmDescription VLM = new VlmDescription(List.of("우산"), List.of(), List.of("걷기"),
            "비 오는 길을 걷는다.", List.of("차분함"), List.of(), List.of("평온"), List.of("출근 중"));
    private static final DescribedImage DESCRIBED = new DescribedImage(VLM, "gpt-6-luna", "hash");

    @Mock private FeedSearchDocumentStore documents;
    @Mock private FeedImageReader images;
    @Mock private ImageDescriber describer;
    @Mock private TextEmbedder embedder;
    private SearchIndexRefreshSignal refresh;
    private FeedSearchIndexer indexer;

    @BeforeEach
    void setUp() {
        refresh = new SearchIndexRefreshSignal();
        indexer = new FeedSearchIndexer(documents, images, describer, embedder, refresh);
    }

    @Test
    @DisplayName("공개 피드는 그림 설명과 임베딩을 만들어 저장하고 색인 갱신을 표시한다")
    void indexesPublicFeed() {
        EmbeddedText embedded = new EmbeddedText(new float[] {0.1f}, "text-embedding-3-small");
        when(documents.findIndexableImageKey(FEED)).thenReturn(Optional.of("generated/a.webp"));
        when(images.read("generated/a.webp")).thenReturn(IMAGE);
        when(describer.describe(IMAGE)).thenReturn(DESCRIBED);
        when(embedder.embed(EmbeddingText.of(VLM))).thenReturn(embedded);

        indexer.process(FEED, Action.INDEX);

        verify(documents).save(FEED, DESCRIBED, embedded, EmbeddingText.VERSION);
        assertThat(refresh.consume()).isTrue();
    }

    @Test
    @DisplayName("공개가 아닌 피드는 외부 AI를 부르지 않고 문서 줄만 지운다")
    void skipsNonPublicFeedWithoutCallingAi() {
        when(documents.findIndexableImageKey(FEED)).thenReturn(Optional.empty());

        indexer.process(FEED, Action.INDEX);

        verify(documents).delete(FEED);
        verifyNoInteractions(images, describer, embedder);
    }

    @Test
    @DisplayName("삭제할 일은 문서 줄을 지운다")
    void deletesDocument() {
        indexer.process(FEED, Action.DELETE);

        verify(documents).delete(FEED);
        verify(documents, never()).findIndexableImageKey(any());
        verifyNoInteractions(images, describer, embedder);
        assertThat(refresh.consume()).isTrue();
    }

    @Test
    @DisplayName("임베딩이 실패하면 아무것도 저장하지 않고 실패를 알린다")
    void savesNothingWhenEmbeddingFails() {
        when(documents.findIndexableImageKey(FEED)).thenReturn(Optional.of("generated/a.webp"));
        when(images.read("generated/a.webp")).thenReturn(IMAGE);
        when(describer.describe(IMAGE)).thenReturn(DESCRIBED);
        when(embedder.embed(anyString())).thenThrow(new IllegalStateException("embedding down"));

        assertThatThrownBy(() -> indexer.process(FEED, Action.INDEX)).isInstanceOf(IllegalStateException.class);

        verify(documents, never()).save(eq(FEED), any(), any(), any());
        assertThat(refresh.consume()).isFalse();
    }
}
