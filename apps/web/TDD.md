# Frontend TDD evidence

Scope: frontend tasks 6–7 of `docs/superpowers/plans/2026-10-24-course-platform.md`, plus the frontend Dockerfile. All edits stay in `apps/web`. No install, root lockfile changes, Git operations, agents, or model overrides performed by this worker.

## Decisions

- Ruling: execute only frontend portions of task 7; API dashboard integration tests belong to the API owner. Cost if wrong: backend integration coverage must be checked centrally.
- Ruling: client-side data loading and `auth/me` route gates avoid server cookie-forwarding entirely; no SSR API reads. Browser fetches use the same-origin `/api` proxy and cookie credentials. Cost: public course content is not server-rendered for SEO.
- Ruling: existing approved design and plan replace brainstorming/questions; user explicitly requests autonomous execution. No Git/worktree and no final reviewer agent per user instruction; perform a self-review.
- Dashboard uses three labelled neutral stat values, no categorical palette, chart, trends, fabricated counts, views, or learning progress. Dataviz loaded before dashboard UI.
- Docker build uses root context and `npm ci --ignore-scripts`. `API_INTERNAL_URL` is a build arg because Next rewrites are compiled; default image destination is `http://api:4000`, local Next default is `http://localhost:4000`.

## 2026-10-24 — first RED

Command: `npm test --workspace apps/web` (full output: `tdd-red.log`).

Actual result: exit 1; **8 failed / 1 passed test files; 44 failed / 2 passed tests**.

Temporary exported missing-behavior stubs returned null, or threw `API boundary not implemented`, so the test runner loaded successfully and failures were behavioral assertions, not unresolved imports or missing dependencies. Expected failures included inaccessible/missing form labels; auth content never loading; unsafe redirect values not rejected; no loading/error/catalog controls; no cross-course not-found feedback; no playback retry; no XHR/progress/complete behavior; missing CRUD/confirmation/reorder controls; and absent real dashboard aggregates. The already-passing proxy configuration test and literal safe internal path case are not counted as RED behavior proof.

Tests mock only external browser fetch/XHR and Next navigation, exercising actual components, state transitions, FormData and URL/payload construction. Each test documents the break it catches. Skills loaded: test-driven-development, its writing-good-tests reference, executing-plans, dataviz.

## First GREEN

Command: `npm test --workspace apps/web` (full output: `tdd-first-implementation.log`).

Actual result: exit 0; **9 test files and 46 tests passed**. All temporary missing-behavior stubs were replaced with actual implementation.

During the intermediate task-6 run (`tdd-task6.log`), two test-harness defects were corrected: a fetch fake incorrectly reused an already-consumed Response body, and a playlist-order query accidentally included the separate “Bắt đầu học” hero CTA. Fresh Responses and a scoped lesson-list query fixed the harness; these are not recorded as product regressions.

## Self-review regression RED → GREEN

Initial frontend review: self-review, not an independently spawned reviewer (user prohibits additional agents). Later coordinator-supplied deployment findings are recorded below. Review covered draft privacy, safe return paths, HttpOnly-cookie browser flow, ownership UX, upload failure/verification, expired playback retry, concurrent mutations, keyboard controls, and Docker/runtime wiring.

Three important findings received tests before the fixes:

1. Persistent dashboard layouts did not recheck `auth/me` when the protected pathname changed. The new navigation test failed: expected two auth calls, received one. Resource identity now includes pathname and hides preceding-route content while auth is rechecked.
2. Another authenticated user could see editing controls for a published course they did not own, although the API still rejected writes. The new test failed because no not-found alert appeared. AuthGate now provides the verified user and the editor hides foreign-owner controls; API ownership enforcement remains authoritative.
3. A delayed reorder success could replace the local video list and drop a video verified by a parallel upload. The new race test failed because “Xóa video Bài mới” disappeared. Reorder now preserves current videos not contained in its submitted id set.

RED command: `npm test --workspace apps/web -- src/components/auth-gate.test.tsx src/components/course-editor.test.tsx`.
Actual RED: exit 1; **3 failed / 12 passed tests**, both files failed. Full output: `tdd-review-red.log`.

GREEN command: `npm test --workspace apps/web`.
Actual GREEN: exit 0; **9 test files / 49 tests passed**, no skipped tests. Full output: `tdd-review-green.log`.

## Static and production verification

Actual commands after the fixes:

- `npm run build --workspace apps/web` — exit 0; Next 16.4.3 compiled and generated all requested routes.
- `npm run typecheck --workspace apps/web` — exit 0.
- `npm run lint --workspace apps/web` — exit 0, no warnings.

Earlier build/typecheck failed on an `unknown` value used in a header JSX condition; earlier lint caught rendering a ref value. Those were corrected with explicit boolean narrowing and reactive reservation state, followed by the successful commands above.

## Real browser smoke

Launched actual production Next with `PORT=3107 npm start --workspace apps/web`. Ran `node apps/web/scripts/browser-smoke.mjs` using installed Google Chrome, **sandbox enabled**. Exit 0.

