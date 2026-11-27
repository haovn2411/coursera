# Terraform — Open Courses lab trên AWS

Hạ tầng lab (chi phí thấp) để chuẩn bị deploy app lên EKS: VPC, RDS Postgres,
S3 + IAM role (Pod Identity), EKS cluster.

```text
terraform/
├── bootstrap/state/  S3 bucket tùy chọn cho remote state + lockfile
├── modules/
│   ├── acm/   DNS-validated certificate cho ALB (tùy chọn theo domain)
│   ├── vpc/   VPC + subnets + 1 IGW + 1 NAT + S3 Gateway endpoint
│   ├── eks/   Cluster + managed node group Spot + Pod Identity + addons
│   ├── rds/   Postgres single-AZ + subnet group + security group
│   └── s3/    Private bucket + CORS + lifecycle staging/ + IAM role (Pod Identity)
└── environment/
    └── dev/   Root stack gọi các module trên

gitops/       Manifest cho Argo CD/Flux: Gateway API CRDs, LBC install,
              shared Gateway + HTTPRoutes, NetworkPolicies (không do Terraform apply)
```

## Naming và subnet

Resource do module đặt tên dùng format `<environment>-<project>-<service>-...`, mặc định `dev-open-courses-...`:

| Resource | Tên mặc định |
|---|---|
| VPC | `dev-open-courses-vpc` |
| NAT | `dev-open-courses-vpc-nat` |
| EKS cluster | `dev-open-courses-eks` |
| Node group | `dev-open-courses-eks-app-nodes` |
| EKS cluster IAM role | `dev-open-courses-eks-cluster-role` |
| Autoscaler IAM role | `dev-open-courses-eks-autoscaler-role` |
| RDS | `dev-open-courses-rds-postgres` |
| RDS subnet group | `dev-open-courses-rds-subnet-group` |
| RDS security group | `dev-open-courses-rds-sg` |
| S3 bucket | `dev-open-courses-s3-media-<account-id>` |
| S3 API IAM role | `dev-open-courses-s3-api-role` |

AWS vẫn tự sinh ID/tên cho một số thành phần con như ASG của managed node group, ENI và cluster security group. Không đổi namespace/ServiceAccount Kubernetes chỉ vì đổi prefix AWS.

Với VPC mặc định `10.20.0.0/16`:

| Nhóm | AZ-a | AZ-b | Default route |
|---|---|---|---|
| Public | `10.20.0.0/20` | `10.20.16.0/20` | Internet Gateway |
| App private | `10.20.32.0/20` | `10.20.48.0/20` | 1 NAT ở public AZ-a |
| RDS private | `10.20.64.0/20` | `10.20.80.0/20` | Không có |

Chỉ public/app subnets có EKS/load-balancer discovery tags; RDS subnets không được chọn để đặt load balancer.

Đổi prefix của tài nguyên đã triển khai có thể buộc Terraform thay thế cluster, RDS, bucket hoặc IAM roles. Các `moved` blocks chỉ bảo toàn địa chỉ state của cặp app subnets/route table cũ, không ngăn thay thế do đổi tên resource. Luôn xem plan trước khi apply; không áp dụng thẳng vào môi trường có dữ liệu cần giữ.

## Quan hệ với app

| Terraform tạo | Thay thế trong app | Cách app dùng |
|---|---|---|
| `module.rds` | service `postgres` trong compose | `DATABASE_URL` (output `database_url`, sensitive) |
| `module.s3` bucket | MinIO `storage` | `S3_BUCKET`, `S3_ENDPOINT=https://s3.<region>.amazonaws.com` |
| `module.s3` IAM role | `S3_ACCESS_KEY`/`S3_SECRET_KEY` | Pod Identity — pod tự lấy credential, không cần static key hay annotation |
| `module.eks` | chạy bằng Docker compose | nơi deploy API + web sau này |

## Quyết định lab (đọc trước khi nâng lên prod)

- **1 NAT gateway**, **node group gói trong `azs[0]`**, **RDS single-AZ**, **nodes SPOT** (`t3a.medium`/`t3.medium`, 1–2) — rẻ, nhưng Spot có thể bị thu hồi và mất AZ là mất workload.
- Mạng có **2 public subnets**, **2 app-private subnets**, **2 RDS-private subnets**, chia đều qua **2 AZ**. NAT nằm ở public subnet đầu tiên; chỉ app-private có route mặc định qua NAT. RDS-private chỉ có route nội bộ VPC. Worker nodes và RDS vẫn chạy ở AZ đầu tiên; control plane ENIs dùng cả hai app subnets.
- RDS: `skip_final_snapshot`, `deletion_protection = false`, không backup —
  `terraform destroy` mất sạch dữ liệu.
