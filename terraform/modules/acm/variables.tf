variable "name" {
  description = "Certificate tag prefix, e.g. dev-open-courses-acm."
  type        = string
}

variable "domains" {
  description = "Public application hostnames covered by one regional ACM certificate."
  type        = list(string)

  validation {
    condition     = length(var.domains) > 0 && length(distinct(var.domains)) == length(var.domains) && alltrue([for domain in var.domains : can(regex("^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\\.[a-z]{2,}$", domain))])
    error_message = "Provide distinct lowercase DNS hostnames without scheme, path or wildcard."
  }
}

variable "validation_zone_ids" {
  description = "Public Route 53 hosted zone ID for each hostname, including SANs in other zones."
  type        = map(string)

  validation {
    condition     = alltrue([for domain in var.domains : try(length(var.validation_zone_ids[domain]) > 0, false)])
    error_message = "Every certificate hostname needs its public Route 53 validation zone ID."
  }
}

variable "tags" {
  type    = map(string)
  default = {}
}