Verified desktop catalog/search controls, Vietnamese mobile login validation, unchanged same-origin location for an external returnTo parameter, no horizontal overflow at 1440px/390px, no JavaScript page errors, and hidden protected course-creation controls when `auth/me` cannot succeed. Screenshots `smoke-desktop.png` and `smoke-mobile.png` were opened and visually inspected.

No responses or course/stat data were injected. The real API on localhost:4000 was unavailable; the UI displayed genuine proxy/network errors instead of invented content. This is not a full-stack auth/upload/playback E2E success. The first unsandboxed launch command was denied by the permission checker; the script was corrected to use `chromiumSandbox: true` and then ran successfully. No permission bypass or settings changes.

## Workspace-wide test result

`npm test` — exit 1 at the time of this run. Web: **49/49 passed**. API (outside frontend ownership): `test/storage.spec.ts` passed 5 tests; `test/env.spec.ts` failed 13 environment-validation tests. Named failures: missing DATABASE_URL, JWT_SECRET, APP_ORIGIN, S3_ENDPOINT, S3_PUBLIC_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY, S3_SECRET_KEY; invalid signing-key/endpoint/Origin validation; quota 0, -1, NaN, and 1.5. Reported to coordinator; no API edits. Full output: `root-test.log`. This is a point-in-time result while backend implementation was in progress, not a claim about its later state.

## Docker verification

`docker build -f apps/web/Dockerfile -t open-courses-web:smoke .` — actual build failed at `npm ci --ignore-scripts` with EBADPLATFORM for `lightningcss-android-arm64@1.33.0`. Node 22 base image pull succeeded. Read-only inspection found the root lockfile marks this Android package `extraneous: true` without `optional: true`; the parent lightningcss entry is also extraneous. Root lockfile normalization is coordinator-owned and was reported. Full output: `docker-build.log`. Do not claim the image has built or run until this is resolved and the command is repeated.

`apps/web/Dockerfile.dockerignore` excludes host dependencies, Next caches, logs, screenshots, and environment secrets from the root build context.

## Remaining limitations and rulings

- Ruling: no SSR API data fetch is introduced, so no server cookie forwarding is required. Cost: public course data needs JavaScript and is not indexed from server HTML.
- Ruling: no API dashboard integration changes or full-stack journey are made under the frontend-only ownership boundary. Cost: coordinator must verify real PostgreSQL/S3, cookie Origin allowlist, and two-account E2E.
- Root dependency audit remediation is coordinator-owned. At the coordinator's explicit request, changed only the web manifest's Vitest constraint from `^3.2.4` to `^5.0.5` to address its reported Vitest/tinypool advisory. No audit fix, host install, or direct lockfile edit was performed here. Test/build/image tasks were paused until central installation completed. The initial GREEN evidence uses Vitest 3.2.7; final verification below uses installed Vitest 5.0.5.
- After dependency stabilization, ran two additional regression cases for actionable re-login after an expired-session create/edit mutation. RED on Vitest 5.0.5: **2 failed / 10 passed**, missing “Đăng nhập lại” links (`tdd-session-red.log`). Added safe internal re-login links, then the full suite passed **51/51** (`final-test.log`).
- No deferred frontend critical/important self-review findings remain. Independent review and full-stack browser upload/playback remain unverified by this worker.

## Final dependency-stable verification (Vitest 5.0.5)

Coordinator completed central dependency updates and lockfile cleanup; this worker performed no install or lockfile edits. Renamed `vitest.config.ts` to `vitest.config.mts` to make ESM explicit and remove the new Vite diagnostic; included `.mts` in TypeScript checking.

Fresh actual commands:

- `npm test --workspace apps/web` — **exit 0; Vitest 5.0.5; 9 files, 51 tests passed**, no skipped tests (`final-test.log`).
- `npm run build --workspace apps/web` — **exit 0; Next 16.4.3; all requested App Router routes generated** (`final-build.log`).
- `npm run typecheck --workspace apps/web` — **exit 0** (`final-typecheck.log`).
- `npm run lint --workspace apps/web` — **exit 0; no warnings** (`final-lint.log`).
- `npm test` from repository root — **exit 0; API 18/18 and web 51/51 passed** (`root-test-final.log`). This supersedes the earlier point-in-time API failures above.

No host server is running from this worker while the coordinator drives root Playwright tests on port 3000. The earlier isolated Chrome smoke on 3107 remains recorded above; no storage image was run. The dependency-stable frontend Docker retry completed with **actual Docker exit 0**, including `npm ci --ignore-scripts`, Next build, production pruning and image export. Both npm audit steps reported zero vulnerabilities. This established a working image before the additional ingress review below; final image rebuild after ingress changes is pending.

## Deployment review: socket-derived forwarding metadata

Coordinator found an important deployment issue: the default Next rewrite retains forged client forwarding headers, while unconfigured Nest identifies all proxied clients by the web container IP. Added a dependency-free custom Node launcher, retaining the existing Next external rewrite. Backend exact trusted-proxy addresses and Compose network configuration remain coordinator-owned; no root, API or Compose files changed here.

