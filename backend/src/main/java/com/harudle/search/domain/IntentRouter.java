package com.harudle.search.domain;

/**
 * 질의 벡터가 공감 예시 쪽으로 충분히 가까운지 가른다.
 *
 * <p>공감 예시 평균 벡터와의 코사인 유사도에서 그 외 예시 평균 벡터와의 코사인 유사도를 뺀 값이 문턱값보다 크면 공감이다.
 * 평균 벡터와 문턱값은 search-lab(router/examples.tsv, router/policy.json)에서 만들었다. 공감을 놓치면 지금 검색 결과가 나가고,
 * 잘못 보내면 재정렬 시간만 더 들기 때문에 잘못 보내는 비율(10%)을 기준으로 문턱값을 정했다.
 */
public class IntentRouter {

    private final float[] empathy;
    private final float[] other;
    private final double threshold;

    public IntentRouter(float[] empathy, float[] other, double threshold) {
        if (empathy.length == 0 || empathy.length != other.length) {
            throw new IllegalArgumentException("공감 벡터와 그 외 벡터의 길이가 같아야 합니다.");
        }
        this.empathy = normalized(empathy);
        this.other = normalized(other);
        this.threshold = threshold;
    }

    public double margin(float[] queryVector) {
        if (queryVector.length != empathy.length) {
            throw new IllegalArgumentException("질의 벡터 길이가 다릅니다.");
        }
        float[] query = normalized(queryVector);
        return dot(query, empathy) - dot(query, other);
    }

    public boolean isEmpathy(float[] queryVector) {
        return margin(queryVector) > threshold;
    }

    private static double dot(float[] a, float[] b) {
        double sum = 0;
        for (int i = 0; i < a.length; i++) {
            sum += (double) a[i] * b[i];
        }
        return sum;
    }

    private static float[] normalized(float[] vector) {
        double length = Math.sqrt(dot(vector, vector));
        if (length == 0) {
            throw new IllegalArgumentException("길이가 0인 벡터는 비교할 수 없습니다.");
        }
        float[] out = new float[vector.length];
        for (int i = 0; i < vector.length; i++) {
            out[i] = (float) (vector[i] / length);
        }
        return out;
    }
}
