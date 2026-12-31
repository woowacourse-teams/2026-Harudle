package com.harudle.support;

import java.io.IOException;

final class CwebpAvailability {

    private CwebpAvailability() {
    }

    /** CI에서 설치가 빠지면 건너뛰지 않고 실패하도록 실행 여부를 확인하지 않는다. */
    static boolean isAvailableOrCi() {
        if (System.getenv("CI") != null) {
            return true;
        }
        try {
            Process process = new ProcessBuilder("cwebp", "-version")
                    .redirectErrorStream(true)
                    .redirectOutput(ProcessBuilder.Redirect.DISCARD)
                    .start();
            return process.waitFor() == 0;
        } catch (IOException exception) {
            return false;
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            return false;
        }
    }
}
