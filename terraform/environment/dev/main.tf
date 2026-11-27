data "aws_caller_identity" "current" {}

locals {
  name     = "${var.environment}-${var.project}"
  eks_name = "${local.name}-eks"
  azs      = var.availability_zones

  tags = {
    Project     = var.project
    Environment = var.environment
    ManagedBy   = "terraform"
  }

  public_subnet_cidrs      = [for i in range(2) : cidrsubnet(var.vpc_cidr, 4, i)]
  app_private_subnet_cidrs = [for i in range(2) : cidrsubnet(var.vpc_cidr, 4, i + 2)]
  rds_private_subnet_cidrs = [for i in range(2) : cidrsubnet(var.vpc_cidr, 4, i + 4)]

  bucket_name = var.bucket_name != "" ? var.bucket_name : "${local.name}-s3-media-${data.aws_caller_identity.current.account_id}"
}

module "vpc" {
  source = "../../modules/vpc"

  name                     = "${local.name}-vpc"
  cidr                     = var.vpc_cidr
  azs                      = local.azs
  public_subnet_cidrs      = local.public_subnet_cidrs
  app_private_subnet_cidrs = local.app_private_subnet_cidrs
  rds_private_subnet_cidrs = local.rds_private_subnet_cidrs
  eks_cluster_name         = local.eks_name
  tags                     = local.tags
}

module "eks" {
  source = "../../modules/eks"

  name                 = local.eks_name
  admin_principal_arns = var.eks_admin_principal_arns

  # Pinned in code, not tfvars: bump deliberately, then re-validate.
  kubernetes_version         = "1.37"
  cluster_autoscaler_version = "v1.37.0"
  addon_versions = {
    vpc-cni    = "v1.23.2-eksbuild.12"
    kube-proxy = "v1.37.0-eksbuild.39"
    coredns    = "v1.14.7-eksbuild.35"
    # eks-pod-identity-agent: AWS does not publish a per-minor build — EKS
    # resolves a compatible agent when no version is pinned.
  }

  public_access_cidrs = var.eks_public_access_cidrs

  # Control plane ENIs span both app AZs; workers stay in the first AZ for the lab.
  control_plane_subnet_ids = module.vpc.app_private_subnet_ids
  node_subnet_ids          = [module.vpc.app_private_subnet_ids[0]]

  node_instance_types = ["t3a.medium", "t3.medium"]
  capacity_type       = var.capacity_type
  node_desired_size   = var.node_desired_size
  node_min_size       = var.node_min_size
  node_max_size       = var.node_max_size

  tags = local.tags

  depends_on = [module.vpc]
}

resource "random_password" "db" {
  length           = 32
  special          = true
  override_special = "-_."
}

module "rds" {
  source = "../../modules/rds"

  name              = "${local.name}-rds"
  vpc_id            = module.vpc.vpc_id
  engine_version    = var.db_engine_version
  db_name           = var.db_name
  db_username       = var.db_username
  db_password       = random_password.db.result
  instance_class    = "db.t4g.micro"
  allocated_storage = 20
  subnet_ids        = module.vpc.rds_private_subnet_ids
  availability_zone = local.azs[0]

  allowed_security_group_ids = [module.eks.cluster_security_group_id]

  tags = local.tags
}

module "acm" {
  source = "../../modules/acm"
  count  = length(var.app_domains) > 0 && var.acm_certificate_arn == null ? 1 : 0

  name                = "${local.name}-acm"
  domains             = var.app_domains
  validation_zone_ids = var.acm_validation_zone_ids
  tags                = local.tags
}

module "s3" {
  source = "../../modules/s3"

  name                 = "${local.name}-s3"
  bucket_name          = local.bucket_name
  app_origins          = var.app_origins
  cluster_name         = module.eks.cluster_name
  cluster_arn          = module.eks.cluster_arn
  namespace            = var.api_namespace
  service_account_name = var.api_service_account

  tags = local.tags
}
