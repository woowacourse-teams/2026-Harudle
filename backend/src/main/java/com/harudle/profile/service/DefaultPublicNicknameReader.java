package com.harudle.profile.service;

import com.harudle.profile.repository.PublicProfileQueryRepository;
import com.harudle.profile.service.port.PublicNicknameReader;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
public class DefaultPublicNicknameReader implements PublicNicknameReader {

    private final PublicProfileQueryRepository repository;

    public DefaultPublicNicknameReader(PublicProfileQueryRepository repository) {
        this.repository = repository;
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<String> findNickname(UUID userId) {
        Objects.requireNonNull(userId, "userId는 필수입니다.");
        return repository.findPublicNickname(userId);
    }
}
