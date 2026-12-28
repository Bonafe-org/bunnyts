-- Resource Governor, stage A: provider and model registry, price catalogs, usage ledger.
-- Additive.

CREATE TABLE provider (
  id         text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9_-]{0,62}$'),
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE model (
  provider_id text NOT NULL REFERENCES provider (id),
  id          text NOT NULL CHECK (length(id) BETWEEN 1 AND 200),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider_id, id)
);

-- A dated, immutable set of prices. A price change is a new version, never an edit.
CREATE TABLE price_catalog (
  version        integer PRIMARY KEY CHECK (version >= 1),
  effective_from timestamptz NOT NULL,
  currency       text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  source_note    text NOT NULL,
  content_sha256 text NOT NULL,
  created_by     uuid NOT NULL REFERENCES actor (id),
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- Prices in millionths of the currency unit per million tokens.
CREATE TABLE model_price (
  catalog_version integer NOT NULL REFERENCES price_catalog (version),
  provider_id     text NOT NULL,
  model_id        text NOT NULL,
  input_micros_per_mtok       bigint NOT NULL CHECK (input_micros_per_mtok >= 0),
  output_micros_per_mtok      bigint NOT NULL CHECK (output_micros_per_mtok >= 0),
  cache_read_micros_per_mtok  bigint CHECK (cache_read_micros_per_mtok >= 0),
  cache_write_micros_per_mtok bigint CHECK (cache_write_micros_per_mtok >= 0),
  PRIMARY KEY (catalog_version, provider_id, model_id),
  FOREIGN KEY (provider_id, model_id) REFERENCES model (provider_id, id)
);

-- One row per model invocation. `id` is the idempotency key.
CREATE TABLE usage_record (
  id            uuid PRIMARY KEY,
  project_id    uuid NOT NULL REFERENCES project (id),
  -- Not foreign keys: usage of a provider or model nobody registered is still recorded.
  provider_id   text NOT NULL,
  model_id      text NOT NULL,
  account       text,
  agent_id      uuid NOT NULL REFERENCES actor (id),
  runtime       text,
  task_id       uuid REFERENCES task (id),
  execution_id  text,
  request_id    text,
  occurred_at   timestamptz NOT NULL,
  status        text NOT NULL CHECK (status IN ('succeeded', 'failed', 'cancelled')),
  attempt       integer NOT NULL DEFAULT 1 CHECK (attempt >= 1),
  retry_of      uuid,
  -- Token dimensions stay separate. NULL means "the provider did not expose it".
  input_tokens       bigint NOT NULL CHECK (input_tokens >= 0),
  output_tokens      bigint NOT NULL CHECK (output_tokens >= 0),
  cache_read_tokens  bigint NOT NULL DEFAULT 0 CHECK (cache_read_tokens >= 0),
  cache_write_tokens bigint NOT NULL DEFAULT 0 CHECK (cache_write_tokens >= 0),
  reasoning_tokens   bigint CHECK (reasoning_tokens >= 0),
  -- Where the numbers came from. Neither value means "billed".
  source         text NOT NULL CHECK (source IN ('estimated', 'provider_reported')),
  provider_usage jsonb,
  -- Estimated cost, and the catalog that produced it. NULL: no price was known.
  catalog_version       integer REFERENCES price_catalog (version),
  currency              text,
  estimated_cost_micros bigint,
  recorded_by   uuid NOT NULL REFERENCES actor (id),
  recorded_at   timestamptz NOT NULL DEFAULT now(),
  CHECK ((estimated_cost_micros IS NULL) = (catalog_version IS NULL))
);
CREATE INDEX usage_project_time ON usage_record (project_id, occurred_at);
-- A provider request is counted once, even if reported under two ids.
CREATE UNIQUE INDEX usage_provider_request ON usage_record (provider_id, request_id)
  WHERE request_id IS NOT NULL;
