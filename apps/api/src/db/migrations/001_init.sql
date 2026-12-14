-- SMQR platform schema v1. PostgreSQL 15+.
-- Money is stored as BIGINT whole UGX (UGX has no minor unit in practice; MarzPay takes whole units).
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone         text NOT NULL UNIQUE CHECK (phone ~ '^\+[0-9]{10,15}$'),
  display_name  text CHECK (char_length(display_name) <= 80),
  role          text NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','merchant','admin')),
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active','locked')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Refresh tokens: only a SHA-256 hash is stored. family_id groups a rotation chain for reuse detection.
CREATE TABLE refresh_tokens (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id    uuid NOT NULL,
  token_hash   bytea NOT NULL UNIQUE,
  device_name  text,
  expires_at   timestamptz NOT NULL,
  used_at      timestamptz,
  revoked_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON refresh_tokens (family_id);

CREATE TABLE push_tokens (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, token)
);

CREATE SEQUENCE merchant_code_seq START 100;

CREATE TABLE merchants (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code               text NOT NULL UNIQUE DEFAULT ('MRC' || lpad(nextval('merchant_code_seq')::text, 6, '0')),
  owner_user_id      uuid NOT NULL REFERENCES users(id),
  trading_name       text NOT NULL CHECK (char_length(trading_name) BETWEEN 2 AND 25),
  legal_name         text CHECK (char_length(legal_name) <= 120),      -- from URSB / NIN, set by KYC reviewer
  registration_no    text,
  kind               text NOT NULL DEFAULT 'fixed' CHECK (kind IN ('fixed','mobile')),
  tier               text NOT NULL DEFAULT 'standard' CHECK (tier IN ('standard','static_only')),
  status             text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended')),
  photo_url          text,                                               -- taken by field agent, not uploaded by merchant
  payout_phone       text NOT NULL CHECK (payout_phone ~ '^\+[0-9]{10,15}$'),
  alert_phone        text NOT NULL CHECK (alert_phone ~ '^\+[0-9]{10,15}$'),
  verified_at        timestamptz,
  verified_by        uuid REFERENCES users(id),
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON merchants (owner_user_id);

CREATE TABLE tills (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id   uuid NOT NULL REFERENCES merchants(id),
  label         text NOT NULL CHECK (label ~ '^[A-Za-z0-9-]{1,12}$'),
  city          text NOT NULL CHECK (char_length(city) BETWEEN 2 AND 15),
  area          text CHECK (char_length(area) <= 40),
  mcc           text NOT NULL DEFAULT '5411' CHECK (mcc ~ '^[0-9]{4}$'),
  geohash       text NOT NULL CHECK (geohash ~ '^[0-9b-hjkmnp-z]{7}$'),
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, label)
);

-- Every code the platform signs. nonce is unique across all codes.
CREATE TABLE payment_codes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  till_id       uuid NOT NULL REFERENCES tills(id),
  merchant_id   uuid NOT NULL REFERENCES merchants(id),
  kind          text NOT NULL CHECK (kind IN ('static','dynamic','ussd_otp')),
  nonce         text NOT NULL UNIQUE,
  kid           text,
  amount        bigint CHECK (amount IS NULL OR amount > 0),
  reference     text,
  otp_hash      bytea,
  expires_at    timestamptz NOT NULL,
  state         text NOT NULL DEFAULT 'issued' CHECK (state IN ('issued','consumed','revoked')),
  consumed_at   timestamptz,
  payload       text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'static') = (amount IS NULL)),
  CHECK ((kind = 'ussd_otp') = (otp_hash IS NOT NULL))
);
CREATE INDEX ON payment_codes (merchant_id, kind, state);
CREATE UNIQUE INDEX payment_codes_live_otp ON payment_codes (merchant_id, otp_hash) WHERE kind = 'ussd_otp' AND state = 'issued';

