output "bucket_name" {
  value = aws_s3_bucket.this.id
}

output "bucket_arn" {
  value = aws_s3_bucket.this.arn
}

output "role_arn" {
  description = "API role bound with EKS Pod Identity; no ServiceAccount role annotation is required."
  value       = aws_iam_role.app.arn
}

output "role_name" {
  value = aws_iam_role.app.name
}
