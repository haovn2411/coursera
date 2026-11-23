mock_provider "aws" {
  mock_data "aws_iam_policy_document" {
    defaults = {
      json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}"
    }
  }

  mock_resource "aws_eks_cluster" {
    defaults = {
      identity              = [{ oidc = [{ issuer = "https://oidc.eks.ap-southeast-1.amazonaws.com/id/TEST" }] }]
      certificate_authority = [{ data = "dGVzdA==" }]
    }
  }

  mock_resource "aws_iam_role" {
    defaults = {
      arn = "arn:aws:iam::123456789012:role/test-role"
    }
  }

  mock_resource "aws_eks_node_group" {
    defaults = {
      resources = [{ autoscaling_groups = [{ name = "test-workers" }] }]
    }
  }

  mock_data "aws_autoscaling_group" {
    defaults = {
      arn = "arn:aws:autoscaling:ap-southeast-1:123456789012:autoScalingGroup:test:autoScalingGroupName/test-workers"
    }
  }

  mock_data "aws_region" {
    defaults = {
      region = "ap-southeast-1"
    }
  }
}

mock_provider "tls" {
  mock_data "tls_certificate" {
    defaults = {
      certificates = [{ sha1_fingerprint = "0123456789012345678901234567890123456789" }]
    }
  }
}

# Synthetic fixtures test explicit propagation, not AWS release availability.
variables {
  name                     = "test-lab"
  kubernetes_version       = "1.34"
  control_plane_subnet_ids = ["subnet-11111111", "subnet-22222222"]
  node_subnet_ids          = ["subnet-11111111"]
  addon_versions = {
    vpc-cni    = "v1.20.0-eksbuild.1"
    kube-proxy = "v1.34.0-eksbuild.1"
    coredns    = "v1.12.0-eksbuild.1"
  }
  cluster_autoscaler_version = "v1.34.1"
}

run "addons_are_pinned" {
  command = apply

  assert {
    condition     = aws_eks_addon.this["vpc-cni"].addon_version == "v1.20.0-eksbuild.1"
    error_message = "VPC CNI must use the explicit build selected by the operator."
  }

  assert {
    condition     = aws_eks_addon.this["kube-proxy"].addon_version == "v1.34.0-eksbuild.1"
    error_message = "kube-proxy must use an explicit compatible build."
  }

  assert {
    condition     = aws_eks_addon.this["coredns"].addon_version == "v1.12.0-eksbuild.1"
    error_message = "CoreDNS must use an explicit build."
  }

  assert {
    condition     = length(aws_eks_addon.this) == 3
    error_message = "Monitoring add-ons are not part of this change."
  }
}

run "autoscaler_discovery_and_permissions" {
  command = apply

  assert {
    condition = alltrue([
      for resource in aws_autoscaling_group_tag.autoscaler : resource.autoscaling_group_name == "test-workers"
    ]) && length(aws_autoscaling_group_tag.autoscaler) == 2
    error_message = "Both discovery tags must be attached to the underlying ASG."
  }

  assert {
    condition = (
      aws_autoscaling_group_tag.autoscaler["k8s.io/cluster-autoscaler/enabled"].tag[0].value == "true" &&
      aws_autoscaling_group_tag.autoscaler["k8s.io/cluster-autoscaler/test-lab"].tag[0].value == "owned"
    )
    error_message = "Discovery tags must match the autoscaler command and IAM conditions."
  }

  assert {
    condition = length([
      for statement in data.aws_iam_policy_document.autoscaler.statement : statement
      if statement.sid == "ScaleThisNodeGroup"
      ]) == 1 && alltrue([
      for statement in data.aws_iam_policy_document.autoscaler.statement :
      length(statement.resources) == 1 && contains(statement.resources, "arn:aws:autoscaling:ap-southeast-1:123456789012:autoScalingGroup:test:autoScalingGroupName/test-workers")
      if statement.sid == "ScaleThisNodeGroup"
    ])
    error_message = "Scaling writes must be limited to the managed node group's ASG."
  }

  assert {
    condition = anytrue(flatten([
      for statement in data.aws_iam_policy_document.autoscaler_assume.statement : [
        for condition in statement.condition :
        condition.test == "StringEquals" && contains(condition.values, "system:serviceaccount:kube-system:cluster-autoscaler")
      ]
    ]))
    error_message = "Only the autoscaler's exact service account may assume its IAM role."
  }
}

run "manifest_has_pinned_workload_and_identity" {
  command = apply

  assert {
    condition     = yamldecode(output.cluster_autoscaler_manifest).kind == "List" && length(yamldecode(output.cluster_autoscaler_manifest).items) == 6
    error_message = "Install contract must include ServiceAccount, Role, ClusterRole, two bindings and Deployment."
  }

  assert {
    condition = one([
      for item in yamldecode(output.cluster_autoscaler_manifest).items : item.spec.template.spec.containers[0].image
      if item.kind == "Deployment"
    ]) == "registry.k8s.io/autoscaling/cluster-autoscaler:v1.34.1"
    error_message = "The autoscaler workload must use the selected exact image tag."
  }

  assert {
    condition = one([
      for item in yamldecode(output.cluster_autoscaler_manifest).items : item.metadata.annotations["eks.amazonaws.com/role-arn"]
      if item.kind == "ServiceAccount"
    ]) == aws_iam_role.autoscaler.arn
    error_message = "The ServiceAccount must use the autoscaler IRSA role."
  }

  assert {
    condition = contains(one([
      for item in yamldecode(output.cluster_autoscaler_manifest).items : item.spec.template.spec.containers[0].command
      if item.kind == "Deployment"
    ]), "--node-group-auto-discovery=asg:tag=k8s.io/cluster-autoscaler/enabled,k8s.io/cluster-autoscaler/test-lab")
    error_message = "Discovery must be restricted to this cluster."
  }
}

run "terraform_does_not_reset_desired_capacity" {
  command = apply

  variables {
    node_desired_size = 2
  }

  assert {
    condition     = aws_eks_node_group.this.scaling_config[0].desired_size == 1
    error_message = "Subsequent Terraform applies must not take desired capacity back from the autoscaler."
  }
}

run "reject_unpinned_addon" {
  command = plan

  variables {
    addon_versions = {
      vpc-cni    = "latest"
      kube-proxy = "v1.34.0-eksbuild.1"
      coredns    = "v1.12.0-eksbuild.1"
    }
  }

  expect_failures = [var.addon_versions]
}

run "reject_mismatched_autoscaler" {
  command = plan

  variables {
    cluster_autoscaler_version = "v1.33.1"
  }

  expect_failures = [var.cluster_autoscaler_version]
}

run "reject_mismatched_kube_proxy" {
  command = plan

  variables {
    addon_versions = {
      vpc-cni    = "v1.20.0-eksbuild.1"
      kube-proxy = "v1.33.0-eksbuild.1"
      coredns    = "v1.12.0-eksbuild.1"
    }
  }

  expect_failures = [var.addon_versions]
}

run "reject_zero_bootstrap_nodes" {
  command = plan

  variables {
    node_min_size     = 0
    node_desired_size = 0
  }

  expect_failures = [aws_eks_node_group.this]
}

run "reject_desired_above_max" {
  command = plan

  variables {
    node_desired_size = 3
  }

  expect_failures = [aws_eks_node_group.this]
}
