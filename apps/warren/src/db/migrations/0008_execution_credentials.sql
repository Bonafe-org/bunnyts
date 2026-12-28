-- Execution credentials. Additive.

-- A token tied to a lease works only while that lease is live, and only for the
-- project of the lease's task. Tokens without a lease are unchanged.
ALTER TABLE actor_token ADD COLUMN lease_id uuid REFERENCES lease (id);
CREATE INDEX actor_token_lease ON actor_token (lease_id) WHERE lease_id IS NOT NULL;
