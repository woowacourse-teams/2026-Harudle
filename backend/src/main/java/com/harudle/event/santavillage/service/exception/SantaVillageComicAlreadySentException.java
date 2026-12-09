package com.harudle.event.santavillage.service.exception;

public final class SantaVillageComicAlreadySentException extends RuntimeException {
    public SantaVillageComicAlreadySentException() {
        super("이 네컷만화는 이미 다른 마을에 보냈습니다.");
    }
}
