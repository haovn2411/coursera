variable "name" {
  description = "Cluster resource prefix, e.g. dev-open-courses-eks. Also used for the node group and IAM roles."
  type        = string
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
  description = "Exact AWS EKS build versions, selected using describe-addon-versions for this Kubernetes minor and region."
  type = object({
    vpc-cni    = string
    kube-proxy = string
    coredns    = string
  })
  nullable = false

  validation {
    condition     = alltrue([for version in values(var.addon_versions) : can(regex("^v[0-9]+\\.[0-9]+\\.[0-9]+-eksbuild\\.[0-9]+$", version))])
    error_message = "Pin every add-on to a full version such as v1.20.0-eksbuild.1, not latest."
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

variable "node_instance_types" {
  description = "Instance types for the managed node group."
  type        = list(string)
  default     = ["t3.medium"]
}

variable "capacity_type" {
  description = "ON_DEMAND or SPOT. SPOT is much cheaper but nodes can be interrupted — fine for labs."
  type        = string
  default     = "ON_DEMAND"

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
