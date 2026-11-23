# Terraform — Open Courses lab trên AWS

Hạ tầng lab (chi phí thấp) để chuẩn bị deploy app lên EKS: VPC, RDS Postgres,
S3 + IAM role (IRSA), EKS cluster.

```text
terraform/
├── modules/
│   ├── vpc/   VPC + subnets + 1 IGW + 1 NAT gateway
│   ├── eks/   Cluster + managed node group + OIDC provider (IRSA) + addons
│   ├── rds/   Postgres single-AZ + subnet group + security group
│   └── s3/    Private bucket + CORS + lifecycle staging/ + IAM role IRSA
└── environment/
    └── dev/   Root stack gọi 4 module trên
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
| `module.s3` IAM role | `S3_ACCESS_KEY`/`S3_SECRET_KEY` | IRSA — pod tự lấy credential, không cần static key |
| `module.eks` | chạy bằng Docker compose | nơi deploy API + web sau này |

## Quyết định lab (đọc trước khi nâng lên prod)

- **1 NAT gateway**, **node group gói trong `azs[0]`**, **RDS single-AZ** —
  rẻ, nhưng mất AZ là mất workload.
- Mạng có **2 public subnets**, **2 app-private subnets**, **2 RDS-private subnets**, chia đều qua **2 AZ**. NAT nằm ở public subnet đầu tiên; chỉ app-private có route mặc định qua NAT. RDS-private chỉ có route nội bộ VPC. Worker nodes và RDS vẫn chạy ở AZ đầu tiên; control plane ENIs dùng cả hai app subnets.
- RDS: `skip_final_snapshot`, `deletion_protection = false`, không backup —
  `terraform destroy` mất sạch dữ liệu.
- EKS API endpoint **public** để kubectl chạy từ máy local; access qua
  `authentication_mode = "API"` + quyền admin cho người tạo cluster.
- State để **local**; `backend.tf` có sẵn mẫu S3 backend khi cần share.

## Pin version trước khi chạy

Cần Terraform `>= 1.10`, AWS provider `~> 6.0`, AWS CLI và credentials có quyền đọc EKS. Theo yêu cầu của repo, `.terraform.lock.hcl` ở mọi thư mục Terraform được Git ignore và chỉ giữ local. File này không chứa secrets; trade-off là hai máy có thể resolve provider version khác nhau khi init lần đầu. Các build EKS add-on và image autoscaler vẫn bắt buộc pin riêng trong tfvars.

Không dùng default Kubernetes `1.37` trước đây làm bằng chứng AWS hỗ trợ. Stack hiện yêu cầu nhập rõ `kubernetes_version`, `addon_versions` và `cluster_autoscaler_version`. Các placeholder trong tfvars example cố ý không hợp lệ: phải thay bằng release thực tế, không dùng `latest`.

Từ root repo, dùng helper chỉ đọc để lấy version đang có tại region:

```sh
node terraform/scripts/discover-eks-versions.mjs ap-southeast-1
# Thay <minor> bằng version có trong kết quả trên:
node terraform/scripts/discover-eks-versions.mjs ap-southeast-1 <minor>
```

Chọn build tương thích cho `vpc-cni`, `kube-proxy`, `coredns` rồi ghi chính xác vào `addon_versions` trong `terraform.tfvars`. Helper không tự chọn hoặc cập nhật bản mới nhất mỗi lần plan. EKS vẫn kiểm tra compatibility khi cài add-on; cú pháp version hợp lệ không chứng minh release đó tồn tại.

Chọn một image Cluster Autoscaler đã phát hành ở `registry.k8s.io/autoscaling/cluster-autoscaler:v<major>.<minor>.<patch>`, cùng minor với EKS. Tham khảo [Cluster Autoscaler releases](https://github.com/kubernetes/autoscaler/releases). Không dùng version của VPC CNI/CoreDNS để suy ra version Kubernetes vì chúng có chu kỳ release riêng.

## Chạy

```sh
cd terraform/environment/dev
cp terraform.tfvars.example terraform.tfvars   # sửa nếu cần
terraform init
terraform plan
terraform apply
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

Khi deploy app, service account của API trong namespace `open-courses` cần
annotation IRSA:

```yaml
apiVersion: v1
kind: ServiceAccount
metadata:
  name: api
  namespace: open-courses
  annotations:
    eks.amazonaws.com/role-arn: <s3_role_arn>
```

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

Public endpoint ở đây là Kubernetes API dùng bởi `kubectl`, không phải URL website. Chưa khai báo `public_access_cidrs` nên đường public nhận kết nối từ mọi IPv4 nguồn theo mặc định EKS; người gọi vẫn phải được xác thực và phân quyền. Private endpoint vẫn bật để nodes gọi API qua mạng nội bộ.

Có thể giới hạn `public_access_cidrs` vào IP public của operator (ví dụ tài liệu `203.0.113.10/32`) để thêm lớp lọc mạng. Không áp dụng IP ví dụ đó vào hạ tầng thật. Đổi mạng/VPN làm IP thay đổi có thể mất truy cập public. Lượt thay đổi autoscaler này giữ nguyên endpoint, không tự đoán IP hay khóa quyền truy cập của operator.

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
  chặn. Đổi trong `terraform.tfvars` rồi `apply` lại.
- AWS SDK trong app dùng `forcePathStyle` — S3 AWS thật vẫn chấp nhận
  path-style, presigned URL hoạt động bình thường.
- Chi phí tham khảo: EKS control plane ~$72/tháng + node t3.medium + NAT +
  RDS t4g.micro. `terraform destroy` khi không dùng.
- Cần AWS credentials đủ quyền (VPC/EC2, EKS, RDS, S3, IAM) trước khi apply —
  IAM role/policy creation là phần nhạy nhất.
