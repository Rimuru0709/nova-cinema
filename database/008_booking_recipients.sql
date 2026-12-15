CREATE TABLE IF NOT EXISTS booking_recipients (
  booking_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  recipient_email VARCHAR(254) NOT NULL,
  recipient_name VARCHAR(100) NOT NULL,
  recipient_phone VARCHAR(20) NULL,
  resend_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
  last_resend_at DATETIME NULL,
  CONSTRAINT fk_booking_recipient FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
