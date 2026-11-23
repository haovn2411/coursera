variable "name" {
  description = "Prefix for S3 IAM resources, e.g. dev-open-courses-s3."
  type        = string
}

variable "bucket_name" {
  description = "Globally unique bucket name. Replaces MinIO; stores staging/ uploads and videos/ playback objects."
  type        = string
}

variable "app_origins" {
  description = "Exact origins allowed by bucket CORS for browser presigned POST/GET, e.g. [\"https://courses.example.com\"]. The app uploads straight from the browser, so the real frontend origin must be listed here."
  type        = list(string)
}

variable "staging_expiration_days" {
  description = "Safety net: delete staging/ objects older than N days. The app also cleans them itself after 24h, so 2 days leaves margin."
  type        = number
  default     = 2
}

variable "oidc_provider_arn" {
  description = "EKS OIDC provider ARN — from module.eks.oidc_provider_arn."
  type        = string
}

variable "oidc_provider_url" {
  description = "EKS OIDC issuer URL without https:// — from module.eks.oidc_provider_url. Used as the condition key."
  type        = string
}

variable "namespace" {
  description = "Kubernetes namespace of the API service account."
  type        = string
  default     = "open-courses"
}

variable "service_account_name" {
  description = "Service account name the API pods run as."
  type        = string
  default     = "api"
}

variable "tags" {
  type    = map(string)
  default = {}
}
