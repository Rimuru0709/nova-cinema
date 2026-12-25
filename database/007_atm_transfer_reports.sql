CREATE TABLE IF NOT EXISTS atm_transfer_reports (
  payment_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  transfer_note VARCHAR(140) NULL,
  bank_name VARCHAR(100) NULL,
  card_last4 CHAR(4) NULL,
  cardholder_name VARCHAR(100) NULL,
  contact_phone VARCHAR(20) NOT NULL,
  CONSTRAINT fk_atm_report_payment FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
