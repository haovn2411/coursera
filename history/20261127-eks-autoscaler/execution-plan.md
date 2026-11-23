---
status: implemented-offline
last_reviewed: 2026-11-27
related_code:
  - terraform/modules/eks/main.tf
  - terraform/environment/dev/main.tf
---

# EKS Autoscaling and Add-on Pins

## Outcome

Add Cluster Autoscaler to the existing single-AZ worker lab and pin all three EKS managed add-ons. Keep monitoring unchanged. Explain node groups, core add-ons, IRSA, and endpoint network access separately from authentication.

## Evidence and Constraints

- Current node group has min/desired/max 1/1/2, no autoscaler, and no desired_size ignore_changes.
- Existing EKS add-ons do not set addon_version.
- The public Kubernetes endpoint is enabled without a source CIDR restriction. Private endpoint is enabled too. Do not silently disable or restrict the operator's access.
- AWS CLI version discovery was attempted in ap-southeast-1 and returned NoCredentials. The existing Kubernetes 1.37 default and exact compatible add-on versions are not verified against AWS. Do not invent version values.
- AWS recommends a Cluster Autoscaler release matching the cluster Kubernetes minor and IAM write permissions scoped to the cluster's Auto Scaling Groups: https://docs.aws.amazon.com/eks/latest/best-practices/cas.html
- No AWS apply, Kubernetes installation, or credentials changes are authorized by this local-code task.

## Approach

Keep AWS resources in Terraform and install the pinned autoscaler Kubernetes workload as a separate post-provisioning step. This avoids configuring a Kubernetes/Helm provider against a cluster that does not yet exist. Terraform must produce the role ARN and installation inputs; the post-provisioning install is explicit, not claimed as completed by terraform apply.

## Tasks

### 1. Explicit Compatible Version Inputs

Scope: terraform/modules/eks/{main,variables}.tf; terraform/environment/dev/{main,variables,terraform.tfvars.example}.tf; version discovery helper under terraform/scripts/.

- Add a typed map for the exact versions of vpc-cni, kube-proxy, and coredns; assign addon_version explicitly without changing existing resource instance keys.
- Provide a read-only AWS discovery command/helper for supported cluster versions and compatible add-on builds in the target region. Write selected pins explicitly; do not resolve latest dynamically on every plan.
- Require an exact autoscaler image version with the same Kubernetes minor as the selected cluster.
- If AWS evidence remains unavailable, keep exact versions as required operator inputs with clearly non-executable examples, not fabricated defaults.
- Proof: Terraform mocked-provider tests assert literal version propagation and reject missing or mismatched versions.

### 2. Autoscaler Identity and Installation

Depends on task 1. Scope: terraform/modules/eks/; terraform/environment/dev/; terraform Kubernetes template/install instructions.

- Separate IRSA role trusted only by kube-system/cluster-autoscaler with exact sub and aud conditions.
- Scope autoscaling writes to this managed node group's ASG; allow only required describe/read actions across resources.
- Ensure discovery tags are on the underlying ASG, not only on the EKS node group. Use stable Terraform resource keys when ASG names are unknown until apply.
- Ignore scaling_config[0].desired_size drift so Terraform does not undo autoscaler decisions. Keep min/max owned by Terraform.
- Supply a pinned Deployment, ServiceAccount, and required RBAC manifest. Keep one initial node so the autoscaler itself can run.
- Explain that scale-up responds to unschedulable pods and resource requests, not CPU usage by itself; HPA is not included.
- Proof: mocked Terraform plans assert role trust, ASG scope/tags, scaling bounds, version pinning, and generated installation contract. Parse generated YAML offline.

### 3. Documentation and Verification

Depends on tasks 1 and 2. Scope: terraform/README.md and tests.

- Document installation/removal order, node cost implications, resource requests, and private-cluster connectivity needs.
- Public endpoint CIDR filtering is explained only unless the user separately asks for a restriction. Show a documentation-only /32 example, never guess the operator IP.
- Run terraform fmt -check -recursive, init -backend=false, validate, and mocked terraform test. No cloud changes.
- When a real cluster is available, separately verify autoscaler logs and a controlled pending-pod scale-out/in test. Do not equate offline validation with runtime success.

## Authorization and Status

Implementation follows the user's explicit request to add Cluster Autoscaler and pin add-ons. Only reversible repository edits and offline validation are in scope; no cloud deployment is performed. Exact cloud version selection remains blocked until authenticated AWS discovery or equivalent official release evidence is available, so version pins are required inputs rather than invented defaults.

## Verification Result

- Regression first failed on all three missing addon_version pins, after correcting mocked-provider fixture setup.
- terraform fmt and dev validate passed; 9 offline EKS test runs passed, including desired-size ownership, ASG discovery, scoped IAM, rendered manifest and negative version/bounds checks.
- Application regression suite passed: API 29/29, web 57/57.
- Discovery helper syntax/help and focused Prettier check passed. Repository-wide formatting check reported three unchanged application files; no unrelated application files were reformatted. Generated .terraform directories are now ignored by Prettier.
- No authenticated AWS plan/apply, live version compatibility check or Kubernetes installation/scale test was performed. Autoscaler only becomes active after the documented kubectl installation step.
