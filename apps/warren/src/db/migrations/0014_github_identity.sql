-- GitHub identity, task sessions and a project's repository (ADR 0027). Additive.
--
-- An actor may be linked to the GitHub account whose token it presented once. The
-- token is used for that one check and is never stored. Several actors may share an
-- account: a person and the agents working for them.

ALTER TABLE actor
  ADD COLUMN github_login       text,
  ADD COLUMN github_id          bigint,
  ADD COLUMN github_verified_at timestamptz,
  ADD CONSTRAINT actor_github_all_or_none CHECK (
    (github_login IS NULL AND github_id IS NULL AND github_verified_at IS NULL) OR
    (github_login IS NOT NULL AND github_id IS NOT NULL AND github_verified_at IS NOT NULL)
  );

ALTER TABLE identity_audit DROP CONSTRAINT identity_audit_action_check;
ALTER TABLE identity_audit ADD CONSTRAINT identity_audit_action_check CHECK (action IN
  ('actor.created', 'actor.disabled', 'token.issued', 'tokens.revoked', 'github.linked'));

-- What the creator said about where a task came from: a tool and its session.
ALTER TABLE task ADD COLUMN session jsonb;

-- The GitHub repository the project is about, as owner/name.
ALTER TABLE project ADD COLUMN repository text;
