output "vpc_id" {
  value = module.vpc.vpc_id
}

output "public_subnet_ids" {
  value = module.vpc.public_subnet_ids
}

output "public_subnet_cidrs" {
  description = "NetworkPolicy ipBlock ranges for web-from-alb and the ALB trust boundary."
  value       = local.public_subnet_cidrs
}

output "app_private_subnet_cidrs" {
  description = "API trusted-proxy CIDRs when the web pods call the API."
  value       = local.app_private_subnet_cidrs
}

output "app_private_subnet_ids" {
  value = module.vpc.app_private_subnet_ids
}

output "rds_private_subnet_ids" {
  value = module.vpc.rds_private_subnet_ids
}

output "eks_cluster_name" {
  value = module.eks.cluster_name
}

output "eks_cluster_endpoint" {
  value = module.eks.cluster_endpoint
}

output "eks_oidc_provider_arn" {
  value = module.eks.oidc_provider_arn
}

output "kubeconfig_command" {
  description = "Run this to point kubectl at the new cluster."
  value       = "aws eks update-kubeconfig --name ${module.eks.cluster_name} --region ${var.aws_region}"
}

output "eks_addon_versions" {
  value = module.eks.addon_versions
}

output "cluster_autoscaler_role_arn" {
  value = module.eks.cluster_autoscaler_role_arn
}

output "cluster_autoscaler_manifest" {
  description = "Apply separately with kubectl after provisioning and configuring kubeconfig."
  value       = module.eks.cluster_autoscaler_manifest
}

output "rds_endpoint" {
  value = module.rds.endpoint
}

output "database_url" {
  description = "Full DATABASE_URL for the API. Sensitive."
  value       = "postgresql://${module.rds.username}:${random_password.db.result}@${module.rds.endpoint}/${module.rds.db_name}?sslmode=require"
  sensitive   = true
}

output "load_balancer_controller_role_arn" {
  value = module.eks.load_balancer_controller_role_arn
}

output "acm_certificate_arn" {
  description = "Existing ARN when supplied, otherwise the validated certificate created for app_domains."
  value       = var.acm_certificate_arn != null ? var.acm_certificate_arn : (length(var.app_domains) > 0 ? module.acm[0].certificate_arn : null)
}

output "s3_bucket" {
  value = module.s3.bucket_name
}

output "s3_role_arn" {
  description = "API role associated through EKS Pod Identity; omit static keys and IRSA annotation."
  value       = module.s3.role_arn
}

output "app_env" {
  description = "Non-secret API environment. Supply DATABASE_URL/JWT_SECRET through secrets; AWS credentials come from Pod Identity."
  value = {
    S3_ENDPOINT               = "https://s3.${var.aws_region}.amazonaws.com"
    S3_PUBLIC_ENDPOINT        = "https://s3.${var.aws_region}.amazonaws.com"
    S3_BUCKET                 = module.s3.bucket_name
    S3_REGION                 = var.aws_region
    AWS_EC2_METADATA_DISABLED = "true"
  }
}