Before implementation, introduced an unhardened `createServer(handleRequest)` baseline and ran `npm test --workspace apps/web -- server/ingress.test.mjs`. Actual **RED: exit 1, 3 failed / 1 passed** (`tdd-ingress-red.log`). Failures showed forged XFF instead of actual `127.0.0.2` / `.3`, forged upgrade forwarding metadata, and startup scripts still bypassing the launcher. Request/body/response preservation already passed and is not counted as RED proof.

Implemented `server/ingress.mjs` to replace X-Forwarded-For with `req.socket.remoteAddress`, replace proto/host/port from the actual socket and HTTP Host, and remove Forwarded/X-Real-IP before Next. No body parsing, cookie manipulation, Origin rewriting or proxy-trusting ingress behavior. `server.mjs` launches Next in production or `--dev` mode; `WEB_HOST` defaults to `0.0.0.0`, `PORT` to 3000. Both npm modes use this launcher, and Docker copies it and its ingress module. Next retains its own upgrade/HMR handler; a prepended listener sanitizes metadata without consuming upgrade bytes.

A further regression test exposed a first-upgrade socket leak before Next lazily installs its upgrade handler: actual **RED: 1 failed / 4 passed**, expected closed but got unhandled (`tdd-ingress-upgrade-red.log`; the unhandled peer also caused a cleanup timeout). Close an upgrade immediately when no downstream upgrade listener exists, and make the test harness destroy all its own peer sockets. No unsupported/private Next APIs are used.

Final actual verification after the ingress fix:

- `npm test --workspace apps/web` — **exit 0; 10 files / 56 tests passed** (`final-test.log`). Five ingress tests use actual Node TCP/HTTP sockets, including two distinct loopback source addresses, forged forwarding metadata, streamed JSON login body, cookie/Origin preservation, response status/body/multiple Set-Cookie preservation, upgrade head preservation and unowned socket closure.
- `npm run build --workspace apps/web` — **exit 0; Next 16.4.3** (`final-build.log`), run only after coordinator approved a host build window.
- `npm run typecheck --workspace apps/web` — **exit 0** (`final-typecheck.log`).
- `npm run lint --workspace apps/web` — **exit 0**, no warnings (`final-lint.log`).

The coordinator reported root real auth E2E **1/1 passed** before ingress review and is now verifying the actual production launcher against API throttling with two real socket clients. That E2E is coordinator-run, not independently executed here. No storage runtime is started.

Deployment ruling: the web launcher is the public ingress and deliberately does not trust an upstream load balancer's forwarded headers. Adding TLS termination or another trusted reverse-proxy layer requires an explicit security/configuration change rather than accepting client-supplied forwarding metadata. Production response handling and Next rewrites remain unchanged.

## Shutdown follow-up and final image

The coordinator's independent deployment follow-up identified a P2: calling Next `app.close()` only inside the HTTP server's close callback deadlocks when an accepted HMR upgrade remains open. Extracted the existing sequence into a small testable helper and ran the actual accepted-upgrade regression before fixing it: **RED, exit 1; 1 failed / 5 passed**, expected `closed`, received `deadlocked` (`tdd-ingress-shutdown-red.log`). The test always releases its peer on failure, avoiding a misleading cleanup-timeout-only failure.

`createShutdown` now tracks connected sockets before listen, starts HTTP close and Next cleanup concurrently, destroys tracked sockets (including upgraded connections that Node `closeAllConnections` excludes), and awaits both outcomes. The launcher invokes that helper for SIGINT/SIGTERM and reports cleanup errors. No Next host rebuild or host server was started during coordinator E2E; the only later product edits were these uncompiled `.mjs` launcher modules.

Fresh final commands and actual outcomes:

- `npm test --workspace apps/web` — **exit 0; Vitest 5.0.5; 10 files / 57 tests passed** (`final-test.log`).
- `npm run typecheck --workspace apps/web` — **exit 0** (`final-typecheck.log`).
- `npm run lint --workspace apps/web` — **exit 0**, no warnings (`final-lint.log`).
- Host `npm run build --workspace apps/web` — **exit 0**, most recent coordinated build after ingress wiring (`final-build.log`); shutdown `.mjs` edits need no Next compilation.
- `docker build -f apps/web/Dockerfile -t open-courses-web:smoke .` — **actual Docker exit 0 after the shutdown fix**, Node 22 Next 16.4.3 build and production prune completed, image exported and unpacked (`docker-build-final.log`). Final manifest list: `sha256:9d4730bf52a42281e682b09572fee266ab02fa27078e389e6a340d6526797728`. Production audit reports zero vulnerabilities. The configured root-context `npm ci --ignore-scripts` layer was reused from the successful central-lockfile retry; no host dependencies were installed by this worker.

The final image was built but not started by this worker. Coordinator owns the final root/backend/browser result. Full-stack storage upload/playback remains unverified here because no storage runtime was permitted. All identified frontend/self-review and coordinator-supplied deployment findings have regression coverage and are fixed; no additional agents, Git actions, root/API edits or direct lockfile edits were performed by this worker.

