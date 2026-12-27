-- Workers, tasks and leases. Additive.

-- A worker is an actor of kind 'worker' plus what it reported when it last connected.
CREATE TABLE worker (
  actor_id     uuid PRIMARY KEY REFERENCES actor (id),
  labels       text[] NOT NULL DEFAULT '{}',
  slots        integer NOT NULL DEFAULT 1 CHECK (slots BETWEEN 1 AND 64),
  status       text NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'offline')),
  -- Identifies the current connection; a newer connection replaces an older one.
  session_id   uuid,
  connected_at timestamptz,
  last_seen_at timestamptz
);

CREATE TABLE task (
  id                  uuid PRIMARY KEY,
  project_id          uuid NOT NULL REFERENCES project (id),
  kind                text NOT NULL,
  input               jsonb NOT NULL,
  required_labels     text[] NOT NULL DEFAULT '{}',
  state               text NOT NULL DEFAULT 'queued'
    CHECK (state IN ('queued', 'leased', 'running', 'succeeded', 'failed', 'cancelled')),
  -- Incremented on every lease. Doubles as the fencing token of that lease.
  attempt             integer NOT NULL DEFAULT 0,
  max_attempts        integer NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 20),
  cancel_requested_at timestamptz,
  result              jsonb,
  error               text,
  correlation_id      uuid NOT NULL,
  created_by          uuid NOT NULL REFERENCES actor (id),
  created_at          timestamptz NOT NULL DEFAULT now(),
  finished_at         timestamptz
);
CREATE INDEX task_queue ON task (created_at) WHERE state = 'queued';
CREATE INDEX task_project ON task (project_id, created_at);

-- Temporary right of one worker to execute one attempt of a task.
CREATE TABLE lease (
  id         uuid PRIMARY KEY,
  task_id    uuid NOT NULL REFERENCES task (id),
  worker_id  uuid NOT NULL REFERENCES worker (actor_id),
  fencing    integer NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  ended_at   timestamptz,
  end_reason text CHECK (end_reason IN ('completed', 'failed', 'cancelled', 'expired', 'released')),
  CHECK ((ended_at IS NULL) = (end_reason IS NULL)),
  UNIQUE (task_id, fencing)
);
-- At most one live lease per task, enforced by the database.
CREATE UNIQUE INDEX lease_one_active ON lease (task_id) WHERE ended_at IS NULL;
CREATE INDEX lease_worker_active ON lease (worker_id) WHERE ended_at IS NULL;
CREATE INDEX lease_expiry ON lease (expires_at) WHERE ended_at IS NULL;

-- Author of events for things the control plane does by itself (lease expiry, requeue).
-- It has no token and cannot authenticate.
INSERT INTO actor (id, kind, name) VALUES
  ('00000000-0000-7000-8000-000000000001', 'service', 'warren-system');
