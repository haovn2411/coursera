# Course Platform Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Triển khai MVP chia sẻ khóa học miễn phí, đăng nhập JWT, upload/xem video và dashboard cá nhân theo TDD.

**Architecture:** npm workspaces chứa NestJS API và Next.js web; PostgreSQL là nguồn dữ liệu, S3-compatible storage giữ video. Browser dùng API cùng origin qua Next.js proxy; upload trực tiếp và playback dùng URL S3 có thời hạn. Dọn object dùng PostgreSQL-backed jobs để không mất việc khi restart.

**Tech Stack:** TypeScript, NestJS, Next.js App Router, PostgreSQL, Prisma, AWS SDK v3, MinIO local (S3-compatible storage), Docker Compose, Jest, Vitest/Testing Library, Playwright.

**Implementation note:** Checklist dưới đây giữ các acceptance steps ban đầu, không phải tất cả đã được nghiệm thu. Xem bảng trạng thái cuối tài liệu và README. Storage config dùng MinIO theo xác nhận mới của người dùng; MINIO_IMAGE bắt buộc chỉ định nguồn được duyệt vì chưa có official image xác minh pull/runtime. Không dùng mirror bị từ chối. Bootstrap dùng server-level CORS thay PutBucketCors không được MinIO Community hỗ trợ. Không đánh dấu real-storage checks xanh dựa trên MemoryStorage.

**Spec:** `docs/superpowers/specs/2026-10-24-course-platform-design.md`

## Global Constraints

- Backend NestJS, frontend Next.js, database PostgreSQL.
- S3 lưu file và video; MVP chỉ expose upload video MP4/WebM.
- Tất cả khóa học đều miễn phí, không thanh toán ở giai đoạn này.
- JWT access token tồn tại 15 phút, cookie HttpOnly, SameSite=Lax; không localStorage, không refresh token.
- Chỉ chủ sở hữu được sửa/xóa nội dung; chưa có super-admin.
- Dữ liệu host: `./data/postgres` và `./data/storage`, tương đối với thư mục chứa `compose.yaml` (cập nhật theo yêu cầu ngày 2026-10-26).
- Presigned POST 10 phút, presigned GET 15 phút; 1 GiB/video, 100 video/course, 10 GiB/tài khoản, PENDING tính vào quota và hết hạn sau 24 giờ.
- Giao diện tiếng Việt, tên làm việc Open Courses; không giả số liệu dashboard.
- Không khởi tạo Git, commit hoặc push khi chưa có yêu cầu; bỏ qua bước commit thường lệ của skill trong phiên này.
- Không đánh dấu task xong nếu chưa chạy kiểm chứng. Chưa viết implementation nếu không thể chạy test thất bại trước.
- Node local hiện là v26.8.1; chọn một bản Node LTS còn được hỗ trợ cho Docker, kiểm tra engines/package compatibility và pin dependency thực tế bằng lockfile lúc cài.

## Review Focus

1. PostgreSQL không sẵn sàng hoặc migration thất bại: readiness phải fail và API không khởi động như thể đã sẵn sàng (Task 1).
2. Email chỉ khác hoa/thường hoặc khoảng trắng, kể cả request đồng thời: không sinh tài khoản trùng (Task 2).
3. Request đồng thời tranh quota, video position hoặc cập nhật thứ tự: không vượt quota và không mất video (Tasks 3–4).
4. Storage lỗi sau khi metadata bị xóa và worker restart: job phải còn và retry được, không cấp URL mới (Task 5).
5. Upload bị gián đoạn hoặc URL video hết hạn: UI phải báo lỗi có đường thử lại, không khẳng định upload đã xong và không lộ draft (Tasks 6–7).

## File structure

