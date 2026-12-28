-- Resource Governor, stage C: provider capacity and admission of model calls. Additive.

-- What a provider allows, per model ('*' = every model of the provider without its own row).
CREATE TABLE provider_limit (
  provider_id  text NOT NULL REFERENCES provider (id),
  model_id     text NOT NULL DEFAULT '*',
  requests_per_minute      integer CHECK (requests_per_minute > 0),
  input_tokens_per_minute  bigint  CHECK (input_tokens_per_minute > 0),
  output_tokens_per_minute bigint  CHECK (output_tokens_per_minute > 0),
  max_concurrent           integer CHECK (max_concurrent > 0),
  -- Where the numbers came from, so an estimate is never mistaken for a fact.
  confidence   text NOT NULL CHECK (confidence IN ('provider_documented', 'observed', 'manual_estimate')),
  source_note  text NOT NULL,
  -- Set when the provider itself said "slow down". No call is admitted before this time.
  cooldown_until timestamptz,
  consecutive_rate_limits integer NOT NULL DEFAULT 0,
  updated_by   uuid NOT NULL REFERENCES actor (id),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider_id, model_id)
);

-- One admitted model call. Kept for the sliding one-minute window, then irrelevant.
CREATE TABLE admission (
  id           uuid PRIMARY KEY,
  provider_id  text NOT NULL,
  model_id     text NOT NULL,
  limit_model  text NOT NULL,
  project_id   uuid NOT NULL REFERENCES project (id),
  actor_id     uuid NOT NULL REFERENCES actor (id),
  priority     text NOT NULL CHECK (priority IN ('critical', 'high', 'normal', 'low', 'background')),
  input_tokens  bigint NOT NULL DEFAULT 0,
  output_tokens bigint NOT NULL DEFAULT 0,
  admitted_at  timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  finished_at  timestamptz,
  outcome      text CHECK (outcome IN ('ok', 'rate_limited', 'error'))
);
CREATE INDEX admission_window ON admission (provider_id, limit_model, admitted_at);
