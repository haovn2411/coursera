variable "project" {
  type    = string
  default = "open-courses"
}

variable "environment" {
  type    = string
  default = "dev"
}

variable "aws_region" {
  type    = string
  default = "ap-southeast-1"
}

variable "availability_zones" {
  description = "Exactly two distinct AZs for public, app-private and RDS-private subnet pairs. Lab workers and RDS run in the first AZ."
  type        = list(string)
  default     = ["ap-southeast-1a", "ap-southeast-1b"]

  validation {
    condition     = length(var.availability_zones) == 2 && length(distinct(var.availability_zones)) == 2
    error_message = "Provide exactly two distinct availability zones."
  }
}

variable "vpc_cidr" {
  type    = string
  default = "10.20.0.0/16"
}

variable "kubernetes_version" {
  description = "Explicit EKS minor verified in this region using aws eks describe-cluster-versions."
  type        = string
}

variable "addon_versions" {
  description = "Exact compatible AWS build versions from describe-addon-versions; no automatic latest selection."
  type = object({
    vpc-cni    = string
    kube-proxy = string
    coredns    = string
  })
}

variable "cluster_autoscaler_version" {
  description = "Exact Cluster Autoscaler image tag, matching the chosen EKS minor (vMAJOR.MINOR.PATCH)."
  type        = string
}

variable "node_instance_types" {
  type    = list(string)
  default = ["t3.medium"]
}

variable "capacity_type" {
  description = "ON_DEMAND or SPOT."
  type        = string
  default     = "ON_DEMAND"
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

variable "db_engine_version" {
  description = "PostgreSQL major version. Newest RDS-supported is 18; pin \"17\" to match local compose if parity matters."
  type        = string
  default     = "18"
}

variable "db_name" {
  type    = string
  default = "courses"
}

variable "db_username" {
  type    = string
  default = "courses_admin"
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "bucket_name" {
  description = "Globally unique S3 bucket name. Leave empty to generate <environment>-<project>-s3-media-<account-id>."
  type        = string
  default     = ""
}

variable "app_origins" {
  description = "Exact origins the S3 bucket CORS allows — must match the real frontend origin for browser uploads/playback."
  type        = list(string)
  default     = ["http://localhost:3000"]
}

variable "api_namespace" {
  description = "Kubernetes namespace the API will deploy into."
  type        = string
  default     = "open-courses"
}

variable "api_service_account" {
  description = "Service account name the API pods run as — bound to the S3 IAM role via IRSA."
  type        = string
  default     = "api"
}