- Root: `package.json`, `package-lock.json`, `tsconfig.base.json`, `.gitignore`, `.env.example`, `compose.yaml`, `README.md`.
- `apps/api/package.json`, `tsconfig.json`, `nest-cli.json`, `jest.config.cjs`, `Dockerfile`.
- `apps/api/prisma/schema.prisma`, `migrations/*`: User, Course, Video, StorageDeletionJob và enums.
- `apps/api/src/main.ts`, `app.module.ts`, `config/env.ts`: bootstrap, config validation và module wiring.
- `apps/api/src/database/prisma.service.ts`, `health/health.controller.ts`: database lifecycle, liveness/readiness.
- `apps/api/src/auth/{auth.module,auth.controller,auth.service,password.service,jwt.guard,origin.guard}.ts`, `dto/*.ts`: authentication và request safety.
- `apps/api/src/courses/{courses.module,courses.controller,courses.service}.ts`, `dto/*.ts`: public catalog và owner management.
- `apps/api/src/videos/{videos.module,videos.controller,videos.service}.ts`, `dto/*.ts`: upload intent, complete, playback, reorder.
- `apps/api/src/storage/{storage.module,storage.service}.ts`: S3 adapter.
- `apps/api/src/jobs/{jobs.module,storage-cleanup.service}.ts`: durable object deletion và stale uploads.
- `apps/api/src/dashboard/{dashboard.module,dashboard.controller,dashboard.service}.ts`: owner-only aggregates và pagination.
- `apps/api/test/{helpers,auth,courses,videos,jobs,dashboard,health}/*`: integration fixtures và test suites.
- `apps/web/package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `Dockerfile`.
- `apps/web/src/lib/api.ts`, `components/{auth-form,course-card,course-editor,video-uploader,video-player}.tsx`: typed fetch và giao diện dùng lại.
- `apps/web/src/app/{layout.tsx,page.tsx,globals.css}`, `login/page.tsx`, `register/page.tsx`, `courses/[id]/page.tsx`, `courses/[id]/watch/[videoId]/page.tsx`, `dashboard/page.tsx`, `dashboard/courses/new/page.tsx`, `dashboard/courses/[id]/page.tsx`.
- `apps/web/src/test/setup.ts`, component tests cạnh component.
- `e2e/{auth,course-journey}.spec.ts`, `playwright.config.ts`, `fixtures/sample.webm`: browser tests; fixture video nhỏ hợp lệ được tạo hoặc lấy từ nguồn có license rõ ràng, không nhúng dữ liệu cá nhân.
- Thực tế: `infra/init-bucket.cjs`: tạo private MinIO bucket, xóa bucket policy và kiểm tra CORS đã cấu hình cấp server trong Compose; chưa kiểm chứng runtime MinIO.

---

### Task 1: Nền tảng API, schema và PostgreSQL thực

**Interfaces:** `PrismaService extends PrismaClient`; `GET /api/health/live -> {status:'ok'}`; readiness trả 200 chỉ khi DB reachable và schema version hiện tại.

- [ ] Tạo cấu hình workspace, test runner, schema migration và test database biệt lập đủ để chạy test; chưa tạo handler health.
- [ ] Viết `test/health/health.e2e-spec.ts`: liveness 200; readiness 503 khi DB không reachable; readiness 503 khi thiếu migration; readiness 200 sau migrate. Assertion cụ thể: `expect(response.status).toBe(503)` cho hai trạng thái lỗi.
- [ ] Chạy `npm run test:integration -w apps/api -- --runInBand health`; xác nhận FAIL vì thiếu hành vi, không phải vì không kết nối được test harness.
- [ ] Implement bootstrap, validation môi trường, Prisma lifecycle và health controller. Migration đặt unique normalized email, unique `(courseId, position)`, owner/course foreign keys, index cho status/ownerId/jobs.
- [ ] Chạy lại test health, `npm run typecheck -w apps/api`; refactor rồi chạy lại. Không đánh dấu xanh nếu test bị skip.

### Task 2: Đăng ký, đăng nhập, cookie JWT và chống CSRF

**Interfaces:** `PasswordService.hash(password:string):Promise<string>`; `verify(password:string, encoded:string):Promise<boolean>`; `AuthService.register(input:{name:string,email:string,password:string}):Promise<PublicUser>`; `login(input:{email:string,password:string}):Promise<{user:PublicUser,accessToken:string}>`. `PublicUser={id:string,name:string,email:string}`. `JwtGuard` gắn `request.user={id:string}`. `OriginGuard` bảo vệ mọi method ghi.

- [ ] Viết unit tests `password.service.spec.ts`, integration `auth.e2e-spec.ts`: hash khác plaintext, salt khác nhau, verify đúng/sai; password 9 ký tự bị từ chối, 10 nhận, 129 từ chối; đăng ký email hoa/thường/spaces và hai request đồng thời chỉ thành công một lần; không trả hash.
- [ ] Thêm assertions: login sai email/password cùng lỗi 401; cookie `HttpOnly`, `SameSite=Lax`, max-age 900; token thiếu/sai/hết hạn bị 401; Origin khác allowlist hoặc thiếu Origin ở request ghi browser flow bị 403; rate limit auth trả 429 khi quá ngưỡng cấu hình. Logout phải gửi cookie xóa với cùng path/attributes.
- [ ] Chạy `npm test -w apps/api -- --runInBand auth password` và integration auth; xác nhận RED có nguyên nhân đúng.
- [ ] Implement DTO, hash, JWT, cookie, guards và controller. Các POST auth cũng cần OriginGuard; không yêu cầu JWT cho register/login. Bắt database unique violation thành 409, không chỉ check trước insert.
- [ ] Chạy lại toàn bộ auth suites và health; refactor không thay đổi hành vi; xác nhận GREEN.

### Task 3: Catalog và quản lý khóa học theo ownership

**Interfaces:** `CoursesService.listPublished({query?,page,limit}):Promise<{items:CourseSummary[],total:number,page:number,limit:number}>`; `get(id:string,actorId?:string):Promise<CourseDetail>`; `create(actorId:string,input:CourseInput):Promise<CourseDetail>`; `update(actorId:string,id:string,input:Partial<CourseInput>):Promise<CourseDetail>`; `publish(actorId:string,id:string):Promise<CourseDetail>`; `unpublish(actorId:string,id:string):Promise<CourseDetail>`. `CourseInput={title:string,description:string}`.

- [ ] Viết `courses.e2e-spec.ts` với hai tài khoản: create draft; guest không thấy ở list/detail; owner thấy; tài khoản khác không sửa/publish được; không tự gán ownerId/status qua DTO; page >=1 và limit 1..50, title trim 1..200, description <=10000.
- [ ] Viết publish-empty bị 409, publish khi có READY thành công, unpublish khiến guest mất quyền. Tạo đồng thời nhiều courses không làm dashboard/list lẫn owner. Kiểm tra query tiếng Việt và page vượt total trả danh sách rỗng.
- [ ] Chạy integration courses, xác nhận RED.
- [ ] Implement controller/service và transaction publish kiểm tra video. Query draft và unauthorized resource trả 404 để không lộ tồn tại. Summary không trả objectKey và URL private.
- [ ] Chạy lại auth/courses tests và typecheck; refactor và chạy lại.

### Task 4: Upload S3, complete, playback và reorder

**Interfaces:** `StorageService.createUpload({key,contentType,sizeBytes}):Promise<{url:string,fields:Record<string,string>,expiresIn:number}>`; `head(key):Promise<{sizeBytes:number,contentType:string}|null>`; `playback(key):Promise<{url:string,expiresIn:number}>`; `delete(key):Promise<void>`.

`VideosService.createIntent(actorId,courseId,{title,contentType,sizeBytes}):Promise<{videoId:string,upload:{url,fields,expiresIn}}>`; `complete(actorId,videoId):Promise<VideoSummary>`; `playback(videoId,actorId?):Promise<{url:string,expiresIn:number}>`; `reorder(actorId,courseId,videoIds:string[]):Promise<void>`. `VideoSummary={id,title,position,status}`; không trả objectKey.

- [ ] Viết unit storage adapter tests và integration videos dùng MinIO test bucket: MP4/WebM được chấp nhận, MIME khác từ chối; size >1073741824 từ chối; policy expiry 600 giây và content-length-range chặn upload vượt size đã đăng ký.
- [ ] Viết tests complete object chưa tồn tại/sai MIME/sai size không READY; gọi complete hai lần cho cùng upload trả cùng READY. Guest và tài khoản khác không upload/complete draft.
- [ ] Thêm concurrent tests giữ quota 10737418240 bytes/tài khoản, 100 video/course và positions unique; PENDING chiếm quota. Dùng PostgreSQL transaction và owner row lock để serialize reservation; khóa course cho cấp position. Complete không double-count.
- [ ] Viết playback published cho guest được URL expiry 900; draft chỉ owner; PENDING không phát; video không thuộc course của watch route bị từ chối ở route web. Reorder phải chứa đúng toàn bộ READY ids, không duplicate/foreign id; transaction dùng vị trí tạm trước khi ghi vị trí cuối tránh unique constraint tức thời.
- [ ] Chạy unit và integration videos, xác nhận RED theo từng lát trước khi implement lát đó.
- [ ] Implement StorageService tách internal endpoint và public signing endpoint, VideosService và DTO. GET signed URL không dựa vào quyền do frontend khai báo.
- [ ] Chạy lại videos/courses/auth suites và typecheck; kiểm tra URL ký dùng hostname browser truy cập được, không phải `minio` nội bộ.

### Task 5: Xóa bền vững và dọn upload dang dở

**Interfaces:** `CoursesService.remove(actorId:string,id:string):Promise<void>`; `VideosService.remove(actorId:string,id:string):Promise<void>`; `StorageCleanupService.runBatch(now:Date):Promise<{processed:number,failed:number}>`. Jobs có key, attempts, nextAttemptAt, leaseUntil và khóa claim qua transaction.

- [ ] Viết `jobs.e2e-spec.ts`: xóa metadata ghi deletion job trong cùng transaction; storage lỗi không mất job; worker instance mới retry được; object không tồn tại được xem là thành công; hai worker không cùng claim một job chưa hết lease.
- [ ] Thêm tests: last READY video của course published không xóa được trước unpublish; chủ khác không xóa; xóa course enqueue tất cả object; PENDING cũ hơn 24h được xóa/job, PENDING mới còn nguyên; deletion không cấp playback URL mới; transaction rollback không sinh job mồ côi.
- [ ] Chạy integration jobs, xác nhận RED.
- [ ] Implement delete transaction và worker có retry exponential backoff giới hạn; claim lease có timeout để phục hồi worker chết. Dùng cùng khóa owner/course với flow complete để cleanup không race complete.
- [ ] Chạy lại jobs/videos/courses suites và kiểm chứng idempotency sau restart trong test.

### Task 6: Frontend đăng nhập, catalog và xem video

**Interfaces:** `api<T>(path:string,options?:RequestInit):Promise<T>` dùng cookie credentials; server fetch forward cookie cho API. API errors giữ status và field messages. Player xin lại playback URL từ backend, không lưu URL vào DB hoặc localStorage.

- [ ] Tạo test runner frontend và tests `auth-form.test.tsx`: label truy cập được, email/password validation, loading ngăn double-submit, lỗi 401/409 hiện rõ, không redirect ra ngoài origin qua `returnTo=https://...`.
- [ ] Viết tests course list loading/empty/error, tìm kiếm và pagination. Test watch route đối chiếu videoId thuộc course; draft trả not-found với khách; player lỗi URL hết hạn có nút thử lại xin URL mới.
- [ ] Chạy `npm test -w apps/web`, xác nhận RED vì thiếu components/behavior.
- [ ] Implement App Router routes, fetch adapter, auth forms, catalog, detail và HTML5 player. Render title/description dưới dạng text, không `dangerouslySetInnerHTML`. Next rewrite `/api/:path*` tới API internal URL.
- [ ] Chạy frontend tests, typecheck và build web; refactor rồi chạy lại. Kiểm tra cookie forwarding cho SSR, không chỉ browser fetch.

