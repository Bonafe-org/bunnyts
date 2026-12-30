-- Retention. Additive: the two append-only guards now let the retention job, and
-- nothing else, delete rows that are at least a day old. Updates stay impossible.
--
-- The job announces itself with a transaction-local setting. The one-day floor is
-- enforced here so that a wrong cutoff in the application cannot remove recent history.

CREATE OR REPLACE FUNCTION event_log_is_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('warren.retention', true) = 'on'
     AND OLD.recorded_at < now() - interval '1 day' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'event_log is append-only';
END $$;

CREATE OR REPLACE FUNCTION identity_audit_is_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('warren.retention', true) = 'on'
     AND OLD.recorded_at < now() - interval '1 day' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'identity_audit is append-only';
END $$;

CREATE INDEX event_log_recorded_at ON event_log (recorded_at);
CREATE INDEX identity_audit_recorded_at ON identity_audit (recorded_at);
CREATE INDEX processed_event_processed_at ON processed_event (processed_at);
