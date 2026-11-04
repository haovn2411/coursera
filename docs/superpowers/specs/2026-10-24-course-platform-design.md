# Thiết kế MVP nền tảng khóa học

## Mục tiêu

Xây dựng một ứng dụng học và chia sẻ khóa học miễn phí. Một tài khoản có thể vừa tạo khóa học, upload video, vừa học khóa học do tài khoản khác đăng. Dashboard là dashboard cá nhân, nằm ngay trong ứng dụng Next.js, không phải một ứng dụng admin riêng.

## Yêu cầu từ người dùng

- Backend NestJS, frontend Next.js, database PostgreSQL.
- Lưu file/video qua S3 API; người dùng chọn MinIO cho storage local (2026-10-24).
- Đăng ký, đăng nhập bằng JWT; chưa xác thực email.
- Quản lý khóa học và video thuộc khóa học; upload và xem video.
- Tất cả khóa học đều miễn phí, không thanh toán ở giai đoạn này.
- Dashboard tổng quan nội dung của tài khoản.
- Docker Compose lưu dữ liệu trên host trong `./data/` cạnh `compose.yaml` (cập nhật theo yêu cầu ngày 2026-10-26).
- Sử dụng plugin Superpowers và phát triển theo TDD.

## Quyết định mặc định của người triển khai

Các lựa chọn sau là mặc định kỹ thuật, không phải các yêu cầu đã được người dùng xác nhận riêng:

- Monorepo npm workspaces: `apps/api` và `apps/web`.
- TypeScript cho cả hai ứng dụng; Prisma quản lý schema và migration PostgreSQL.
- Theo lựa chọn MinIO của người dùng, Compose bắt buộc `MINIO_IMAGE` chỉ định nguồn đã được duyệt; không có image mặc định/mirror fallback. Các lần pull official image trước đó không thành công. Source release tham chiếu `RELEASE.2025-10-15T17-29-55Z` có bản vá so với tháng 9 nhưng không chứng minh có container tag tải được; Community repository hiện archived. Hiện chỉ kiểm chứng cấu hình/bootstrap HTTP fixture, chưa có runtime MinIO. Backend giữ AWS SDK và presigned URLs qua S3 API; không cần tài khoản AWS.
- Dùng `./data/postgres` và `./data/storage` cho bind mounts, tương đối với thư mục chứa `compose.yaml`. Thư mục dữ liệu được loại khỏi Git và Docker build context.
- Mọi tài khoản đều có quyền tạo khóa học. Chỉ chủ sở hữu được sửa/xóa khóa học, thêm/xóa/sắp xếp video và xem dữ liệu dashboard của họ. Chưa có super-admin, phân vai hoặc kiểm duyệt.
- Khóa học mới ở trạng thái draft. Chủ sở hữu chủ động publish khi có ít nhất một video đã upload hoàn tất. Khách chỉ thấy khóa học published; chủ sở hữu có thể xem draft của mình.
- Nội dung published miễn phí và xem được không cần đăng nhập. Đăng nhập cần thiết để quản lý nội dung và mở dashboard.
- Giao diện tiếng Việt, responsive, không sao chép nhận diện thương hiệu Coursera. Tên làm việc của sản phẩm: Open Courses.
- JWT access token tồn tại 15 phút, được đặt trong cookie HttpOnly; không lưu token vào localStorage. MVP chưa có refresh token, đăng xuất xóa cookie. Token đã phát hành có thể còn hiệu lực đến khi hết hạn; không hứa hẹn thu hồi toàn bộ token ngay lập tức.
- Mật khẩu hash bằng scrypt với salt ngẫu nhiên hoặc thư viện password hashing được duy trì; không lưu plaintext. Kiểm tra mật khẩu tối thiểu 10 ký tự, tối đa 128; email chuẩn hóa và unique ở database.
- Next.js reverse-proxy `/api/*` tới NestJS để browser dùng cùng origin. Request làm thay đổi dữ liệu phải kiểm tra Origin theo allowlist; cookie SameSite=Lax. Các endpoint chỉ sử dụng JWT từ cookie, không chấp nhận token từ query string.
- Video MP4/WebM phát trực tiếp bằng HTML5 video, có HTTP Range qua S3. Chưa có HLS/transcode, DRM hoặc xử lý video nền.

## Phạm vi MVP

### Tài khoản

Đăng ký bằng tên hiển thị, email, mật khẩu. Đăng nhập bằng email/mật khẩu. API không trả password hash. Email trùng bị từ chối; sai email/mật khẩu trả cùng một thông báo. Có endpoint xem tài khoản hiện tại và đăng xuất. Rate limit các endpoint auth; validation DTO và giới hạn request body.

### Khóa học

Khóa học có id UUID, title, description, ownerId, status (DRAFT/PUBLISHED), createdAt, updatedAt. Danh mục công khai có phân trang và tìm kiếm tiêu đề; nội dung draft không được lộ qua danh sách, chi tiết hoặc video URL.

