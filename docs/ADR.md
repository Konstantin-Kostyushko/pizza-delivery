# Architecture decisions

## Commerce owns the sale
Catalog, promotions, carts and orders use one SQL transaction boundary. Identity owns credentials. Gateway validates HTTP input, resolves sessions through Identity and sends a trusted actor to Commerce. No cross-schema joins. Decimal BYN is presentation only. The client submits an expected price in kopecks.

## Replays
The cart row serializes all changes for one user. Under that lock, checkout reads the stored (userId, requestKey) result before inspecting cart contents. Matching normalized requests replay the stored result. A different hash conflicts. Unique keys plus the cart version cover concurrent calls. Short-lived HTTP errors do not trigger automatic resubmission. RPC times out after five seconds. Consumers tolerate redelivery after an outbox confirmation or an acknowledgement failure. External SMTP delivery may repeat if the process dies after sending.

## File recovery
The file job reserves a pizza before a second transaction locks the current version. A byte-checked backup survives unlink. The deletion, job phase, version change and event commit together. Recovery restores a missing original for PREPARED and discards backups for COMMITTED. Historical line items retain names and prices. This uses a single local media volume. Orphan uploads after an interrupted replacement still need a sweep.

## Storage
MySQL stores the domain and supports the reports in [reports.ts](../apps/commerce/reports.ts). MongoDB and MySQL implement the log port. A transactional database replacement requires new SQL, migrations and concurrency tests. The local adapter maps a small SQL subset to SQLite, serializes writes and removes FOR UPDATE. It cannot establish MySQL locking behavior. Local calls dispatch in-process. No SMTP, Telegram, AMQP, Redis, MongoDB or Elasticsearch connections are made by that mode.

## Time
The business clock uses the current Minsk offset of UTC+3. Reports use half-open bounds. Historical changes to the timezone are outside the demo range. SQL dates are UTC, shown as UTC where displayed.
