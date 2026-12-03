package com.harudle.search.service.port;

import java.util.List;

public interface EmpathyReranker {

    /**
     * 만화 글마다 검색어의 마음이나 처지와 얼마나 같은지 0~10점을 받는다. 돌려주는 점수는 넣은 순서와 같고 개수도 같다.
     * 실패하거나 개수가 다르면 예외를 던진다.
     */
    List<Integer> score(String query, List<String> documents);
}
