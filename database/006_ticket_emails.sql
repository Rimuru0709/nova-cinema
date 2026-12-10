-- Run before enabling MAIL_ENABLED. Existing bookings are not emailed retroactively.
CREATE TABLE IF NOT EXISTS ticket_emails (
  booking_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  recipient VARCHAR(254) NOT NULL,
  message_key CHAR(36) NOT NULL,
  status ENUM('queued','sending','sent','failed','cancelled') NOT NULL DEFAULT 'queued',
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  next_attempt_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  lease_until DATETIME NULL,
  lease_token CHAR(36) NULL,
  last_error VARCHAR(60) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at DATETIME NULL,
  KEY idx_ticket_email_queue (status, next_attempt_at),
  CONSTRAINT fk_ticket_email_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
) ENGINE=InnoDB;
