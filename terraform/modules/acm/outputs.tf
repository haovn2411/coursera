output "certificate_arn" {
  description = "DNS-validated certificate ARN for the controller-managed ALB."
  value       = aws_acm_certificate_validation.this.certificate_arn
}
