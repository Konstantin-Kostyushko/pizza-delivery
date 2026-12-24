# Корочка · Pizza Delivery

A React storefront and admin dashboard backed by NestJS services. Customers apply promo codes, choose pickup or delivery and track their orders. Staff manage the menu, update order status and review sales.

[Purchase demo](docs/demo/purchase.webm) · [Mobile checkout](docs/demo/checkout-mobile.png) · [Sales reports](docs/demo/reports.png) · [OpenAPI](docs/openapi.json) · [Architecture decisions](docs/ADR.md)

![Pizza menu and shopping cart](docs/demo/menu-1440.png)

## What happens if checkout times out?

A customer submits an order but loses the connection before the response arrives. On retry, Commerce locks the cart and checks the customer's request key **before** reading the cart contents. An identical request returns the saved result, even if the cart is now empty. Reusing the key with different order details produces a conflict.

| Explore | Start here |
| --- | --- |
| Place an order and follow it as an administrator | [Local demo](#local-demo) · [Walkthrough in Russian](docs/demo/README.md) |
| Trace a request through the gateway, RabbitMQ, Identity and Commerce | [Container stack](#container-stack) · [Services](#services) |
| Review the SQL behind the admin dashboard | [Commerce reports](apps/commerce/reports.ts) |
| Check implementation details and test commands | [Project status](docs/PROGRESS.md) · [Verification](#verification) |

## Quick start on Linux

Use Node.js 24.14.0 and pnpm 10.30.3. Start with a fresh checkout on Linux so native dependencies are installed for the correct platform. Keep ports 8080 and 3002 free.

~~~sh
git clone https://github.com/Konstantin-Kostyushko/pizza-delivery.git
cd pizza-delivery
sh start.sh
~~~

The [launcher](start.sh) installs dependencies from the lockfile, builds the UI, initializes SQLite and starts the local server. No Docker or executable bit is required. Once the server is ready, open [the login screen](http://localhost:8080/login). In a second terminal, run `cat .local/password` from the project root. Sign in as `user@pizza.test` or `admin@pizza.test`. Stop with Ctrl+C.

For the [Docker Compose stack](#container-stack), use the commands below instead. Read the container password with `grep '^DEMO_PASSWORD=' .env`. For local browser tests on Linux, install Chromium with `pnpm exec playwright install chromium` before running `pnpm e2e`.

## Быстрый старт для Windows

В подготовленной папке запустите `start.cmd` и откройте [localhost:8080](http://localhost:8080). Пароль выводится в консоли и хранится в `.local/password`. Вход покупателя через `user@pizza.test`, администратора через `admin@pizza.test`. Для одновременного входа откройте второе окно в режиме инкогнито. Промокод `PIZZA10` даёт скидку 10%. Для чистого клона используйте команды ниже.

## Local demo

Use Node 24.14.0 and pnpm 10.30.3 in a clean checkout. The prepared Windows workspace also has these tools under the ignored .tools directory. A Git checkout needs its own installation. Allow around 2 GB RAM for local development. Keep loopback ports 8080 and 3002 available. Estimates exclude the browser.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm run local
```

Open [the login screen](http://localhost:8080/login). Use the exact localhost origin for form submissions. The server generates a shared random demo password on first start. Read it with `Get-Content .local/password` in PowerShell. Press Ctrl+C in the startup terminal to stop. SQLite and media persist in .local. Rebuild the client after editing it. This mode serializes database transactions and dispatches services in one process. It needs no network services. The Node SQLite experimental warning is expected.

| Account | Walkthrough |
| --- | --- |
| user@pizza.test | Search the eight pizzas, add one, apply PIZZA10, choose delivery or pickup, select payment at receipt. |
| admin@pizza.test | Select the order number, confirm it, start cooking, dispatch or mark ready and complete. View reports for the previous month. |
| ivan@pizza.test, lev@pizza.test | Check order isolation in a separate session. |

Keep both browser profiles open. An active detail page polls every 10 seconds. EXPIRED exercises promo rejection. All data is illustrative. No card numbers are requested. For the editor create a draft, upload an image, assign ingredients, then set the state to active.

## Container stack

Requires Docker Engine with Compose v2 and Linux containers. Budget roughly 4 GB for the base profile and 8 GB or more for full. The default web port is 8080. This Windows workspace uses [localhost:8081](http://localhost:8081) for Docker, with WEB_PORT=8081 and ORIGIN=http://localhost:8081 in .env. Keep the two demos in separate browser profiles since localhost cookies span ports. The stack was tested on Docker Engine 29.10.2 and Compose 5.8.1. Generate a development .env only on the first run in a clean clone. Keep it with the original volumes.

```sh
node infra/config.cjs
docker compose up --build
```

Use DEMO_PASSWORD from .env for container accounts. In PowerShell, run `Select-String '^DEMO_PASSWORD=' .env`. MySQL uses a shared Unix socket volume. The gateway readiness check calls Identity and Commerce through RabbitMQ. To stop without deleting data and start the extended services, run

```sh
docker compose down
docker compose --profile full up --build --force-recreate
```

The full profile uses [Mailpit](http://localhost:8025) for captured messages. Leave Telegram settings absent. The mail adapter always targets the test SMTP service. Stop the full stack with `docker compose --profile full down`. Avoid volume deletion if you want to keep orders. Do not expose this development environment publicly.

## Services

React and TanStack Query use a same-origin NestJS gateway. The gateway resolves sessions via Identity. RabbitMQ carries JSON commands to Identity and Commerce. The gateway forwards uploads directly to Commerce over the internal network. Commerce owns checkout, the menu, media and [SQL reports](apps/commerce/reports.ts). [Schemas](infra/) are applied by the migrate container. A second one-shot container seeds demo data.

The full profile adds Redis, Elasticsearch, notifications and log processing. Change LOG_DRIVER to mysql to select SQL logging. With the full profile running, use these commands to rebuild the index, inspect a dead-letter queue and replay one message respectively.

```sh
docker compose exec commerce node --import tsx apps/start.ts reindex
docker compose exec commerce node --import tsx apps/start.ts dlq commerceEvents
docker compose exec commerce node --import tsx apps/start.ts dlq commerceEvents replay
```

See [architecture decisions](docs/ADR.md) and [OpenAPI](docs/openapi.json). For API clients send Origin, the session cookie and the X-CSRF-Token from login or GET /me. Checkout also requires an Idempotency-Key. Regenerate the API file with `pnpm run openapi`.

## Docker verification on a disposable project

For the isolated Windows project run these commands from PowerShell. Use the first report check only after initial seed and before any purchases. The tests create sample orders and accounts. Use a stack without real data.

```powershell
$env:CI = "1"
$env:PIZZA_URL = "http://localhost:8081"
Get-Content -Raw infra/mysql-check.cjs | docker compose exec -T commerce node --import tsx -
$env:PIZZA_STACK = "base"
pnpm e2e
docker compose --profile full up -d --build --force-recreate
$env:PIZZA_STACK = "full"
pnpm e2e
Get-Content -Raw infra/worker-check.cjs | docker compose --profile full exec -T log-worker node --import tsx -
```

The worker check requires an empty log dead-letter queue. It adds a synthetic log event and checks replay, duplicate handling, retention and the SQL adapter. The browser test for recording runs separately in standalone mode.

## Verification

```sh
pnpm lint
pnpm typecheck
pnpm test --coverage
pnpm run verify
pnpm build
pnpm e2e
```

The formatting check uses Prettier. Jest covers money, quantities, promo windows, status rules and calendar boundaries. The verification script creates a fresh isolated database and exercises seed replay, both reports, interrupted media deletion and recovery. Playwright starts its own local server on ports 18080 and 13002. Windows tests use installed Google Chrome. On Linux run `pnpm exec playwright install --with-deps chromium` first. The opt-in recording uses Playwright FFmpeg and PIZZA_VIDEO=1. In GitHub Actions CI the tests target a disposable Compose deployment. No remote workflow results have been verified.

![Checkout](docs/demo/checkout.png)
![Reports](docs/demo/reports.png)