- EKS API endpoint **public** giới hạn bởi `eks_public_access_cidrs`; quyền admin chỉ cho các role trong `eks_admin_principal_arns`, **người tạo cluster không tự có quyền**.
- **Workload identity**: VPC CNI dùng IRSA (bootstrap trước node), còn API/autoscaler/LBC dùng **EKS Pod Identity**. Node role chỉ còn quyền worker + pull ECR; IMDSv2 hop-limit 1 chặn pod lấy node credentials; ổ đĩa gp3 encrypted.
- State để **local** mặc định; `bootstrap/state` tạo bucket state (versioning + encrypt + TLS-only), sau đó `backend.hcl` dùng **native lockfile** (`use_lockfile`), không cần DynamoDB.
- `.terraform.lock.hcl` của **environment root được commit** để pin providers; lock riêng của child modules bị ignore.

## Pin version trước khi chạy

Cần Terraform `>= 1.10`, AWS provider `~> 6.0`, AWS CLI và credentials có quyền đọc EKS. Theo yêu cầu của repo, `.terraform.lock.hcl` ở mọi thư mục Terraform được Git ignore và chỉ giữ local. File này không chứa secrets; trade-off là hai máy có thể resolve provider version khác nhau khi init lần đầu. Các build EKS add-on và image autoscaler vẫn bắt buộc pin riêng trong tfvars.

Version được **pin trực tiếp trong `environment/dev/main.tf`**, không cho override qua tfvars — muốn nâng version thì sửa số trong file rồi `plan` lại:

| Thành phần | Pin |
|---|---|
| Kubernetes | `1.37` |
| vpc-cni | `v1.23.2-eksbuild.12` |
| kube-proxy | `v1.37.0-eksbuild.39` |
| coredns | `v1.14.7-eksbuild.35` |
| eks-pod-identity-agent | không pin — AWS không công bố build theo minor, EKS tự chọn bản tương thích |
| cluster-autoscaler | `v1.37.0` |

Khi cần verify version khác tại region, helper chỉ đọc:

```sh
node terraform/scripts/discover-eks-versions.mjs ap-southeast-1 <minor>
```

## Chạy

```sh
cd terraform/environment/dev
cp terraform.tfvars.example dev.tfvars   # điền version và CIDR thực tế
terraform init
terraform plan -var-file=dev.tfvars
terraform apply -var-file=dev.tfvars
```

Sau khi apply:

```sh
# trỏ kubectl vào cluster
aws eks update-kubeconfig --name <eks_cluster_name> --region ap-southeast-1

# lấy giá trị app cần
terraform output -raw database_url   # sensitive
terraform output s3_role_arn         # gắn vào service account
terraform output app_env             # S3_ENDPOINT/BUCKET/REGION
```

Khi deploy app, ServiceAccount `api` trong namespace `open-courses` **không cần annotation** — Pod Identity association do Terraform tạo đã bind role S3 vào đúng `open-courses/api`. Trong pod chỉ cần để AWS SDK tự resolve credentials (không truyền `S3_ACCESS_KEY`/`S3_SECRET_KEY`); code API đã hỗ trợ cả hai chế độ này, nên local MinIO vẫn dùng được key.

## Ingress: Gateway API → ALB do controller quản lý

Terraform **không tạo ALB**. Terraform chỉ tạo IAM role + Pod Identity cho AWS Load Balancer Controller và (tuỳ chọn) certificate ACM trong `modules/acm`. ALB, listeners, rules, target groups do **AWS Load Balancer Controller v3.7.0** tạo từ `Gateway`/`HTTPRoute` trong `gitops/`.

Để bật public routing trong `dev.tfvars`:

```hcl
app_domains           = ["courses.example.com"]
acm_certificate_arn   = null                       # hoặc ARN cert có sẵn cùng region
acm_validation_zone_ids = { "courses.example.com" = "<public-zone-id>" }
app_origins           = ["https://courses.example.com"]
```

Sau `apply`, cài theo `gitops/README.md`: pinned CRDs → controller chart `3.7.0` → shared `Gateway` + `HTTPRoute`. Một Gateway = một ALB dùng chung cho nhiều domain.

## Cluster Autoscaler: cài sau khi tạo cluster

Terraform tạo IAM role IRSA riêng cho `kube-system/cluster-autoscaler`, policy giới hạn quyền scale vào ASG của node group, và hai discovery tags trên chính ASG. Không dùng role S3 của ứng dụng hoặc quyền admin của node để scale.

Terraform xuất manifest gồm ServiceAccount, RBAC và Deployment dùng image đã pin. Nó **không tự cài Deployment** và không có Helm/Kubernetes provider trong lần tạo cluster. Sau khi apply hạ tầng và trỏ kubeconfig vào đúng cluster:

