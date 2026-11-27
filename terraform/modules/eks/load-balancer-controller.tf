resource "aws_iam_role" "load_balancer" {
  name               = "${var.name}-load-balancer-role"
  assume_role_policy = data.aws_iam_policy_document.workload_assume["load_balancer"].json
  tags               = var.tags
}

# Pinned to the upstream policy shipped with controller v3.7.0.
resource "aws_iam_policy" "load_balancer" {
  name   = "${var.name}-load-balancer-policy"
  policy = file("${path.module}/policies/load-balancer-controller.json")
  tags   = var.tags
}

resource "aws_iam_role_policy_attachment" "load_balancer" {
  role       = aws_iam_role.load_balancer.name
  policy_arn = aws_iam_policy.load_balancer.arn
}

resource "aws_eks_pod_identity_association" "load_balancer" {
  cluster_name    = aws_eks_cluster.this.name
  namespace       = "kube-system"
  service_account = "aws-load-balancer-controller"
  role_arn        = aws_iam_role.load_balancer.arn
  tags            = var.tags

  depends_on = [
    aws_iam_role_policy_attachment.load_balancer,
    aws_eks_addon.node_prerequisite["eks-pod-identity-agent"],
  ]
}
