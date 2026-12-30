package com.harudle.event.santavillage.service.dto;

import java.time.OffsetDateTime;
import java.util.List;

public record Mailbox(boolean opened, OffsetDateTime opensAt, List<MailboxLetter> letters) {
}
