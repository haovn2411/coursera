output "bucket_name" {
  value = aws_s3_bucket.this.id
}

output "bucket_arn" {
  value = aws_s3_bucket.this.arn
}

output "role_arn" {
  description = "IAM role ARN to annotate on the API service account: eks.amazonaws.com/role-arn."
  value       = aws_iam_role.app.arn
}

output "role_name" {
  value = aws_iam_role.app.name
}
