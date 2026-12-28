# E6 — Provider rate limits

- **Date**: 2026-12-27
- **Status**: Run. Hypothesis held, with a cost in time.

## Hypothesis

When several callers share one rate-limited provider, asking Warren before each call
removes the provider's rate-limit responses and the retries they cause, including when
the limit entered in Warren is wrong.

## Method

Script: `experiments/e6-rate-limits.ts`. A stand-in provider (a local HTTP server)
accepts 120 requests per sliding minute, takes 50 ms per request, and answers the rest
with 429 and a `Retry-After`. 16 callers together make 200 successful calls as fast as
they can. Four scenarios:

| Scenario               | Caller behaviour                                                           |
| ---------------------- | -------------------------------------------------------------------------- |
| `backoff_only`         | No Warren. On 429: exponential backoff with jitter, ignoring `Retry-After` |
| `honours_retry_after`  | No Warren. On 429: waits what the provider said                            |
| `governor`             | Asks Warren first; limit entered correctly (120/min), priority `critical`  |
| `governor_wrong_limit` | Asks Warren first; limit entered as 240/min, twice the real one            |

- Repetitions: 2 per scenario.
- Environment: one Windows 11 laptop, Bun 1.5.0, PostgreSQL 17.12 in Docker, loopback.

## Result

| Scenario               | Provider 429s | Requests sent per successful call | Most attempts for one call | Seconds |
| ---------------------- | ------------- | --------------------------------- | -------------------------- | ------- |
| `backoff_only`         | 161, 157      | 1.80, 1.78                        | 13                         | 69, 70  |
| `honours_retry_after`  | 16, 16        | 1.08                              | 2                          | 61, 61  |
| `governor`             | 0, 0          | 1.00                              | 1                          | 74, 73  |
| `governor_wrong_limit` | 3, 3          | 1.01                              | 2                          | 75, 74  |

## Interpretation

- With the right limit, the provider never had to refuse a call.
- With a limit twice too high, three calls were refused; the first refusal closed the
  gate for every caller, so the other thirteen did not each find out for themselves.
- Clients that only back off sent almost twice the requests needed, and one call needed
  13 attempts.
- **Clients that simply honour `Retry-After` already do well**: one refusal per caller,
  and they finished fastest. Pacing through Warren was 12 to 14 seconds slower here,
  because waiting callers are told to come back with up to 25 % extra spread and the
  window is refilled less tightly.

So what Warren adds over well-behaved clients is not speed. It is that refusals do not
grow with the number of callers, that priorities can hold capacity back, and that the
state is visible in one place. Whether that is worth a round trip per model call depends
on how many callers share an account; with few, honouring `Retry-After` is enough.

## Not covered

- A real provider, token-per-minute limits, and mixed priorities under load.
- Callers that bypass Warren while others use it.
- More than 16 callers, or runs longer than about two windows.
- The overhead of the admission round trip on a real network.

## Reproduce

```sh
docker compose up -d
bun experiments/e6-rate-limits.ts 200 16 2
```