```sh
cd terraform/environment/dev
# Kiểm tra context trước khi thay đổi cluster:
kubectl config current-context
terraform output -raw cluster_autoscaler_manifest | kubectl apply -f -
kubectl -n kube-system rollout status deployment/cluster-autoscaler
kubectl -n kube-system logs deployment/cluster-autoscaler --tail=100
```

- Khi pod Pending do không đủ tài nguyên đã khai báo trong `resources.requests`, autoscaler có thể tăng node từ 1 đến 2; khi node thừa và có thể di chuyển pod an toàn thì giảm về 1. Không phải mọi pod Pending đều giải quyết được bằng thêm node.
- Scale-out tạo thêm EC2 nên phát sinh chi phí. CPU thực tế cao không tự tăng node nếu không có pod cần chỗ; HPA để tăng số pod chưa nằm trong phạm vi này.
- Giữ tối thiểu 1 node để autoscaler và add-on có chỗ chạy. `desired_size` chỉ dùng khi tạo node group; Terraform bỏ qua drift của trường này để không ghi đè quyết định autoscaler. Terraform vẫn quản lý min/max.
- Deployment được đánh dấu không tự evict; scale-down tuân theo PDB và khả năng xếp lại pod. Chờ scale-up/scale-down mất thời gian; không đảm bảo tức thì.
- Muốn kiểm chứng thật: đặt resource requests hợp lý, tạo workload test có kiểm soát khiến một node không đủ chỗ, theo dõi Pending, logs và số node, rồi xóa workload để quan sát scale-in. Không coi test mock là bằng chứng đã scale được trên AWS.
- Khi nâng EKS, cập nhật cả add-on pins và autoscaler cùng minor rồi apply lại manifest. Khi teardown, xóa autoscaler workload trước khi destroy IAM/cluster: `terraform output -raw cluster_autoscaler_manifest | kubectl delete -f -`.

## Public endpoint không đồng nghĩa quyền admin công khai

Public endpoint ở đây là Kubernetes API dùng bởi `kubectl`, không phải URL website. `eks_public_access_cidrs` là input bắt buộc trong `dev.tfvars`, truyền vào `vpc_config.public_access_cidrs` của cluster. Không có default mở cho mọi IP. Người gọi nằm trong CIDR được phép vẫn phải được xác thực và phân quyền. Private endpoint vẫn bật để nodes gọi API qua mạng nội bộ.

```hcl
# Ví dụ tài liệu, thay bằng IP public thực hoặc CIDR VPN của bạn:
eks_public_access_cidrs = ["203.0.113.10/32"]
```

CIDR phải là IPv4 hợp lệ và danh sách không được rỗng khi public endpoint bật. `0.0.0.0/0` mở cho mọi IPv4 nguồn; không dùng nếu muốn giới hạn. Đổi mạng/VPN làm IP thay đổi có thể mất truy cập public cho đến khi cập nhật allowlist. File `dev.tfvars` không được Terraform tự load theo tên này, nên luôn truyền `-var-file=dev.tfvars` khi plan/apply.

Instance type không cần truyền từ `dev.tfvars`: node group dùng default `t3.medium` của module EKS; RDS dùng default `db.t4g.micro` của module RDS.

## Kiểm tra offline

```sh
terraform -chdir=terraform fmt -check -recursive
terraform -chdir=terraform/environment/dev init -backend=false
terraform -chdir=terraform/environment/dev validate
```

Các lệnh trên chỉ kiểm tra định dạng và cấu trúc Terraform, không xác nhận AWS chấp nhận version, không triển khai hay kiểm chứng scale runtime. Chưa thêm monitoring add-on.

## Lưu ý

- `app_origins` phải là **origin thật** của frontend sau deploy (domain hoặc
  LoadBalancer), không phải localhost — sai thì browser upload/playback bị CORS
  chặn. Đổi trong `dev.tfvars` rồi `apply` lại.
- AWS SDK trong app dùng `forcePathStyle` — S3 AWS thật vẫn chấp nhận
  path-style, presigned URL hoạt động bình thường.
- Chi phí tham khảo: EKS control plane ~$72/tháng + node Spot t3a/t3.medium + NAT +
  RDS t4g.micro + ALB nếu bật domains. `terraform destroy` khi không dùng.
- `eks_admin_principal_arns` là bắt buộc trong `dev.tfvars` — điền role quản trị
  thực (không phải STS session ARN), không thì không ai truy cập được cluster API.
- Cần AWS credentials đủ quyền (VPC/EC2, EKS, RDS, S3, IAM) trước khi apply —
  IAM role/policy creation là phần nhạy nhất.
