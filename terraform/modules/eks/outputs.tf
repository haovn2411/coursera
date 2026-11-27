output "cluster_name" {
  value = aws_eks_cluster.this.name
}

output "cluster_endpoint" {
  value = aws_eks_cluster.this.endpoint
}

output "cluster_arn" {
  value = aws_eks_cluster.this.arn
}

output "cluster_version" {
  value = aws_eks_cluster.this.version
}

output "cluster_security_group_id" {
  description = "EKS-managed security group attached to control plane ENIs and managed nodes. Use it as the allowed SG for RDS."
  value       = aws_eks_cluster.this.vpc_config[0].cluster_security_group_id
}

output "cluster_certificate_authority" {
  value = aws_eks_cluster.this.certificate_authority[0].data
}

output "oidc_provider_arn" {
  value = aws_iam_openid_connect_provider.this.arn
}

output "oidc_provider_url" {
  description = "Issuer URL without the https:// prefix — this is the IAM condition key for IRSA."
  value       = trimprefix(aws_eks_cluster.this.identity[0].oidc[0].issuer, "https://")
}

output "node_group_name" {
  value = aws_eks_node_group.this.node_group_name
}

output "addon_versions" {
  description = "Explicit EKS add-on build versions managed by Terraform."
  value       = merge({ for name, addon in aws_eks_addon.this : name => addon.addon_version }, { for name, addon in aws_eks_addon.node_prerequisite : name => addon.addon_version })
}

output "cluster_autoscaler_role_arn" {
  value = aws_iam_role.autoscaler.arn
}

output "load_balancer_controller_role_arn" {
  value = aws_iam_role.load_balancer.arn
}

output "load_balancer_controller_service_account" {
  value = "kube-system/aws-load-balancer-controller"
}

output "cluster_autoscaler_manifest" {
  description = "Kubernetes List to apply after provisioning; Terraform does not install this workload."
  value       = yamlencode(local.autoscaler_manifest)

  depends_on = [aws_eks_pod_identity_association.autoscaler, aws_autoscaling_group_tag.autoscaler]
}