### Task 7: Dashboard và course editor

**Interfaces:** `DashboardService.summary(actorId:string):Promise<{courseCount:number,publishedCourseCount:number,videoCount:number}>`; `courses(actorId,pagination)` trả chỉ courses của owner. UI dùng các endpoint Task 3–5, không duplicate logic ownership ở client.

- [ ] Viết `dashboard.e2e-spec.ts` với hai owner: tổng chỉ gồm own courses và own READY videos; PENDING không tăng videoCount. Chạy để xác nhận RED, implement endpoints rồi chạy GREEN.
- [ ] Trước khi viết KPI/stat UI, load skill `dataviz`. Không thêm chart không có dữ liệu.
- [ ] Viết `course-editor.test.tsx` và `video-uploader.test.tsx`: upload progress dùng XHR POST fields policy, complete chỉ sau S3 2xx; network/S3 error có retry và không hiện READY; refresh sau intent không khẳng định thành công; publish thiếu READY hiển thị lỗi; delete có xác nhận; keyboard reorder hoạt động.
- [ ] Chạy frontend suites, xác nhận RED trước implementation.
- [ ] Implement dashboard, create/edit forms, uploader, thứ tự video, publish/unpublish/delete; route bảo vệ đăng nhập nhưng API vẫn là nơi quyết định quyền. Limit file client chỉ hỗ trợ UX, không thay backend validation.
- [ ] Chạy frontend/backend dashboard suites, toàn bộ unit tests và typecheck; refactor rồi chạy lại.

