variable "name" {
  description = "Prefix for RDS resources, e.g. dev-open-courses-rds."
  type        = string
}

variable "vpc_id" {
  description = "VPC containing the isolated RDS subnets and allowed application security groups."
  type        = string
}

variable "engine_version" {
  description = "PostgreSQL engine major version. 18 is the newest RDS-supported major (RDS added it November 2025); local compose still runs postgres:17-alpine, so pin \"17\" here if dev/prod parity matters."
  type        = string
  default     = "18"
}

variable "instance_class" {
  description = "RDS instance class. db.t4g.micro is the cheapest burstable option."
  type        = string
  default     = "db.t4g.micro"
}

variable "allocated_storage" {
  description = "Storage in GiB."
  type        = number
  default     = 20
}

variable "db_name" {
  type    = string
  default = "courses"
}

variable "db_username" {
  type    = string
  default = "courses_admin"
}

variable "db_password" {
  description = "Master password. Pass a generated value, not a literal."
  type        = string
  sensitive   = true
}

variable "subnet_ids" {
  description = "Subnets for the DB subnet group — must span at least two AZs (AWS requirement)."
  type        = list(string)

  validation {
    condition     = length(var.subnet_ids) >= 2
    error_message = "subnet_ids must contain at least two subnets in different AZs."
  }
}

variable "availability_zone" {
  description = "AZ for the single-AZ instance, e.g. var.azs[0] — keeps the lab pinned to one AZ."
  type        = string
}

variable "allowed_security_group_ids" {
  description = "Security groups allowed to reach Postgres on 5432 — typically the EKS cluster SG."
  type        = list(string)
  default     = []
}

variable "tags" {
  type    = map(string)
  default = {}
}
