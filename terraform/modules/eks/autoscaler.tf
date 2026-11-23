data "aws_region" "current" {}

data "aws_autoscaling_group" "nodes" {
  name = aws_eks_node_group.this.resources[0].autoscaling_groups[0].name
}

locals {
  autoscaler_name = "cluster-autoscaler"
  autoscaler_tags = {
    "k8s.io/cluster-autoscaler/enabled"     = "true"
    "k8s.io/cluster-autoscaler/${var.name}" = "owned"
  }
}

# EKS node group tags do not propagate to the underlying Auto Scaling Group.
resource "aws_autoscaling_group_tag" "autoscaler" {
  for_each = local.autoscaler_tags

  autoscaling_group_name = aws_eks_node_group.this.resources[0].autoscaling_groups[0].name

  tag {
    key                 = each.key
    value               = each.value
    propagate_at_launch = false
  }
}

data "aws_iam_policy_document" "autoscaler_assume" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.this.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "${trimprefix(aws_iam_openid_connect_provider.this.url, "https://")}:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "${trimprefix(aws_iam_openid_connect_provider.this.url, "https://")}:sub"
      values   = ["system:serviceaccount:kube-system:${local.autoscaler_name}"]
    }
  }
}

resource "aws_iam_role" "autoscaler" {
  name               = "${var.name}-autoscaler-role"
  assume_role_policy = data.aws_iam_policy_document.autoscaler_assume.json
  tags               = var.tags
}

