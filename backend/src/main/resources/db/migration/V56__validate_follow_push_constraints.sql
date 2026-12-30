ALTER TABLE notification_outbox
    VALIDATE CONSTRAINT ck_notification_outbox_target,
    VALIDATE CONSTRAINT fk_notification_outbox_follow_actor;
