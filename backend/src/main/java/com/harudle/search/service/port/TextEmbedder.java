package com.harudle.search.service.port;

public interface TextEmbedder {

    EmbeddedText embed(String text);

    record EmbeddedText(float[] vector, String model) {
    }
}
