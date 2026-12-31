package com.harudle.support;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import org.junit.jupiter.api.condition.DisabledOnOs;
import org.junit.jupiter.api.condition.OS;

/** 운영 서버와 같은 POSIX 파일 권한이 필요한 테스트다. 이를 지원하지 않는 Windows에서만 건너뛴다. */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
@DisabledOnOs(value = OS.WINDOWS, disabledReason = "POSIX 파일 권한이 필요합니다.")
public @interface RequiresPosixFileSystem {
}
