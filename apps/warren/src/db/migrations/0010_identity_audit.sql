-- Who changed which identity, and when (ADR 0018). Additive.
--
-- Actors and tokens belong to no project, so these records cannot live in event_log,
-- which is per project. Rows are written in the transaction that makes the change.

CREATE TABLE identity_audit (
  seq            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  action         text NOT NULL CHECK (action IN
                   ('actor.created', 'actor.disabled', 'token.issued', 'tokens.revoked')),
  -- Who did it. NULL when the server did it at start (the bootstrap administrator).
  by_actor_id    uuid REFERENCES actor (id),
  -- Whose identity changed.
  actor_id       uuid NOT NULL REFERENCES actor (id),
  -- Facts about the change. Never a token or its full hash.
  detail         jsonb NOT NULL DEFAULT '{}',
  correlation_id uuid,
  recorded_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX identity_audit_actor ON identity_audit (actor_id, seq);

CREATE FUNCTION identity_audit_is_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'identity_audit is append-only';
END $$;
CREATE TRIGGER identity_audit_no_update BEFORE UPDATE OR DELETE ON identity_audit
  FOR EACH ROW EXECUTE FUNCTION identity_audit_is_append_only();
