variable "name" {
  description = "Cluster resource prefix, e.g. dev-open-courses-eks. Also used for the node group and IAM roles."
  type        = string
}

variable "admin_principal_arns" {
  description = "Explicit operator IAM role ARNs; the cluster creator does not implicitly receive admin access."
  type        = list(string)
  nullable    = false

  validation {
    condition     = length(var.admin_principal_arns) > 0 && alltrue([for arn in var.admin_principal_arns : can(regex("^arn:aws:iam::[0-9]{12}:role/.+$", arn))])
    error_message = "Provide at least one existing IAM role ARN, not an STS session ARN."
  }
}

variable "kubernetes_version" {
  description = "EKS Kubernetes minor version, verified as available in the target region."
  type        = string

  validation {
    condition     = can(regex("^1\\.[0-9]+$", var.kubernetes_version))
    error_message = "kubernetes_version must be an explicit minor such as 1.34."
  }
}

variable "addon_versions" {
  description = "Exact AWS EKS build versions for the core add-ons. eks-pod-identity-agent is optional: AWS publishes no per-minor build for it, so null lets EKS resolve the compatible agent."
  type = object({
    vpc-cni                = string
    kube-proxy             = string
    coredns                = string
    eks-pod-identity-agent = optional(string)
  })
  nullable = false

  validation {
    condition     = alltrue([for version in values(var.addon_versions) : version == null ? true : can(regex("^v[0-9]+\\.[0-9]+\\.[0-9]+-eksbuild\\.[0-9]+$", version))])
    error_message = "Pin add-ons to a full version such as v1.20.0-eksbuild.1, not latest."
  }

  validation {
    condition     = startswith(var.addon_versions.kube-proxy, "v${var.kubernetes_version}.")
    error_message = "kube-proxy must match the cluster Kubernetes minor."
  }
}

variable "cluster_autoscaler_version" {
  description = "Exact Cluster Autoscaler image tag vMAJOR.MINOR.PATCH; must match the cluster Kubernetes minor."
  type        = string
  nullable    = false

  validation {
    condition = (
      can(regex("^v[0-9]+\\.[0-9]+\\.[0-9]+$", var.cluster_autoscaler_version)) &&
      startswith(var.cluster_autoscaler_version, "v${var.kubernetes_version}.")
    )
    error_message = "Pin an autoscaler release matching the cluster minor, e.g. v1.34.1 for Kubernetes 1.34."
  }
}

variable "control_plane_subnet_ids" {
  description = "Subnets for EKS control plane ENIs. AWS requires subnets spanning at least two AZs."
  type        = list(string)

  validation {
    condition     = length(var.control_plane_subnet_ids) >= 2
    error_message = "control_plane_subnet_ids must span at least two subnets in different AZs."
  }
}

variable "node_subnet_ids" {
  description = "Subnets where worker nodes run. Pass a single subnet to pin nodes to one AZ (lab cost saving)."
  type        = list(string)

  validation {
    condition     = length(var.node_subnet_ids) >= 1
    error_message = "node_subnet_ids must not be empty."
  }
}

variable "endpoint_public_access" {
  description = "Expose the cluster API endpoint publicly. Keep true for labs so kubectl works from the operator machine without a bastion."
  type        = bool
  default     = true
}

variable "public_access_cidrs" {
  description = "IPv4 source CIDRs allowed to reach the public Kubernetes API endpoint. Use the operator's public IP /32 or trusted VPN egress ranges."
  type        = list(string)
  nullable    = false

  validation {
    condition     = !var.endpoint_public_access || length(var.public_access_cidrs) > 0
    error_message = "Provide at least one source CIDR when the public endpoint is enabled."
  }

  validation {
    condition     = alltrue([for cidr in var.public_access_cidrs : can(cidrnetmask(cidr))])
    error_message = "Every public_access_cidrs entry must be a valid IPv4 CIDR, e.g. 203.0.113.10/32."
  }
}

variable "node_instance_types" {
  description = "Instance types for the managed node group."
  type        = list(string)
  default     = ["t3a.medium", "t3.medium"]
}

variable "capacity_type" {
  description = "ON_DEMAND or SPOT. SPOT is much cheaper but nodes can be interrupted — fine for labs."
  type        = string
  default     = "SPOT"

  validation {
    condition     = contains(["ON_DEMAND", "SPOT"], var.capacity_type)
    error_message = "capacity_type must be ON_DEMAND or SPOT."
  }
}

variable "node_desired_size" {
  type    = number
  default = 1
}

variable "node_min_size" {
  type    = number
  default = 1
}

variable "node_max_size" {
  type    = number
  default = 2
}

variable "tags" {
  description = "Extra tags applied to all resources."
  type        = map(string)
  default     = {}
}
