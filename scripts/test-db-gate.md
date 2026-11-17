# Portable external database gate

This is a **new, currently unexecuted three-database smoke/compatibility gate**, not proof that all existing integration scenarios pass and not external SQLite support.

## Prerequisites and explicit action

Use an isolated development/CI machine with Node 24+, installed project dependencies and a working Docker daemon. SQL Server needs a supported Linux x86-64 runtime and sufficient memory. The gate pulls official PostgreSQL 17, MySQL 8.4 and SQL Server 2022 container images. Running it accepts the SQL Server container EULA via `ACCEPT_EULA=Y`; review Microsoft's container licensing terms before execution. It is not a production migration tool.

```sh
npm ci
node scripts/test-db-gate.ts --docker
```

The script starts newly named disposable containers one at a time, binds random host ports to **127.0.0.1 only**, creates its own `customcharts_test` database and least-privilege reader, and generates the same 24-row synthetic data set for all databases. It never reads application connections, stored Windows environment variables or the old PG business connection variable. Credentials are random per invocation, are not printed or placed in command-line values, and are available to the local Docker administrator in the usual container metadata. No host database volume is mounted.

Tests compare metadata, sums, joins/Chinese values, monthly grouping and NULL handling with independent integer-cents expectations; a no-row DELETE must be rejected by the read-only account. Write-denial probes are restricted to freshly owned containers. Each reader and admin connection is closed and every created container removed on ordinary success/failure. If the process is forcibly killed, use `docker ps -a --filter label=customcharts.disposable-test=true` and remove only the identified disposable containers after review. No broad prune operation is used.

The gate exits nonzero for unavailable Docker, missing readiness, any assertion failure, cleanup failure, or fewer than 3 successful database runs. There is no green skip. Image tags are convenience baselines; pin reviewed image digests for a release pipeline.

## Existing extended integration suite safety change

`server/test/helpers.ts` now requires all of:

- `CUSTOMCHARTS_TEST_DEDICATED=1` (explicit confirmation these are disposable synthetic test databases)
- `CUSTOMCHARTS_TEST_MSSQL`, `CUSTOMCHARTS_TEST_MYSQL`, and/or `CUSTOMCHARTS_TEST_POSTGRES` in the **current process**
- database name exactly `customcharts_test`

Set `CUSTOMCHARTS_TEST_STRICT=1` when running `server/test/integration.test.ts` as a CI gate: missing opt-in or database variables become failures rather than skipped tests. Never point these variables at customer data. The extended tests include write-rejection probes. The portable gate above does **not** set these variables or run the legacy extended suite because its small fixture is intentionally separate from the larger sales fixture.

```sh
# After separately provisioning dedicated larger fixtures and reader credentials:
CUSTOMCHARTS_TEST_DEDICATED=1 CUSTOMCHARTS_TEST_STRICT=1 \
  node --test server/test/integration.test.ts
```

Portable CI can run the first command block as a required job on a Docker-enabled x86-64 runner. No automatic GitHub workflow is introduced until the repository's CI owner chooses its trigger, image digest policy and licensing acceptance.

## Verification status · 2026-11-17

The three-container gate remains **unexecuted**: Docker/Podman and an eligible SQL Server runtime are unavailable, and no EULA was accepted. Separately, current Next tree `7329e57e55a46b7427b625315e6b97d53d277311` was tested using existing verified native MySQL 8.4.10 and PostgreSQL 17.11 binaries in newly owned disposable loopback instances: MySQL 16/16 extended tests (strict mode), PostgreSQL 12/12 independent assertions, SQLite 11/11 dedicated tests. This does not certify the Docker orchestration or SQL Server. See [current evidence, fixture isolation, reproducibility and SQL Server steps](../DATABASE_TEST_REPORT.md).
