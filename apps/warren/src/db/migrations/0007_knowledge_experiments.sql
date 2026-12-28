-- Knowledge records and experiments. Additive.

-- A structured, reproducible experiment. The plan is fixed once it starts.
CREATE TABLE experiment (
  id           uuid PRIMARY KEY,
  project_id   uuid NOT NULL REFERENCES project (id),
  title        text NOT NULL,
  hypothesis   text NOT NULL,
  baseline     text NOT NULL,
  variables    text NOT NULL,
  environment  text NOT NULL,
  metrics      text NOT NULL,
  expected     text NOT NULL,
  planned_repetitions integer NOT NULL CHECK (planned_repetitions >= 1),
  state        text NOT NULL DEFAULT 'planned'
               CHECK (state IN ('planned', 'running', 'completed', 'abandoned')),
  repetitions  integer CHECK (repetitions >= 1),
  result       text,
  interpretation text,
  reproduce    text,
  hypothesis_held boolean,
  closing_note text,
  created_by   uuid NOT NULL REFERENCES actor (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  started_at   timestamptz,
  finished_at  timestamptz,
  CHECK (state <> 'completed' OR (repetitions IS NOT NULL AND result IS NOT NULL
         AND interpretation IS NOT NULL AND reproduce IS NOT NULL AND hypothesis_held IS NOT NULL))
);
CREATE INDEX experiment_project ON experiment (project_id, created_at);

-- A claim about the project, with where it came from and how far it has been checked.
CREATE TABLE knowledge (
  id           uuid PRIMARY KEY,
  project_id   uuid NOT NULL REFERENCES project (id),
  statement    text NOT NULL,
  tags         text[] NOT NULL DEFAULT '{}',
  -- observed: someone noticed it. proposed: put forward with evidence.
  -- verified: a person checked the evidence. rejected / superseded: no longer held.
  status       text NOT NULL DEFAULT 'observed'
               CHECK (status IN ('observed', 'proposed', 'verified', 'rejected', 'superseded')),
  evidence     jsonb NOT NULL DEFAULT '[]',
  supersedes   uuid REFERENCES knowledge (id),
  superseded_by uuid REFERENCES knowledge (id),
  author_id    uuid NOT NULL REFERENCES actor (id),
  task_id      uuid REFERENCES task (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  decided_by   uuid REFERENCES actor (id),
  decided_at   timestamptz,
  decision_note text,
  CHECK (supersedes IS NULL OR supersedes <> id)
);
CREATE INDEX knowledge_project ON knowledge (project_id, status, created_at);
CREATE INDEX knowledge_tags ON knowledge USING gin (tags);
