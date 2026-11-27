# GitOps — Open Courses on EKS

Manifest sources for Argo CD / Flux. Nothing here is applied by Terraform —
these are deployed deliberately, in order, after the cluster exists.

## Ownership split

| Owner | Manages |
|---|---|
| Terraform | VPC, EKS, RDS, S3, IAM roles, Pod Identity associations, ACM certificate, DNS |
| This repo's GitOps | Gateway API CRDs, controller install, shared Gateway, HTTPRoutes, Services/Deployments, NetworkPolicies |
| AWS Load Balancer Controller | ALB, listeners, rules, target groups — created from Gateway/HTTPRoute, never duplicated in Terraform |

## Versions pinned

| Artifact | Pin | Verified against |
|---|---|---|
| `aws-load-balancer-controller` chart | `3.7.0` (appVersion/image `v3.7.0`) | aws/eks-charts index, digest `18cf3fd4e3281cf52a4d925435ad1f85a4a7659e16ec83163edcaf333345d867` |
| Controller image | `public.ecr.aws/eks/aws-load-balancer-controller:v3.7.0` | tagged release `v3.7.0` |
| Gateway API standard CRDs | `v1.6.0` | controller `go.mod` in v3.7.0 |
| LBC Gateway CRDs | v3.7.0 tag | `config/crd/gateway/gateway-crds.yaml` |

## Apply order

```sh
# 1. CRDs first — the controller watches for them
kubectl kustomize gitops/crds/gateway-api | kubectl apply -f -

# 2. Controller — Pod Identity is already wired by Terraform; no IRSA annotation
helm repo add eks https://aws.github.io/eks-charts
helm template aws-load-balancer-controller eks/aws-load-balancer-controller \
  --version 3.7.0 --namespace kube-system \
  -f gitops/bootstrap/lbc-values.yaml \
  --set clusterName=$CLUSTER_NAME | kubectl apply -f -

# 3. Shared Gateway + app routes — only after ACM is issued
export CERT_ARN=<terraform output acm_certificate_arn>
envsubst < gitops/platform/gateway.yaml | kubectl apply -f -
kubectl apply -f gitops/platform/namespaces.yaml \
             gitops/platform/routes.yaml \
             gitops/platform/network-policies.yaml
```

Rules: one `Gateway` → one ALB, shared across hostnames via separate
`HTTPRoute`s. Certificates attach through `LoadBalancerConfiguration`
`defaultCertificate` — Gateway `certificateRefs` are unsupported in v3.7.0.
Keep `allowedRoutes` restricted so only labelled namespaces can attach routes.
