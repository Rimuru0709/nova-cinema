-- Additive migration. Does not replace production data or extend seat holds.
CREATE TABLE IF NOT EXISTS momo_attempts (
  order_id VARCHAR(40) NOT NULL PRIMARY KEY,
  payment_id BIGINT UNSIGNED NOT NULL,
  request_payload JSON NOT NULL,
  pay_url TEXT NULL,
  expires_at DATETIME NOT NULL,
  send_after DATETIME NULL,
  processing_status ENUM('pending','applied','failed','needs_review') NOT NULL DEFAULT 'pending',
  gateway_transaction VARCHAR(100) NULL,
  response_code INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notified_at DATETIME NULL,
  UNIQUE KEY uq_momo_payment (payment_id),
  UNIQUE KEY uq_momo_gateway_transaction (gateway_transaction),
  CONSTRAINT fk_momo_payment FOREIGN KEY (payment_id) REFERENCES payments(id)
) ENGINE=InnoDB;
