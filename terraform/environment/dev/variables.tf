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

variable "eks_admin_principal_arns" {
  description = "Existing operator IAM roles granted Kubernetes cluster admin, supplied through dev.tfvars."
  type        = list(string)
  nullable    = false
}

variable "eks_public_access_cidrs" {
  description = "Required public Kubernetes API allowlist from dev.tfvars, using operator public IPs /32 or trusted VPN CIDRs. No unrestricted default."
  type        = list(string)
  nullable    = false
}

variable "capacity_type" {
  description = "ON_DEMAND or SPOT."
  type        = string
  default     = "SPOT"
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

variable "app_domains" {
  description = "Public hostnames sharing one controller-managed ALB. Empty keeps public routing disabled."
  type        = list(string)
  default     = []

  validation {
    condition     = length(distinct(var.app_domains)) == length(var.app_domains) && alltrue([for domain in var.app_domains : can(regex("^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\\.[a-z]{2,}$", domain))])
    error_message = "Use distinct lowercase DNS hostnames, without scheme, path or wildcard."
  }
}

variable "acm_certificate_arn" {
  description = "Existing certificate in the EKS region covering every app_domain. Null requests a new certificate when domains are configured."
  type        = string
  default     = null

  validation {
    condition     = var.acm_certificate_arn == null ? true : can(regex("^arn:aws:acm:${var.aws_region}:[0-9]{12}:certificate/", var.acm_certificate_arn))
    error_message = "The ACM certificate must belong to the same region as EKS/ALB."
  }
}

variable "acm_validation_zone_ids" {
  description = "Public Route 53 hosted zone ID per app domain, used only when creating a new certificate."
  type        = map(string)
  default     = {}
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
