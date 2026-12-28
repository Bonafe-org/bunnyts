-- Tasks proposed by agents wait for a person's decision before any worker sees them.
-- Additive: two more states and who decided. Existing rows are unchanged.
ALTER TABLE task DROP CONSTRAINT task_state_check;
ALTER TABLE task ADD CONSTRAINT task_state_check CHECK (
  state IN ('proposed', 'queued', 'leased', 'running', 'succeeded', 'failed', 'cancelled', 'rejected')
);
ALTER TABLE task
  ADD COLUMN decided_by    uuid REFERENCES actor (id),
  ADD COLUMN decided_at    timestamptz,
  ADD COLUMN decision_note text;
CREATE INDEX task_proposed ON task (project_id, created_at) WHERE state = 'proposed';