data "aws_iam_policy_document" "autoscaler" {
  statement {
    sid = "ScaleThisNodeGroup"
    actions = [
      "autoscaling:SetDesiredCapacity",
      "autoscaling:TerminateInstanceInAutoScalingGroup",
    ]
    resources = [data.aws_autoscaling_group.nodes.arn]

    condition {
      test     = "StringEquals"
      variable = "aws:ResourceTag/k8s.io/cluster-autoscaler/enabled"
      values   = ["true"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:ResourceTag/k8s.io/cluster-autoscaler/${var.name}"
      values   = ["owned"]
    }
  }

  statement {
    sid = "ReadScalingInformation"
    actions = [
      "autoscaling:DescribeAutoScalingGroups",
      "autoscaling:DescribeAutoScalingInstances",
      "autoscaling:DescribeLaunchConfigurations",
      "autoscaling:DescribeScalingActivities",
      "autoscaling:DescribeTags",
      "ec2:DescribeImages",
      "ec2:DescribeInstanceTypes",
      "ec2:DescribeLaunchTemplateVersions",
      "ec2:GetInstanceTypesFromInstanceRequirements",
      "eks:DescribeNodegroup",
    ]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "autoscaler" {
  name   = "${var.name}-autoscaler-policy"
  role   = aws_iam_role.autoscaler.id
  policy = data.aws_iam_policy_document.autoscaler.json
}

locals {
  autoscaler_metadata = {
    name      = local.autoscaler_name
    namespace = "kube-system"
  }

  autoscaler_manifest = {
    apiVersion = "v1"
    kind       = "List"
    items = [
      {
        apiVersion = "v1"
        kind       = "ServiceAccount"
        metadata = merge(local.autoscaler_metadata, {
          annotations = { "eks.amazonaws.com/role-arn" = aws_iam_role.autoscaler.arn }
        })
      },
      {
        apiVersion = "rbac.authorization.k8s.io/v1"
        kind       = "ClusterRole"
        metadata   = { name = local.autoscaler_name }
        rules = [
          { apiGroups = [""], resources = ["events"], verbs = ["create", "patch"] },
          { apiGroups = [""], resources = ["nodes"], verbs = ["get", "list", "watch", "update"] },
          { apiGroups = [""], resources = ["pods"], verbs = ["get", "list", "watch", "update"] },
          { apiGroups = [""], resources = ["pods/eviction"], verbs = ["create"] },
          {
            apiGroups = [""]
            resources = ["services", "namespaces", "replicationcontrollers", "persistentvolumes", "persistentvolumeclaims"]
            verbs     = ["get", "list", "watch"]
          },
          {
            apiGroups = ["apps"]
            resources = ["daemonsets", "replicasets", "statefulsets", "deployments"]
            verbs     = ["get", "list", "watch"]
          },
          { apiGroups = ["batch"], resources = ["jobs"], verbs = ["get", "list", "watch"] },
          { apiGroups = ["policy"], resources = ["poddisruptionbudgets"], verbs = ["get", "list", "watch"] },
          {
            apiGroups = ["storage.k8s.io"]
            resources = ["storageclasses", "csinodes", "csidrivers", "csistoragecapacities"]
            verbs     = ["get", "list", "watch"]
          },
          {
            apiGroups = ["resource.k8s.io"]
            resources = ["resourceclaims", "resourceslices", "deviceclasses"]
            verbs     = ["get", "list", "watch"]
          },
        ]
      },
      {
        apiVersion = "rbac.authorization.k8s.io/v1"
        kind       = "Role"
        metadata   = local.autoscaler_metadata
        rules = [
          { apiGroups = [""], resources = ["configmaps"], verbs = ["create"] },
          {
            apiGroups     = [""]
            resources     = ["configmaps"]
            resourceNames = ["cluster-autoscaler-status", "cluster-autoscaler-priority-expander"]
            verbs         = ["get", "update", "patch", "delete", "watch"]
          },
          { apiGroups = ["coordination.k8s.io"], resources = ["leases"], verbs = ["create"] },
          {
            apiGroups     = ["coordination.k8s.io"]
            resources     = ["leases"]
            resourceNames = [local.autoscaler_name]
            verbs         = ["get", "update", "patch"]
          },
        ]
      },
      {
        apiVersion = "rbac.authorization.k8s.io/v1"
        kind       = "ClusterRoleBinding"
        metadata   = { name = local.autoscaler_name }
        roleRef = {
          apiGroup = "rbac.authorization.k8s.io"
          kind     = "ClusterRole"
          name     = local.autoscaler_name
        }
        subjects = [merge(local.autoscaler_metadata, { kind = "ServiceAccount" })]
      },
      {
        apiVersion = "rbac.authorization.k8s.io/v1"
        kind       = "RoleBinding"
        metadata   = local.autoscaler_metadata
        roleRef = {
          apiGroup = "rbac.authorization.k8s.io"
          kind     = "Role"
          name     = local.autoscaler_name
        }
        subjects = [merge(local.autoscaler_metadata, { kind = "ServiceAccount" })]
      },
      {
        apiVersion = "apps/v1"
        kind       = "Deployment"
        metadata   = local.autoscaler_metadata
        spec = {
          replicas = 1
          selector = { matchLabels = { app = local.autoscaler_name } }
          template = {
            metadata = {
              labels      = { app = local.autoscaler_name }
              annotations = { "cluster-autoscaler.kubernetes.io/safe-to-evict" = "false" }
            }
            spec = {
              serviceAccountName = local.autoscaler_name
              priorityClassName  = "system-cluster-critical"
              nodeSelector       = { "kubernetes.io/os" = "linux" }
              securityContext = {
                runAsNonRoot   = true
                runAsUser      = 65534
                seccompProfile = { type = "RuntimeDefault" }
              }
              containers = [{
                name            = local.autoscaler_name
                image           = "registry.k8s.io/autoscaling/cluster-autoscaler:${var.cluster_autoscaler_version}"
                imagePullPolicy = "IfNotPresent"
                command = [
                  "./cluster-autoscaler",
                  "--cloud-provider=aws",
                  "--node-group-auto-discovery=asg:tag=k8s.io/cluster-autoscaler/enabled,k8s.io/cluster-autoscaler/${var.name}",
                  "--expander=least-waste",
                  "--skip-nodes-with-system-pods=false",
                  "--scale-down-delay-after-add=10m",
                  "--scale-down-unneeded-time=10m",
                  "--v=4",
                ]
                env = [{ name = "AWS_REGION", value = data.aws_region.current.region }]
                resources = {
                  requests = { cpu = "100m", memory = "200Mi" }
                  limits   = { cpu = "500m", memory = "600Mi" }
                }
                securityContext = {
                  allowPrivilegeEscalation = false
                  readOnlyRootFilesystem   = true
                  capabilities             = { drop = ["ALL"] }
                }
              }]
            }
          }
        }
      },
    ]
  }
}
