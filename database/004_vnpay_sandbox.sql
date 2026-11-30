-- Additive migration; does not change existing bookings or extend seat holds.
CREATE TABLE IF NOT EXISTS vnpay_attempts (
  txn_ref VARCHAR(40) NOT NULL PRIMARY KEY,
  payment_id BIGINT UNSIGNED NOT NULL,
  pay_url TEXT NOT NULL,
  expires_at DATETIME NOT NULL,
  processing_status ENUM('pending','applied','failed','needs_review') NOT NULL DEFAULT 'pending',
  gateway_transaction VARCHAR(100) NULL,
  response_code VARCHAR(2) NULL,
  gateway_status VARCHAR(2) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notified_at DATETIME NULL,
  UNIQUE KEY uq_vnpay_payment (payment_id),
  UNIQUE KEY uq_vnpay_gateway_transaction (gateway_transaction),
  CONSTRAINT fk_vnpay_payment FOREIGN KEY (payment_id) REFERENCES payments(id)
) ENGINE=InnoDB;
