-- Resource Governor, stage B: budgets and reservations. Additive.

CREATE TABLE budget (
  id         uuid PRIMARY KEY,
  project_id uuid NOT NULL REFERENCES project (id),
  -- What the limit applies to inside the project.
  scope      text NOT NULL CHECK (scope IN ('project', 'agent', 'task')),
  scope_ref  uuid,
  -- Calendar windows in UTC; 'total' never resets.
  time_window text NOT NULL CHECK (time_window IN ('day', 'week', 'month', 'total')),
  -- 'cost': estimated cost in `currency`. 'tokens': all token dimensions added up.
  metric     text NOT NULL CHECK (metric IN ('cost', 'tokens')),
  currency   text CHECK (currency ~ '^[A-Z]{3}$'),
  soft_limit bigint CHECK (soft_limit >= 0),
  hard_limit bigint NOT NULL CHECK (hard_limit >= 0),
  updated_by uuid NOT NULL REFERENCES actor (id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((scope = 'project') = (scope_ref IS NULL)),
  CHECK ((metric = 'cost') = (currency IS NOT NULL)),
  CHECK (soft_limit IS NULL OR soft_limit <= hard_limit)
);
CREATE UNIQUE INDEX budget_one_per_target
  ON budget (project_id, scope, coalesce(scope_ref, '00000000-0000-0000-0000-000000000000'),
             time_window, metric, coalesce(currency, ''));

-- Capacity set aside for one execution before it spends anything.
CREATE TABLE reservation (
  id           uuid PRIMARY KEY,
  project_id   uuid NOT NULL REFERENCES project (id),
  agent_id     uuid NOT NULL REFERENCES actor (id),
  task_id      uuid REFERENCES task (id),
  execution_id text,
  currency     text CHECK (currency ~ '^[A-Z]{3}$'),
  max_cost_micros bigint CHECK (max_cost_micros >= 0),
  max_tokens      bigint CHECK (max_tokens >= 0),
  state        text NOT NULL DEFAULT 'held' CHECK (state IN ('held', 'settled', 'released')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  closed_at    timestamptz,
  CHECK ((max_cost_micros IS NULL) = (currency IS NULL))
);
CREATE INDEX reservation_held ON reservation (project_id) WHERE state = 'held';

ALTER TABLE usage_record ADD COLUMN reservation_id uuid REFERENCES reservation (id);
CREATE INDEX usage_reservation ON usage_record (reservation_id) WHERE reservation_id IS NOT NULL;
