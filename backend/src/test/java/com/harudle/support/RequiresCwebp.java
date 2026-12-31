package com.harudle.support;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import org.junit.jupiter.api.condition.EnabledIf;

/** 실제 cwebp로 이미지를 변환하는 테스트다. cwebp가 없는 로컬에서는 건너뛰고 CI에서는 항상 실행한다. */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
@EnabledIf(value = "com.harudle.support.CwebpAvailability#isAvailableOrCi", disabledReason = "cwebp가 필요합니다.")
public @interface RequiresCwebp {
}