CREATE TABLE payments (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),   -- also the provider reference (UUID v4)
  code_id            uuid NOT NULL REFERENCES payment_codes(id),
  merchant_id        uuid NOT NULL REFERENCES merchants(id),
  till_id            uuid NOT NULL REFERENCES tills(id),
  payer_user_id      uuid REFERENCES users(id),
  payer_phone        text NOT NULL CHECK (payer_phone ~ '^\+[0-9]{10,15}$'),
  amount             bigint NOT NULL CHECK (amount > 0),
  fee                bigint NOT NULL DEFAULT 0 CHECK (fee >= 0 AND fee < amount),
  currency           text NOT NULL DEFAULT 'UGX',
  status             text NOT NULL DEFAULT 'initiated' CHECK (status IN ('initiated','pending','succeeded','failed','held','reversed')),
  provider           text NOT NULL,
  provider_txn_id    text,
  idempotency_key    text NOT NULL,
  location_check     text NOT NULL DEFAULT 'unchecked' CHECK (location_check IN ('match','mismatch','unchecked')),
  confirmed_shop     boolean NOT NULL,
  payer_area5        text CHECK (payer_area5 ~ '^[0-9b-hjkmnp-z]{5}$'),  -- coarse (~5 km) cell, only for "paid but got nothing" reports
  failure_reason     text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  completed_at       timestamptz,
  UNIQUE (payer_phone, idempotency_key)
);
CREATE INDEX ON payments (merchant_id, created_at DESC);
CREATE INDEX ON payments (status, created_at) WHERE status IN ('initiated','pending');
CREATE UNIQUE INDEX ON payments (provider, provider_txn_id) WHERE provider_txn_id IS NOT NULL;

-- Double-entry ledger. Positive amount = debit, negative = credit. Each entry sums to zero.
CREATE TABLE ledger_accounts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind        text NOT NULL CHECK (kind IN ('provider_clearing','merchant_payable','platform_fees','payout_clearing','dispute_hold')),
  merchant_id uuid REFERENCES merchants(id),
  UNIQUE NULLS NOT DISTINCT (kind, merchant_id)
);
CREATE TABLE journal_entries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id  uuid REFERENCES payments(id),
  payout_id   uuid,
  memo        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE postings (
  id          bigserial PRIMARY KEY,
  entry_id    uuid NOT NULL REFERENCES journal_entries(id),
  account_id  uuid NOT NULL REFERENCES ledger_accounts(id),
  amount      bigint NOT NULL CHECK (amount <> 0)
);
CREATE INDEX ON postings (account_id);

CREATE FUNCTION check_entry_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT coalesce(sum(amount),0) FROM postings WHERE entry_id = NEW.entry_id) <> 0 THEN
    RAISE EXCEPTION 'journal entry % does not balance', NEW.entry_id;
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER postings_balanced AFTER INSERT ON postings
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_entry_balanced();

-- Ledger rows are append-only.
CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'append-only table %', TG_TABLE_NAME; END $$;
CREATE TRIGGER postings_append_only BEFORE UPDATE OR DELETE ON postings FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER entries_append_only BEFORE UPDATE OR DELETE ON journal_entries FOR EACH ROW EXECUTE FUNCTION forbid_change();

CREATE TABLE payouts (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id      uuid NOT NULL REFERENCES merchants(id),
  amount           bigint NOT NULL CHECK (amount > 0),
  phone            text NOT NULL,
  status           text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','pending','succeeded','failed')),
  provider         text NOT NULL,
  provider_txn_id  text,
  idempotency_key  text NOT NULL,
  failure_reason   text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, idempotency_key)
);

-- Raw provider callbacks. event_key makes at-least-once delivery idempotent.
CREATE TABLE webhook_events (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider      text NOT NULL,
  event_key     text NOT NULL,
  event_type    text NOT NULL,
  body          jsonb NOT NULL,
  received_at   timestamptz NOT NULL DEFAULT now(),
  processed_at  timestamptz,
  outcome       text,
  UNIQUE (provider, event_key)
);

CREATE TABLE fraud_reports (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind           text NOT NULL CHECK (kind IN ('wrong_shop','not_this_shop','paid_got_nothing')),
  reporter_id    uuid REFERENCES users(id),
  payment_id     uuid REFERENCES payments(id),
  merchant_id    uuid REFERENCES merchants(id),   -- the merchant that was paid / scanned
  victim_merchant_id uuid REFERENCES merchants(id), -- the shop the customer was actually at, if known
  details        text CHECK (char_length(details) <= 500),
  status         text NOT NULL DEFAULT 'open' CHECK (status IN ('open','confirmed','dismissed')),
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel     text NOT NULL CHECK (channel IN ('sms','push')),
  recipient   text NOT NULL,
  body        text NOT NULL,
  status      text NOT NULL DEFAULT 'queued',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  actor_id    uuid,
  action      text NOT NULL,
  subject     text,
  detail      jsonb,
  ip          inet,
  created_at  timestamptz NOT NULL DEFAULT now()
);
