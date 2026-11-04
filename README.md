# Open Courses

MVP chia sẻ khóa học miễn phí: NestJS API, Next.js App Router, PostgreSQL/Prisma và S3-compatible storage. Mỗi tài khoản có thể vừa học vừa tạo khóa học; dashboard nằm trong cùng frontend, không có super-admin riêng.

## Trạng thái hiện tại

- Đã triển khai đăng ký/đăng nhập JWT, catalog, bản nháp riêng tư, quản lý khóa học, dashboard cá nhân, upload intent/complete, playback URL và hàng đợi dọn storage.
- Backend đã kiểm chứng: **29 unit tests + 31 integration tests với PostgreSQL thật**, typecheck, lint và build qua sau cập nhật dependency và các regression fixes. Unit proxy tests dùng HTTP sockets thật với auth persistence được thay bằng test double.
- Test video/jobs hiện dùng **MemoryStorage** cùng PostgreSQL thật. Test AWS SDK dùng HTTP fixture. Đây **không phải** kiểm thử storage S3 thật.
- Frontend **57/57 tests** qua trên Vitest 5; typecheck/lint/production build qua. Browser auth/draft journey **1/1** và proxy socket journeys **2/2** qua API/PostgreSQL/production Next thật; infra checks **13/13** qua (Compose, bootstrap HTTP fixture và Playwright config); không khởi động MinIO thật.
- Đã build thành công hai Docker images API và web, cùng chạy user `node` theo cấu hình image; đây là kiểm chứng build, chưa phải full Compose runtime. `npm audit` mới nhất báo **0 vulnerabilities**.
- **Chưa xác nhận ứng dụng hoàn chỉnh chạy được bằng Compose.** Storage thật, upload/playback video trong browser, CORS/Range và persistence sau restart còn chờ kiểm chứng.
- Storage local dùng **MinIO** theo lựa chọn của người dùng; backend giữ AWS SDK vì MinIO hỗ trợ S3 API. Đã chuẩn bị `infra/minio/Dockerfile` build từ source chính thức ghim commit `9e49d5e7a648f00e26f2246f4dc28e6b07f8c84a`; `MINIO_IMAGE=open-courses-minio:local` là tên output local, không phải image có sẵn trên registry. Không dùng prebuilt MinIO mirror. **Build source bị chặn chờ quyền thực thi; người dùng chọn chỉ chuẩn bị cấu hình, nên chưa build/chạy stack.**
- Ngày 2026-10-25 đã tạo `.env` local với secret ngẫu nhiên, quyền `0600`, không ghi đè file có sẵn hoặc công khai giá trị. `.env` được loại khỏi Git và Docker build context.
- Nguồn tham chiếu: [MinIO RELEASE.2025-10-15T17-29-55Z](https://github.com/minio/minio/releases/tag/RELEASE.2025-10-15T17-29-55Z), có bản vá quyền service-account/STS so với bản tháng 9. Đây là **source release, không phải bằng chứng container tag tồn tại**. Repository Community hiện archived; source-build recipe đã chuẩn bị nhưng chưa được phép thực thi/kiểm chứng, không coi bản này là production-ready.

## Chức năng

- Đăng ký tên/email/mật khẩu; chưa xác thực email.
- Đăng nhập 15 phút qua cookie JWT `HttpOnly`, `SameSite=Lax`; không lưu token vào localStorage, chưa có refresh token.
- Khách xem khóa học đã xuất bản miễn phí, không cần đăng nhập.
- Chủ sở hữu tạo/sửa/xóa khóa học, upload/sắp xếp/xóa bài học và xuất bản/ngừng xuất bản.
- Chỉ xuất bản khi có ít nhất một video `READY`. Phải ngừng xuất bản trước khi xóa video sẵn sàng cuối cùng.
- Dashboard đếm khóa học, khóa học đã xuất bản và video sẵn sàng thuộc chính tài khoản.
- MP4/WebM phát trực tiếp bằng HTML5 video. Chưa có HLS/transcoding, DRM, thanh toán, tiến độ học, thống kê lượt xem hoặc resumable upload.

## Cấu trúc

```text
apps/api/           NestJS, Prisma migration, Jest tests
apps/web/           Next.js, component tests, frontend TDD evidence
e2e/                Playwright browser tests
scripts/            Test API process launcher
infra/              MinIO private bucket bootstrap + pinned source-build recipe
compose.yaml        Local application stack
compose.test.yaml   Isolated test infrastructure; standalone, not an overlay
docs/superpowers/   Design and TDD implementation plan
```

## Yêu cầu

- Node.js hỗ trợ dependency đã khóa và npm workspaces. Docker API dùng Node 24 LTS; frontend dùng Node 22 LTS.
- Docker + Docker Compose v2 trở lên khi chạy hạ tầng local.
- Trình duyệt Chromium của Playwright, hoặc Google Chrome đã cài.
- Cổng local mặc định: web `3000`, API `4000`, PostgreSQL `5432`, MinIO S3 API `9000`, MinIO Console `9001`. Tất cả bind loopback. Test PostgreSQL `55432`, test MinIO API `59000`; không publish test console.

## Chạy local bằng Compose

**Chỉ chuẩn bị cấu hình theo lựa chọn mới nhất của người dùng; chưa build/chạy MinIO. `.env` đã được tạo ở workspace này, mẫu mới đặt `MINIO_IMAGE=open-courses-minio:local`. Compose có recipe build source chính thức (bao gồm curl healthcheck), nhưng cần được cho phép thực thi nguồn/commit đó trước khi chạy các lệnh khởi động dưới đây. `docker compose config --quiet` chỉ kiểm tra cấu hình, không build source.**

1. Tạo `.env` từ `.env.example` nếu chưa có. Giữ file này ngoài Git. Giá trị mẫu chỉ dành cho development; không tái sử dụng với dữ liệu thật.
2. Kiểm tra cấu hình:

   ```sh
   docker compose config --quiet
   ```

3. Sau khi được phép dùng image storage:

   ```sh
   docker compose up --build -d
   docker compose ps
   docker compose logs api web init-bucket migrate
   ```

4. Mở `http://localhost:3000`, tự đăng ký tài khoản. Không có tài khoản hoặc mật khẩu người dùng mặc định.

Compose sắp xếp PostgreSQL healthy → migration; MinIO healthy → tạo bucket private và kiểm tra CORS → API readiness → web. MinIO API tại `http://localhost:9000`, Console tại `http://localhost:9001`; đăng nhập Console bằng `S3_ACCESS_KEY` / `S3_SECRET_KEY` trong `.env` (không phải tài khoản ứng dụng).

MinIO cấu hình CORS ở cấp server bằng `MINIO_API_CORS_ALLOW_ORIGIN`, lấy đúng `APP_ORIGIN`; bootstrap không gọi bucket CORS API. Method/header allowlist của MinIO rộng hơn quy tắc S3 bucket trước đó; CORS không thay cho xác thực/chữ ký. Khi đổi origin, cập nhật môi trường của storage rồi chạy lại init-bucket. Backend trong Docker dùng `http://storage:9000`, còn URL ký cho browser dùng `S3_PUBLIC_ENDPOINT` (mặc định `http://localhost:9000`). Không cần AWS account và không đổi hostname sau khi ký.

### Dữ liệu bền vững

Ứng dụng dùng bind mounts tương đối với thư mục chứa `compose.yaml`:

- PostgreSQL: `./data/postgres`
- Storage: `./data/storage`

Docker tự tạo các thư mục nếu chưa có. Thư mục `data/` được loại khỏi Git và Docker build context.

MinIO và SeaweedFS không dùng chung định dạng dữ liệu. Nếu đường dẫn storage đã có dữ liệu từ provider khác, dừng lại để sao lưu và lên kế hoạch migration; không trỏ MinIO vào đó rồi kỳ vọng tự chuyển đổi.

Không xóa hai thư mục này khi muốn giữ dữ liệu. Không dùng lệnh dọn volume/container hàng loạt. Nếu gặp lỗi quyền host, kiểm tra owner/UID và cơ chế rootless/SELinux trước; không `chmod -R 777` hoặc thay quyền cả thư mục người dùng. Sao lưu database và storage cùng chính sách nhất quán trước khi dùng dữ liệu thật.

## Chạy ứng dụng bằng npm

Cần PostgreSQL đã migrate và một S3 endpoint được phép sử dụng. Có thể chạy auth/catalog/draft mà chưa có S3; upload và cleanup sẽ không hoạt động khi storage không sẵn sàng. API readiness hiện kiểm tra database/migration, không kiểm tra storage.

```sh
npm ci --ignore-scripts
npm run db:generate
```

Tạo `.env` từ file mẫu, sửa `DATABASE_URL` và các biến S3 phù hợp. API tự đọc `.env` ở root; file phải có `JWT_SECRET` dài ít nhất 32 ký tự và đủ biến storage dù chưa dùng upload.

```sh
npm run db:migrate
npm run dev:api
```

Ở terminal khác, frontend local cần rewrite tới API host, không phải hostname Docker:

```sh
API_INTERNAL_URL=http://localhost:4000 npm run dev:web
```

`API_INTERNAL_URL` được Next.js đọc lúc build. Nếu chạy production frontend trên host:

```sh
API_INTERNAL_URL=http://localhost:4000 npm run build -w apps/web
npm run start -w apps/web
```

## Kiểm thử

### Unit/component, kiểu dữ liệu và lint

```sh
npm test
npm run typecheck
npm run lint
npm run build
npm run test:infra
npm audit
```

### Integration với PostgreSQL thật

`compose.test.yaml` là file độc lập, **không ghép với compose.yaml**. Database test dùng tên `courses_test`, cổng `55432` và tmpfs; không dùng dữ liệu ứng dụng hoặc database cá nhân. Test helper xóa dữ liệu trong database test giữa các test; không trỏ `DATABASE_URL` tới dữ liệu cần giữ.

Nếu chưa có test PostgreSQL:

```sh
docker compose -f compose.test.yaml -p open-courses-test up -d postgres
```

Nếu container test đã chạy, giữ nguyên, không recreate hoặc `down -v` để thêm storage. Áp dụng schema vào đúng database test:

```sh
DATABASE_URL=postgresql://courses_test:test-only-password@localhost:55432/courses_test npm run db:migrate
npm run test:integration
```

Các credentials ở đây là test-only công khai. Integration suite hiện không cần service storage.

### Browser E2E: API thật + PostgreSQL thật

Không chạy integration suite cùng lúc với E2E vì integration tests reset database test. Để trống cổng `3000` và `4000`; build trước, dùng rewrite host:

```sh
npm run build -w apps/api
API_INTERNAL_URL=http://localhost:4000 npm run build -w apps/web
npx playwright install chromium
npm run test:e2e
```

Hoặc dùng Chrome cài sẵn, không cần tải Chromium:

```sh
PLAYWRIGHT_CHANNEL=chrome npm run test:e2e
```

Playwright giữ Chromium sandbox bật. Mặc định cấu hình tự khởi động production API/Web với dữ liệu test-only; không cần `.env` thật. Luồng hiện tại kiểm tra đăng ký, cookie, tạo/sửa bản nháp, draft privacy, chặn publish rỗng, logout và đăng nhập lại. Nó không chứng minh upload/phát media thật.

Nếu chỉ định `E2E_BASE_URL`, Playwright không khởi động server. Chỉ trỏ tới môi trường test được phép, vì test sẽ tạo tài khoản và khóa học.

Kiểm chứng riêng client-IP/rate limiting qua production Next ingress, với hai socket client khác nhau và header giả:

```sh
npm run test:e2e:proxy
```

Bộ này tự khởi động API giới hạn2 request/phút và web local; không cần mở browser hoặc storage. Không nhận `E2E_BASE_URL`, không chạy cùng suite khác dùng cổng3000/4000. `npm run test:infra` kiểm tra cấu hình Compose, bucket bootstrap qua HTTP fixture và việc mỗi Playwright config chỉ khai báo đúng một API/một web server; không khởi động container. Compose tests cấp tên image giả chỉ để resolve cấu hình, không xác minh image tồn tại.

## Cấu hình quan trọng

| Biến | Ý nghĩa |
| --- | --- |
| `DATABASE_URL` | PostgreSQL URL; host là localhost khi chạy npm, postgres khi trong Compose |
| `JWT_SECRET` | Ít nhất 32 ký tự; bắt buộc thay khi không còn là local demo |
| `APP_ORIGIN` | Origin frontend chính xác, không path hoặc dấu `/` cuối; mặc định http://localhost:3000 |
| `COOKIE_SECURE` | false cho HTTP local, true khi HTTPS |
| `MINIO_IMAGE` | Tên image output local, mặc định trong mẫu là open-courses-minio:local; recipe build source chính thức chưa được phép thực thi/kiểm chứng |
| `MINIO_CONSOLE_PORT` | Cổng Console loopback, mặc định 9001 |
| `S3_ENDPOINT` | MinIO/S3 endpoint backend dùng HEAD/copy/delete; trong Compose là http://storage:9000 |
| `S3_PUBLIC_ENDPOINT` | Endpoint browser truy cập được, dùng ký POST/GET trực tiếp |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `S3_REGION` | Cấu hình storage; không đưa credentials thật vào source |
| `MAX_VIDEO_BYTES` | Mặc định 1073741824 (1 GiB) |
| `MAX_COURSE_VIDEOS` | Mặc định 100, gồm cả video đang chờ |
| `MAX_USER_STORAGE_BYTES` | Mặc định 10737418240 (10 GiB), tính cả PENDING |
| `AUTH_RATE_LIMIT` | Mặc định 10 request mỗi phút theo IP trên auth controller |
| `JOBS_ENABLED` | false để tắt worker cleanup trong test |
| `API_DOCS_ENABLED` | true để mở Swagger ở /api/docs; mặc định tắt |

Request thay đổi dữ liệu phải có `Origin` khớp `APP_ORIGIN`, kể cả khi dùng curl/API client. Token chỉ đọc từ cookie, không nhận qua query string. Storage dùng path-style addressing; không thay hostname sau khi URL đã được ký.

### Proxy và giới hạn đăng nhập

Frontend dùng Node launcher `server.mjs` cho cả dev/start. Ingress này lấy IP từ kết nối socket, **ghi đè** forwarding headers do caller gửi rồi mới giao cho Next và rewrite `/api`. API chỉ tin hop ngay trước nó khi địa chỉ đó nằm trong `TRUSTED_PROXY_IPS`; mặc định không cấu hình thì không tin proxy. Biến này chỉ nhận các IP chính xác, không nhận `true`, `loopback`, CIDR hoặc wildcard.

Compose cấp web địa chỉ cố định `WEB_PROXY_IP` (mặc định `172.30.226.10`) trên `APP_NETWORK_SUBNET` (`172.30.226.0/24`), và API chỉ tin IP đó. API debug port vẫn loopback-only; request trực tiếp từ peer khác không được chọn rate-limit bucket bằng X-Forwarded-For giả. Nếu subnet trùng mạng sẵn có, sửa cả subnet và web IP cho khớp trước khi start.

Với npm local, file mẫu cho phép `127.0.0.1,::1` vì Next và API cùng host. Đây không phải cách cô lập các chương trình không đáng tin cậy cùng máy. Launcher hiện là ingress trực tiếp; nếu thêm nginx/load balancer/TLS termination, cần thiết kế lại trusted boundary rõ ràng. Không bật trust-proxy toàn cục để chữa lỗi IP. Custom server này chưa dùng Next standalone output.

## Vòng đời video và giới hạn bảo mật

1. API khóa owner rồi course, giữ quota và tạo reservation `PENDING` với staging key ngẫu nhiên.
2. Browser POST trực tiếp lên S3 bằng policy 10 phút, khóa MIME và kích thước đã khai báo.
3. Complete HEAD-check staging, copy sang key cố định riêng cho video rồi kiểm tra bản copy trước khi đánh dấu `READY`. Policy cũ không ghi đè object phát.
4. GET playback kiểm tra quyền trước khi ký URL 15 phút.
5. Xóa metadata cùng transaction ghi deletion job. Worker claim bằng lease/token, retry khi storage lỗi. PENDING quá 24 giờ được dọn; staging giữ đến hết cửa sổ replay.

MIME metadata không phải quét nội dung hay chứng minh file video hợp lệ. Giữ storage khác origin ứng dụng, không phục vụ HTML/SVG upload cùng origin. Signed URL đã cấp và JWT bị sao chép có thể còn hiệu lực đến khi hết hạn; logout chưa có cơ chế thu hồi server-side. Presigned GET không liên tục kiểm tra trạng thái publish sau khi ký.

## Những việc chưa nghiệm thu

- S3 thật: presigned POST exact-size, copy, private bucket, CORS, seek/Range 206.
- Luồng tạo → upload media hợp lệ → publish → khách phát video trong browser.
- Toàn bộ Compose startup và dữ liệu còn nguyên sau restart.
- Hardening production: secret manager, TLS, cookie secure, credentials tối thiểu quyền, backup/restore, observability, abuse controls và storage lifecycle.

Chưa nên public ứng dụng ra Internet hoặc đưa dữ liệu thật vào trước khi hoàn tất các kiểm chứng trên.