Chủ sở hữu có thể tạo, sửa, publish/unpublish, xóa khóa học. Chỉ publish được khi có video READY. Cần unpublish trước khi xóa video READY cuối cùng của khóa học published để không xuất bản khóa học rỗng. Dashboard trả về tổng khóa học, khóa học published, tổng video READY, cùng danh sách khóa học của chính tài khoản. Chưa theo dõi số lượt xem, thời lượng xem hoặc tiến độ học; không dựng số liệu giả.

### Video và file

Video có id UUID, courseId, title, position, objectKey, contentType, sizeBytes, status (PENDING/READY), createdAt. Cặp courseId/position là unique; tạo vị trí mới một cách an toàn trước request đồng thời. MVP đổi thứ tự bằng một request chứa toàn bộ danh sách id READY của course, transaction bảo đảm không trùng vị trí.

Luồng upload:

1. Chủ khóa học gửi title, MIME, size tới API xin upload intent.
2. API kiểm tra quyền và quota, tạo video PENDING và object key ngẫu nhiên; trả presigned POST policy có thời hạn 10 phút, giới hạn size và MIME. Không tin filename làm object key.
3. Browser upload trực tiếp lên S3-compatible storage. Bucket private, CORS chỉ cho frontend origin.
4. Browser gọi complete. API HEAD staging object, đối chiếu kích thước và content type; copy sang immutable final key `videos/<videoId>`, HEAD-check bản copy rồi mới thành READY. Policy upload staging còn hiệu lực không ghi đè được object phát. Staging được enqueue xóa sau 24 giờ, vượt cửa sổ policy 10 phút. Object chưa tồn tại hoặc sai thông tin không thành READY. MIME metadata không chứng minh nội dung file an toàn; MVP không phục vụ HTML/SVG/script upload như nội dung cùng origin và dùng origin storage riêng.
5. Video READY được phát bằng presigned GET tồn tại 15 phút; API kiểm tra khóa học published hoặc người gọi là chủ khóa học trước khi ký URL.

Mặc định tối đa 1 GiB/video, 100 video/course và 10 GiB/tài khoản (tính cả PENDING); giới hạn cấu hình qua môi trường. Quota được giữ bằng transaction/lock để request song song không vượt giới hạn. Chỉ hỗ trợ upload video trong MVP; ảnh bìa và attachment tổng quát để sau. Giữ interface storage có khả năng tái sử dụng cho file khi mở rộng.

Xóa video hoặc course phải dọn object S3. Vì PostgreSQL và S3 không chung transaction, ghi storage deletion job vào PostgreSQL cùng transaction xóa metadata, worker idempotent retry xóa object. Job tồn tại qua restart; object chưa xóa không còn được cấp playback URL. Signed URL đã cấp có thể còn dùng được trong thời gian hiệu lực.

Có tác vụ dọn PENDING quá 24 giờ và object tương ứng; không được xóa upload mới đang chạy. Chưa có multipart/resumable upload, nên giới hạn 1 GiB là trần mặc định chứ không bảo đảm upload luôn ổn định trên mọi mạng.

## Trang và trải nghiệm

- `/`: danh mục khóa học published, tìm kiếm, phân trang, trạng thái loading/empty/error.
- `/register`, `/login`: biểu mẫu truy cập, lỗi theo trường và lỗi toàn cục; không redirect tới URL bên ngoài qua tham số returnTo.
- `/courses/[id]`: thông tin course và danh sách video READY theo position.
- `/courses/[id]/watch/[videoId]`: player và danh sách bài; kiểm tra video thực sự thuộc course.
- `/dashboard`: số liệu thực lấy từ backend và danh sách khóa học của tài khoản.
- `/dashboard/courses/new`: tạo draft.
- `/dashboard/courses/[id]`: sửa thông tin, upload có progress/error/retry, sắp xếp/xóa video, publish/unpublish và xóa course có xác nhận.

Giao diện có nhãn biểu mẫu, keyboard focus, thông báo lỗi dễ đọc, responsive. Dashboard ban đầu chỉ cần số đếm và danh sách; không cần biểu đồ vì chưa có chuỗi dữ liệu thời gian.

## Kiến trúc API

Prefix `/api`, OpenAPI ở `/api/docs` chỉ khi bật `API_DOCS_ENABLED=true`. Các domain folders NestJS: Config, Database, Auth, Courses, Videos, Storage, Dashboard, Jobs, Health; MVP hiện wire providers/controllers trong AppModule chung, chưa tách domain modules riêng. Frontend tải dữ liệu client-side qua same-origin rewrite, chưa SSR dữ liệu private.

Các nhóm endpoint:

- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`.
- `GET /api/courses`, `GET /api/courses/:id`.
- `POST /api/courses`, `PATCH /api/courses/:id`, `DELETE /api/courses/:id`.
- `POST /api/courses/:id/publish`, `POST /api/courses/:id/unpublish`.
- `POST /api/courses/:id/videos/upload-intent`, `POST /api/videos/:id/complete`.
- `GET /api/videos/:id/playback`, `DELETE /api/videos/:id`.
- `PUT /api/courses/:id/video-order`.
- `GET /api/dashboard`, `GET /api/dashboard/courses`.
- `GET /api/health/live`, `GET /api/health/ready`.

Mọi id phải validate UUID; DTO whitelist và reject thuộc tính không khai báo. API không chấp nhận ownerId/status/objectKey do client tự gán ngoài flow được cho phép. Trả lỗi có cấu trúc thống nhất, không trả stack trace hoặc secret. Nội dung người dùng render như text, không render HTML tùy ý.

## Docker và cấu hình

Compose gồm postgres, storage (MinIO), init-bucket (one-shot), migrate (one-shot), api, web. Chỉ api mới cần chạy tác vụ jobs với cơ chế claim job an toàn; chưa cần Redis. API chờ DB healthy, migration và bucket initialization hoàn tất; web chờ API ready và gọi qua tên service nội bộ. Web ở `localhost:3000`; API local ở `localhost:4000`; MinIO API `localhost:9000`, Console `localhost:9001`, đều bind loopback. Backend endpoint `http://storage:9000` tách biệt endpoint browser dùng ký URL. MinIO CORS cấu hình cấp server bằng APP_ORIGIN; bootstrap tạo bucket private, xóa bucket policy, kiểm tra anonymous access và preflight POST. Test storage dùng tmpfs, cổng 59000 và không publish Console. Full stack runtime/persistence chưa kiểm chứng; official image trước đó không pull được, mirror bên thứ ba không được duyệt.

Postgres và storage dùng bind mounts tương đối trong `./data/` như trên; không dùng thư mục source ứng dụng làm nơi lưu media. Docker image multi-stage, chạy user không phải root khi phù hợp. `.env.example` chỉ có giá trị development được ghi rõ; production phải thay secret, bật HTTPS, cấu hình secure cookie và origin. Không tạo tài khoản mặc định có mật khẩu cố định. Không đưa dữ liệu thật hay credentials lên dịch vụ ngoài.

## Quy trình TDD và kiểm chứng

Mỗi lát chức năng phải có bằng chứng RED → GREEN → REFACTOR. Chạy test mới trước implementation và xác nhận thất bại do thiếu hành vi, không phải vì lỗi cấu hình. Test unit backend bằng Jest; API integration chạy Nest thật với PostgreSQL test riêng, hiện video/jobs dùng MemoryStorage double; AWS SDK unit tests dùng HTTP fixture. Các test này không thay cho acceptance S3 thật. Frontend component bằng Vitest/Testing Library; trình duyệt bằng Playwright. Real S3/media journey còn chờ quyền chạy storage.

Các ca quan trọng: email trùng và concurrent signup; hash/verify mật khẩu; JWT thiếu/sai/hết hạn; cookie và Origin; ownership; draft privacy; upload chưa tồn tại/sai size; giới hạn và quota đồng thời; idempotent complete/delete; publish course rỗng; reorder transaction; worker retry; playback cross-course; dashboard không lẫn dữ liệu người khác. E2E hoàn chỉnh hai tài khoản: đăng ký, tạo khóa học, upload video mẫu hợp lệ nhỏ, publish, xem từ tài khoản khác, kiểm tra tài khoản khác không sửa được.

Lệnh mục tiêu: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:integration`, `npm run test:e2e`, `docker compose config`, sau đó smoke test container và kiểm chứng persistence qua restart mà không xóa dữ liệu.

Không tuyên bố test pass hoặc app hoạt động nếu chưa thực sự chạy được. Không viết implementation thay cho TDD nếu môi trường không thể chạy test.

## Ngoài phạm vi

Thanh toán, xác thực email, quên mật khẩu, OAuth, refresh token/đa thiết bị, role super-admin, moderation, bình luận, đánh giá, enrollment, chứng chỉ, tiến độ học, analytics lượt xem, tìm kiếm full-text, thumbnail, attachment, HLS/transcoding, CDN, production deployment và backup tự động.

## Trạng thái triển khai — 2026-10-24

Workspace ban đầu trống, không phải Git repository. Blocker classifier lúc thiết kế đã hết với cấu hình model người dùng chọn; không sửa permission settings để vượt chặn. Dependencies cài được và implementation có RED/GREEN evidence. Final verification: API29unit, PostgreSQL31integration, frontend57tests, config5tests, browser auth1 và proxy socket2 đều qua; typecheck/lint/build/audit0 qua. Browser dùng production Nest/Next, PostgreSQL thật và Chrome sandbox bật. Independent review findings về null PATCH/proxy throttling và frontend upgrade shutdown đã sửa có regression coverage. Hai Docker images build thành công nhưng chưa nghiệm thu runtime stack. Xem README và progress ledger cho bằng chứng; không coi số liệu này là nghiệm thu toàn bộ media flow.

MinIO follow-up: fresh API29, web57, PostgreSQL31, infra12 tests và typecheck/lint/build đều qua. Compose config dùng image reference giả chỉ để resolve, không pull/run. Storage local đã chọn MinIO; cấu hình không đồng nghĩa image đã pull/chạy được. Không khẳng định real MinIO/S3, video browser journey hay Compose persistence đã hoạt động. Không khởi tạo Git hay commit khi chưa được người dùng yêu cầu.
