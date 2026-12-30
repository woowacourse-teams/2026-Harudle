package com.harudle.search.infrastructure;

import java.util.Arrays;
import java.util.EnumSet;
import java.util.Set;
import org.apache.lucene.analysis.Analyzer;
import org.apache.lucene.analysis.ko.KoreanAnalyzer;
import org.apache.lucene.analysis.ko.KoreanPartOfSpeechStopFilter;
import org.apache.lucene.analysis.ko.KoreanTokenizer.DecompoundMode;
import org.apache.lucene.analysis.ko.POS;

/**
 * Nori 분석기 설정.
 *
 * <p>extraStopTags는 Nori 기본 버릴 품사 목록에 더해 버릴 품사다.
 */
public record KoreanAnalyzerSettings(DecompoundMode decompoundMode, Set<POS.Tag> extraStopTags) {

    /**
     * 복합명사는 쪼갠 조각만 남기고, 보조 용언과 의존명사도 버린다.
     */
    public static final KoreanAnalyzerSettings DEFAULT = new KoreanAnalyzerSettings(
            DecompoundMode.DISCARD, Set.of(POS.Tag.VX, POS.Tag.NNB));

    public KoreanAnalyzerSettings {
        extraStopTags = Set.copyOf(extraStopTags);
    }

    public static KoreanAnalyzerSettings parse(String spec) {
        String[] parts = spec.split(":", 2);
        DecompoundMode mode = DecompoundMode.valueOf(parts[0].trim());
        if (parts.length == 1 || parts[1].isBlank()) {
            return new KoreanAnalyzerSettings(mode, Set.of());
        }
        Set<POS.Tag> tags = EnumSet.noneOf(POS.Tag.class);
        Arrays.stream(parts[1].split(","))
                .map(tag -> POS.Tag.valueOf(tag.trim()))
                .forEach(tags::add);
        return new KoreanAnalyzerSettings(mode, tags);
    }

    public Analyzer createAnalyzer() {
        Set<POS.Tag> stopTags = EnumSet.copyOf(KoreanPartOfSpeechStopFilter.DEFAULT_STOP_TAGS);
        stopTags.addAll(extraStopTags);
        return new KoreanAnalyzer(null, decompoundMode, stopTags, false);
    }
}
