# EKS Lab Hardening

Status: implemented offline per user's request; no cloud apply, no auto-deploy pipeline. Kept one NAT, one worker AZ, single-AZ RDS, x86 Spot nodes (1–2), no monitoring add-on. No Terraform tests added (per user request tests were removed).

## Implemented

1. **API credentials**: `storageCredentials()` in `apps/api/src/config/env.ts` — complete S3_* pair → MinIO/custom; absent pair → AWS SDK default chain (works with Pod Identity and IRSA); `S3_SESSION_TOKEN` allowed only with the pair. `StorageService` omits `credentials` when unset. 30/30 focused tests green.
2. **EKS compute/identity**: `t3a.medium`+`t3.medium` SPOT explicit in `environment/dev/main.tf`; launch template enforces IMDSv2 hop-limit 1 + encrypted gp3 root; node role loses CNI policy; `aws-node` uses a dedicated IRSA role (bootstrap-safe); API/autoscaler/LBC use Pod Identity associations; `eks-pod-identity-agent` addon pinned alongside vpc-cni/kube-proxy/coredns; `bootstrap_self_managed_addons=false`; `upgrade_policy STANDARD`; admin access via explicit `admin_principal_arns` access entries (no implicit creator admin); `endpoint public+private` with required CIDR allowlist.
3. **State/deps**: `terraform/environment/dev/.terraform.lock.hcl` tracked again (root-only lock); module locks ignored; opt-in encrypted/versioned/TLS-only state bucket in `terraform/bootstrap/state`; backend uses native `use_lockfile`, no DynamoDB; `backend.hcl` gitignored with example provided.
4. **ALB/GitOps (prepared, not applied)**: `modules/acm` — cert + Route53 DNS validation gated by `app_domains`/`acm_certificate_arn`/`acm_validation_zone_ids`; LBC IAM role + Pod Identity assoc with pinned upstream v3.7.0 policy JSON; `gitops/` — pinned Gateway API v1.6.0 CRDs + LBC chart 3.7.0 values (no IRSA annotation, ALBGatewayAPI on, NLB off), shared `Gateway`+`LoadBalancerConfiguration` (internet-facing, `defaultCertificate`, restricted `allowedRoutes`), HTTP→HTTPS redirect, `web` HTTPRoute, default-deny + scoped NetworkPolicies.
5. **RDS**: postgres pinned explicit `db.t4g.micro` 20 GiB gp3 from main; `database_url` includes `sslmode=require`.
6. **S3**: TLS-only bucket policy; IAM scoped to `staging/*` and `videos/*` object paths; local MinIO static keys still supported.

## Verification

- `terraform init -backend=false` + `validate`: **Success** (aws provider 6.73.0 from tracked lock).
- `terraform fmt -check -recursive`: clean.
- API: focused env+storage tests 30/30; credential-chain test proves SDK default chain signs presigned POST/GET with session token.
- GitOps: 12 YAML docs parsed offline (kustomization, LBC values, GatewayClass, LoadBalancerConfiguration, Gateway, namespaces, 3 NetworkPolicies, 2 HTTPRoutes).
- `git diff --check` clean; `backend.hcl` and module lockfiles verified ignored; root lockfile tracked.

## Not verified / remaining inputs

No authenticated AWS discovery ran in this session — the exact region-compatible `kubernetes_version`, four addon builds and autoscaler patch still must be filled in `dev.tfvars` via `terraform/scripts/discover-eks-versions.mjs` or `aws eks describe-addon-versions`. `eks_admin_principal_arns` and `eks_public_access_cidrs` are required inputs. Live checks still open: ALB trust boundary vs the app's custom ingress (rate limiting sees ALB peer IP until ingress trusts the public-subnet CIDRs — app_env exposes subnet CIDR outputs for that), Spot capacity in the chosen AZ, Pod Identity agent on node AMI, Route53 zone for new cert, and actual scale-out.