### Task 8: Compose, full journey và tài liệu vận hành

**Files:** Root configuration, hai Dockerfiles, MinIO init, browser tests và README như file map.

- [ ] Viết Playwright `auth.spec.ts`, `course-journey.spec.ts`: đăng ký hai tài khoản, tài khoản A tạo/upload/publish course, B xem và không sửa được, guest xem published, unpublish làm guest không xem được; login/logout và draft privacy.
- [ ] Viết smoke assertions: restart PostgreSQL/MinIO giữ course/object; bucket private từ chối GET không chữ ký; request Range qua signed GET trả 206; migration fail không cho API ready; browser upload CORS đúng origin.
- [ ] Chạy browser test với stack test, xác nhận RED do thiếu wiring, không coi browser/DB thiếu là RED hành vi.
- [ ] Implement compose postgres/minio/init-bucket/migrate/api/web, healthchecks, bind mounts chính xác, test stack dùng data riêng (không tác động data thật), env example và scripts. Worker chạy trong API với safe claim. Không publish secret thật, không khởi tạo tài khoản mặc định.
- [ ] Chạy `docker compose config`; `npm test`; `npm run lint`; `npm run typecheck`; `npm run build`; `npm run test:integration`; `npm run test:e2e`. Ghi chính xác lệnh nào pass/fail/không chạy được.
- [ ] Chạy stack local và smoke test bằng HTTP/browser. Kiểm chứng persistence chỉ bằng restart, không `down -v`, không xóa bind mount. Kiểm tra host path writable trước khi khởi động; không tự chmod/chown rộng lên filesystem.
- [ ] README tiếng Việt mô tả startup, env, migration, S3 endpoints, tests, storage paths, reset có cảnh báo, giới hạn JWT không refresh và video không transcoding. Bổ sung TDD evidence log bằng kết quả thực, không tự tạo pass.
- [ ] Load `superpowers:requesting-code-review` và `superpowers:verification-before-completion`; review toàn bộ thay đổi, sửa findings bằng chu kỳ test trước; chỉ báo hoàn tất sau fresh verification.

