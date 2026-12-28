-- Bunny Warren foundation schema. Additive; never edit after it has been applied.

CREATE TABLE actor (
  id          uuid PRIMARY KEY,
  kind        text NOT NULL CHECK (kind IN ('human', 'agent', 'worker', 'service')),
  name        text NOT NULL UNIQUE,
  is_admin    boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz
);

-- Only the sha256 of a token is stored. The token itself is shown once, at creation.
CREATE TABLE actor_token (
  token_sha256 text PRIMARY KEY CHECK (token_sha256 ~ '^[0-9a-f]{64}$'),
  actor_id     uuid NOT NULL REFERENCES actor (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz,
  revoked_at   timestamptz
);

CREATE TABLE project (
  id         uuid PRIMARY KEY,
  slug       text NOT NULL UNIQUE,
  name       text NOT NULL,
  created_by uuid NOT NULL REFERENCES actor (id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE membership (
  project_id uuid NOT NULL REFERENCES project (id),
  actor_id   uuid NOT NULL REFERENCES actor (id),
  role       text NOT NULL CHECK (role IN ('owner', 'member', 'reader')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, actor_id)
);

-- Immutable record of everything that happened. `id` is the idempotency key.
CREATE TABLE event_log (
  seq            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id             uuid NOT NULL UNIQUE,
  project_id     uuid NOT NULL REFERENCES project (id),
  type           text NOT NULL,
  schema_version integer NOT NULL,
  occurred_at    timestamptz NOT NULL,
  actor_id       uuid NOT NULL REFERENCES actor (id),
  correlation_id uuid NOT NULL,
  causation_id   uuid,
  envelope       jsonb NOT NULL,
  recorded_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX event_log_project_seq ON event_log (project_id, seq);
CREATE INDEX event_log_correlation ON event_log (correlation_id);

CREATE FUNCTION event_log_is_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'event_log is append-only';
END $$;
CREATE TRIGGER event_log_no_update BEFORE UPDATE OR DELETE ON event_log
  FOR EACH ROW EXECUTE FUNCTION event_log_is_append_only();

-- Events not yet handed to the broker. Written in the same transaction as event_log.
CREATE TABLE outbox (
  seq          bigint PRIMARY KEY REFERENCES event_log (seq),
  published_at timestamptz
);
CREATE INDEX outbox_pending ON outbox (seq) WHERE published_at IS NULL;

-- One row per (consumer, event) that has been handled: the consumer-side dedupe barrier.
CREATE TABLE processed_event (
  consumer     text NOT NULL,
  event_id     uuid NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (consumer, event_id)
);
