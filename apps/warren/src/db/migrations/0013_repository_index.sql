-- Repository index: which files a codebase has, what they declare and what they import.
-- No file contents are stored. Additive.

-- A codebase that belongs to a project. A project may have several.
CREATE TABLE repository (
  id          uuid PRIMARY KEY,
  project_id  uuid NOT NULL REFERENCES project (id),
  name        text NOT NULL,
  created_by  uuid NOT NULL REFERENCES actor (id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, name)
);

-- One indexing run. Files it does not see are removed only when it completes.
CREATE TABLE repo_snapshot (
  id              uuid PRIMARY KEY,
  repository_id   uuid NOT NULL REFERENCES repository (id),
  state           text NOT NULL DEFAULT 'building'
                  CHECK (state IN ('building', 'complete', 'abandoned')),
  commit_id       text,
  branch          text,
  started_by      uuid NOT NULL REFERENCES actor (id),
  started_at      timestamptz NOT NULL DEFAULT now(),
  finished_at     timestamptz,
  files_total     integer,
  symbols_total   integer,
  edges_total     integer,
  files_added     integer,
  files_changed   integer,
  files_removed   integer,
  files_unchanged integer,
  CHECK (state = 'building' OR finished_at IS NOT NULL),
  CHECK (state <> 'complete' OR (files_total IS NOT NULL AND symbols_total IS NOT NULL
         AND edges_total IS NOT NULL AND files_added IS NOT NULL AND files_changed IS NOT NULL
         AND files_removed IS NOT NULL AND files_unchanged IS NOT NULL))
);
-- At most one run in progress per repository: a second start resumes the first.
CREATE UNIQUE INDEX repo_snapshot_building ON repo_snapshot (repository_id)
  WHERE state = 'building';
CREATE INDEX repo_snapshot_latest ON repo_snapshot (repository_id, state, finished_at);

-- The current state of one file. Paths compare bytewise, so order and prefix search do
-- not depend on the database's locale.
CREATE TABLE repo_file (
  repository_id uuid NOT NULL REFERENCES repository (id),
  path          text COLLATE "C" NOT NULL,
  content_hash  text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  bytes         bigint NOT NULL CHECK (bytes >= 0),
  language      text NOT NULL,
  -- The run that last saw the file, the run that first stored it, and the run that last
  -- stored a different hash for it.
  snapshot_id   uuid NOT NULL REFERENCES repo_snapshot (id),
  added_in      uuid NOT NULL REFERENCES repo_snapshot (id),
  changed_in    uuid NOT NULL REFERENCES repo_snapshot (id),
  indexed_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (repository_id, path)
);
CREATE INDEX repo_file_seen ON repo_file (repository_id, snapshot_id);

-- A declaration in a file. `ordinal` is its position in the list the indexer sent.
CREATE TABLE repo_symbol (
  repository_id  uuid NOT NULL,
  path           text COLLATE "C" NOT NULL,
  ordinal        integer NOT NULL,
  name           text NOT NULL,
  kind           text NOT NULL CHECK (kind IN ('function', 'class', 'interface', 'type', 'enum',
                 'variable', 'namespace', 'method', 'property')),
  exported       boolean NOT NULL,
  start_line     integer NOT NULL CHECK (start_line >= 1),
  end_line       integer NOT NULL CHECK (end_line >= start_line),
  signature_hash text CHECK (signature_hash ~ '^[0-9a-f]{64}$'),
  PRIMARY KEY (repository_id, path, ordinal),
  FOREIGN KEY (repository_id, path) REFERENCES repo_file (repository_id, path) ON DELETE CASCADE
);
-- Serves exact and prefix search by name without an extension (ADR 0022).
CREATE INDEX repo_symbol_name ON repo_symbol (repository_id, lower(name) text_pattern_ops);
CREATE INDEX repo_symbol_duplicates ON repo_symbol (repository_id, name, signature_hash)
  WHERE exported AND signature_hash IS NOT NULL;

-- An import written in a file. `to_path` is set when it resolves to a file of the same
-- repository, and is null for a package.
CREATE TABLE repo_edge (
  repository_id uuid NOT NULL,
  path          text COLLATE "C" NOT NULL,
  ordinal       integer NOT NULL,
  specifier     text NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('import', 'reexport', 'dynamic', 'type')),
  to_path       text COLLATE "C",
  PRIMARY KEY (repository_id, path, ordinal),
  FOREIGN KEY (repository_id, path) REFERENCES repo_file (repository_id, path) ON DELETE CASCADE
);
CREATE INDEX repo_edge_to ON repo_edge (repository_id, to_path) WHERE to_path IS NOT NULL;
