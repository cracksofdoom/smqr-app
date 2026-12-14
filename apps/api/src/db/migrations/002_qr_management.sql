-- QR code management: printed-sticker designs, who issued and withdrew each code, and indexes for the admin portal.
ALTER TABLE payment_codes
  ADD COLUMN name        text CHECK (char_length(name) BETWEEN 1 AND 40),
  ADD COLUMN design      jsonb,                                   -- how the sticker is printed; never part of the signed payload
  ADD COLUMN issued_by   uuid REFERENCES users(id),
  ADD COLUMN revoked_at  timestamptz,
  ADD COLUMN revoked_by  uuid REFERENCES users(id);

CREATE INDEX ON payment_codes (created_at DESC);
CREATE INDEX ON payment_codes (till_id, kind, state);
CREATE INDEX ON payments (created_at DESC);
CREATE INDEX ON payments (payer_user_id, created_at DESC);
