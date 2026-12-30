package com.harudle.search.infrastructure;

import com.harudle.search.service.port.TextEmbedder;
import java.util.Map;
import tools.jackson.databind.JsonNode;

public class OpenAiTextEmbedder implements TextEmbedder {

    private final OpenAiSearchClient client;
    private final String model;

    public OpenAiTextEmbedder(OpenAiSearchClient client, String model) {
        this.client = client;
        this.model = model;
    }

    @Override
    public EmbeddedText embed(String text) {
        JsonNode response = client.post(OpenAiSearchClient.EMBEDDINGS_URL, Map.of("model", model, "input", text));
        JsonNode values = response.path("data").path(0).path("embedding");
        if (!values.isArray() || values.isEmpty()) {
            throw new OpenAiSearchException("no_embedding");
        }
        float[] vector = new float[values.size()];
        for (int i = 0; i < vector.length; i++) {
            vector[i] = (float) values.get(i).asDouble();
        }

        return new EmbeddedText(vector, response.path("model").asString(model));
    }
}
