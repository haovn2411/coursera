variable "name" {
  description = "VPC resource prefix, e.g. dev-open-courses-vpc."
  type        = string
}

variable "cidr" {
  description = "VPC CIDR block."
  type        = string
  default     = "10.0.0.0/16"
}

variable "azs" {
  description = "Two distinct AZs, in the same order as each subnet CIDR list."
  type        = list(string)

  validation {
    condition     = length(var.azs) == 2 && length(distinct(var.azs)) == 2
    error_message = "Provide exactly two distinct availability zones."
  }
}

variable "public_subnet_cidrs" {
  description = "Two public subnet CIDRs, one per AZ. The first hosts the single NAT gateway."
  type        = list(string)

  validation {
    condition     = length(var.public_subnet_cidrs) == length(var.azs)
    error_message = "public_subnet_cidrs must have the same length as azs."
  }
}

variable "app_private_subnet_cidrs" {
  description = "Two private app/EKS subnet CIDRs, with outbound traffic through the NAT gateway."
  type        = list(string)

  validation {
    condition     = length(var.app_private_subnet_cidrs) == length(var.azs)
    error_message = "app_private_subnet_cidrs must have the same length as azs."
  }
}

variable "rds_private_subnet_cidrs" {
  description = "Two isolated RDS subnet CIDRs, without a default Internet or NAT route."
  type        = list(string)

  validation {
    condition     = length(var.rds_private_subnet_cidrs) == length(var.azs)
    error_message = "rds_private_subnet_cidrs must have the same length as azs."
  }
}

variable "eks_cluster_name" {
  description = "EKS cluster name for public/app subnet discovery tags. RDS subnets are not tagged for load balancers."
  type        = string
  default     = null
}

variable "tags" {
  description = "Extra tags applied to all resources."
  type        = map(string)
  default     = {}
}
