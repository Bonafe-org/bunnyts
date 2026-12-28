-- Events a consumer gave up on after repeated handler failures. Additive.
CREATE TABLE dead_event (
  consumer   text NOT NULL,
  event_id   uuid NOT NULL,
  deliveries integer NOT NULL,
  error      text NOT NULL,
  failed_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (consumer, event_id)
);
