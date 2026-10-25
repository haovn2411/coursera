# Backend TDD evidence — 2026-10-24

## Scope and test boundaries

NestJS production controllers, guards, DTO validation and services run against real PostgreSQL in integration tests. The video/jobs suites override only the external object-storage boundary with MemoryStorage. AWS SDK adapter unit tests use a controlled Node HTTP server. Neither boundary double proves compatibility with a real S3 implementation.

Test credentials are explicit test-only values; the integration database is `courses_test` at localhost:55432. The cleanup helper refuses other database names. Do not run database-resetting integration tests concurrently with browser E2E.

## Initial RED slices

Actual captured logs under `.superpowers/sdd/2026-10-24-course-platform/`:

- `health-red.log`: missing liveness/readiness behavior before health implementation.
- `auth-red.log`: registration/login/cookie/validation/Origin behavior before auth implementation.
- `courses-red.log`: catalog/ownership/draft/publish/dashboard behavior before course implementation.
- `videos-red.log`: reservations, verification/playback/quota/reorder/deletion before video implementation.
- `storage-red.log`: AWS SDK policy/head/copy/delete/playback adapter behavior before adapter implementation.
- `jobs-red.log`: durable retry, claim and stale-upload cleanup before worker implementation.
- `env-red.log`: startup environment validation before validator implementation.

These logs are local working evidence, ignored by Git through `.superpowers/`. Do not recreate or fabricate successful outputs when moving the project.

## Fresh GREEN after central dependency update

Actual command sequence completed exit 0:

```sh
npm run db:generate
npm run test -w apps/api
npm run test:integration
npm run typecheck -w apps/api
npm run lint -w apps/api
npm run build -w apps/api
```

- Prisma Client 6.19.0 generated.
- Unit: 18/18 across environment and storage suites.
- PostgreSQL integration: 29/29 across health/auth/courses/videos/jobs.
- TypeScript, ESLint and production compilation passed.

A cleanup test fixture previously used a JavaScript timestamp older than a database default job timestamp, causing the claim to be correctly not yet due. The fixture now explicitly sets nextAttemptAt before the worker's supplied now; the fresh full integration run passed.

## Independent review regression: nullable PATCH

Independent review demonstrated that Swagger PartialType and inherited IsOptional skipped null while Prisma requires nonnullable title/description.

- Added two HTTP regressions: owner PATCH with null title or description must return400, leave metadata intact, and still permit omitted fields/empty description.
- Actual RED: `npm run test:integration -w apps/api -- courses` →2 failed /5 passed; both received500 rather than400. Captured in `null-patch-red.log`.
- Fix: undefined-only optional description validation and PartialType with skipNullProperties:false.
- Actual GREEN: same courses command →7/7 passed; backend typecheck/lint exit0.

## Independent review regression: frontend proxy throttling

Review confirmed the default API IP-based limit sees the Next proxy address for all visitors. Next's rewrite also preserves caller-supplied forwarding headers, so simply enabling trust proxy is unsafe.

Implemented exact immediate-hop trust with IP allowlist, untrusted direct-call protection and malformed-config rejection in API, together with socket-derived overwrite at frontend ingress. Actual RED:8 failed/17 passed in proxy+environment suites (`proxy-red.log`); GREEN25/25, then full unit29/29. Compose contract regression RED2failed/1passed →GREEN3/3 (`compose-proxy-red.log`). API trusts only the fixed frontend IP in Compose, not an arbitrary hop count or whole subnet.

The final real-production Next + API socket journeys pass2/2 with AUTH_RATE_LIMIT2: exhausting client127.0.0.2 does not block127.0.0.3; forged forwarding headers cannot rotate either the proxied client's bucket or an untrusted direct API caller's bucket. Frontend actual socket tests separately cover request/upgrade sanitation and accepted-upgrade shutdown; see apps/web/TDD.md.

An acceptance harness issue initially duplicated the API/web pair because defineConfig(base, overrides) concatenates webServer arrays. Inspected resolved configuration to establish the cause; a dedicated config regression failed4servers-vs2 (`playwright-config-red.log`), then passed after using one spread config object. Do not count that harness failure as a production behavior defect.

## Real browser API wiring

`PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` ran against compiled Nest + real PostgreSQL + production Next and passed1/1. Chromium sandbox was enabled. Verified registration, HttpOnly/SameSite cookie, create/edit persisted draft, guest draft404, publish-empty rejection, logout/protected-route gate and login again.

The first attempt failed because the test's alert locator also matched Next's route announcer. Narrowing to the expected alert text resolved the test-harness ambiguity; no production behavior was altered for that failure.

## Final verification after all review fixes

Actual final root sequence completed exit0: npm test (API29/29, web57/57); npm run test:integration (31/31); npm run typecheck; npm run lint; npm run build; npm run test:infra (5/5); npm audit (0 vulnerabilities); Compose config validation for main, .env.example and standalone test configuration.

After that build, actual browser auth journey1/1 and production socket proxy journeys2/2 passed again. Ports3000/4000 were no longer listening after both test processes exited. API and frontend Docker image builds completed successfully and image inspect confirms user=node; no full application stack runtime is inferred from image builds.

Real S3 media, full Compose runtime and persistence restart acceptance are still blocked on an available approved storage image. No storage image has been run as a workaround.

## MinIO local provider follow-up — 2026-10-24

The user selected MinIO local, retaining the S3-compatible API adapter. Official Community source confirms PutBucketCors returns501, while private ACL is only a compatibility no-op. Bootstrap now creates the bucket with default private semantics, removes bucket policy, checks anonymous HEAD403 and validates POST preflight against APP_ORIGIN. CORS is configured server-wide in Compose; it is not the former per-bucket method/header/max-age rule.

Actual RED evidence:

- minio-compose-red.log:3 failed/2 passed before port/credential/endpoint wiring changed.
- minio-source-red.log:1 failed/5 passed before requiring an explicitly selected MINIO_IMAGE.
- minio-bootstrap-red.log: bootstrap fails on unsupported bucket CORS through the real AWS SDK and controlled HTTP fixture. Private ACL fixture accepts a no-op, matching inspected upstream behavior.
- minio-cors-red.log: after removing unsupported APIs,1 passed/3 failed because invalid CORS origin/method/header was not rejected.

These fixtures do not prove a real MinIO image runs or real presigned media operations work. MINIO_IMAGE has no default: official pulls previously failed, and no denied third-party mirror is used. Fresh follow-up command sequence exited0: npm test (API29/29 + web57/57), test:infra12/12, PostgreSQL integration31/31, typecheck/lint/build for both apps, and all three Compose config variants using an explicitly fake config-only image reference. No real MinIO execution, new Docker build, media browser E2E or persistence restart was performed. See README/progress for verification boundaries.
