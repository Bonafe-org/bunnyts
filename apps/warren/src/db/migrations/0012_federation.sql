-- Budget federation (ADR 0020). Additive.
--
-- A project on this node may point at the same project on another node, which then
-- owns its budgets. Reservations are taken there first; usage and closings are
-- forwarded from the queues below.

CREATE TABLE project_upstream (
  project_id          uuid PRIMARY KEY REFERENCES project (id),
  upstream_project_id uuid NOT NULL,
  set_by              uuid NOT NULL REFERENCES actor (id),
  set_at              timestamptz NOT NULL DEFAULT now()
);

-- NULL: recorded while the project had no upstream. 'rejected': the upstream refused it
-- for good; it stays here and is counted, so the queue behind it keeps moving.
ALTER TABLE usage_record ADD COLUMN upstream_state text
  CHECK (upstream_state IN ('pending', 'sent', 'rejected'));
CREATE INDEX usage_upstream_pending ON usage_record (occurred_at, id)
  WHERE upstream_state = 'pending';

-- NULL: a local reservation. 'open': also held upstream. 'closing': closed here, the
-- upstream still has to be told. 'closed': both sides agree.
ALTER TABLE reservation ADD COLUMN upstream_state text
  CHECK (upstream_state IN ('open', 'closing', 'closed'));
CREATE INDEX reservation_upstream_closing ON reservation (closed_at, id)
  WHERE upstream_state = 'closing';