## Trạng thái thực hiện — 2026-10-24

| Task | Trạng thái và bằng chứng |
| --- | --- |
| 1 | Implemented; Prisma migration trên PostgreSQL test thật, health readiness/live, env validation; test/static checks/build qua. |
| 2 | Implemented; real HTTP auth tests qua. Shared proxy-IP throttling đã sửa bằng ingress sanitation + exact immediate-hop trust; production socket acceptance2/2 qua. |
| 3 | Implemented; ownership/draft/publish/dashboard PostgreSQL tests qua. Null PATCH regression đã RED (500 thay400) rồi GREEN sau validation fix. |
| 4 | Implemented service/UI; video tests dùng PostgreSQL thật + MemoryStorage. SDK unit HTTP fixture qua. **Real S3 acceptance chưa chạy.** |
| 5 | Implemented durable jobs/leases/retry/stale cleanup; PostgreSQL + storage double tests qua, chưa có storage restart acceptance thật. |
| 6–7 | Frontend implemented; final57/57 tests, typecheck/lint/build qua. Backend/dashboard tests, browser auth/draft journey và proxy socket acceptance qua. Client-side data fetch thay private SSR. Ingress upgrade/shutdown regressions đã RED→GREEN. |
| 8 | Compose config/README/TDD evidence có; config5/5, browser auth1/1 và proxy2/2 qua API/PostgreSQL/production Next thật. Hai Docker images build thành công. Independent review findings đã sửa bằng regression tests. **Media E2E, full Compose runtime/persistence còn chờ quyền storage; chưa nghiệm thu toàn bộ MVP.** |

Final root verification: npm test (API29/29 +web57/57), integration31/31, typecheck, lint, build, config5/5, audit0 vulnerabilities, main/test Compose config đều exit0. Sau final build, browser auth1/1 và proxy2/2 pass; ports3000/4000 đã được giải phóng.

Browser journey đầu tiên vướng test locator trùng với Next route announcer, đã sửa locator. Proxy acceptance config ban đầu bị defineConfig nối webServer arrays thành4servers, đã xác minh resolved config, thêm failing regression và sửa thành2servers. Không sửa production để né lỗi test. Null PATCH bổ sung2 regression tests đưa courses suite lên7/7 pass. Logs giai đoạn trước review18unit/29integration là lịch sử, không phải số cuối cùng.

MinIO follow-up theo yêu cầu người dùng: Compose/credentials/ports và bootstrap server-level CORS đã có RED→GREEN. Fresh verification: API29 + web57 + PostgreSQL31 + infra12 tests qua; typecheck/lint/build qua; Compose resolution qua khi cấp image reference chỉ dành cho kiểm tra cấu hình. MINIO_IMAGE để trống chủ ý trong file mẫu, không có image thực thi được xác minh. Không chạy MinIO/media journey/persistence hoặc build Docker image mới trong follow-up này.

TDD logs nằm trong `.superpowers/sdd/2026-10-24-course-platform/`; frontend evidence ở `apps/web/TDD.md`. Không chạy integration reset database đồng thời E2E. Không khởi tạo Git/commit. Đọc README/progress ledger cho kết quả mới nhất, không coi các checkboxes ban đầu là bằng chứng test đã qua.
