package com.harudle.feed.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import com.harudle.category.service.port.CategoryReader;
import com.harudle.feed.service.exception.FeedIntegrationUnavailableException;
import com.harudle.feed.service.port.FeedLikeReader;
import com.harudle.profile.service.port.PublicProfileReader;
import com.harudle.push.service.port.FeedPushOutbox;
import com.harudle.search.service.port.FeedSearchOutbox;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;

class FeedCollaboratorsTest {

    @Test
    void allowsConstructionBeforeOtherDomainsAreIntegratedButRejectsTheirUse() {
        var beans = new DefaultListableBeanFactory();
        FeedCollaborators collaborators = collaborators(beans);
        assertThatThrownBy(collaborators::categories).isInstanceOf(FeedIntegrationUnavailableException.class);
        assertThatThrownBy(collaborators::profiles).isInstanceOf(FeedIntegrationUnavailableException.class);
        assertThatThrownBy(collaborators::likes).isInstanceOf(FeedIntegrationUnavailableException.class);
    }

    @Test
    void connectsRegisteredImplementationUsingExistingPort() {
        var beans = new DefaultListableBeanFactory();
        CategoryReader reader = mock(CategoryReader.class);
        beans.registerSingleton("categories", reader);
        assertThat(collaborators(beans).categories()).isSameAs(reader);
    }

    @Test
    void skipsReservationAndCancellationWhenPushAdapterIsMissing() {
        FeedPushOutbox outbox = collaborators(new DefaultListableBeanFactory()).pushOutbox();
        UUID feedId = UUID.randomUUID();
        var event = new FeedPushOutbox.FeedPublished(UUID.randomUUID(), feedId, Instant.now());

        assertThat(outbox.enqueuePublished(event)).isZero();
        assertThat(outbox.cancelUnsentByFeed(feedId)).isZero();
    }

    @Test
    void usesRegisteredPushAdapterAfterPreviouslyFallingBack() {
        var beans = new DefaultListableBeanFactory();
        FeedCollaborators collaborators = collaborators(beans);
        collaborators.pushOutbox();
        FeedPushOutbox outbox = mock(FeedPushOutbox.class);
        beans.registerSingleton("pushOutbox", outbox);

        assertThat(collaborators.pushOutbox()).isSameAs(outbox);
    }

    @Test
    void skipsSearchOutboxWhenAdapterIsMissing() {
        FeedSearchOutbox outbox = collaborators(new DefaultListableBeanFactory()).searchOutbox();

        assertThatCode(() -> outbox.enqueueIndex(UUID.randomUUID())).doesNotThrowAnyException();
        assertThatCode(() -> outbox.enqueueDelete(UUID.randomUUID())).doesNotThrowAnyException();
    }

    @Test
    void usesRegisteredSearchOutbox() {
        var beans = new DefaultListableBeanFactory();
        FeedSearchOutbox outbox = mock(FeedSearchOutbox.class);
        beans.registerSingleton("searchOutbox", outbox);

        assertThat(collaborators(beans).searchOutbox()).isSameAs(outbox);
    }

    private FeedCollaborators collaborators(DefaultListableBeanFactory beans) {
        return new FeedCollaborators(beans.getBeanProvider(CategoryReader.class),
                beans.getBeanProvider(PublicProfileReader.class), beans.getBeanProvider(FeedLikeReader.class),
                beans.getBeanProvider(FeedPushOutbox.class), beans.getBeanProvider(FeedSearchOutbox.class));
    }
}
