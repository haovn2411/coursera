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

  name                       = local.eks_name
  kubernetes_version         = var.kubernetes_version
  addon_versions             = var.addon_versions
  cluster_autoscaler_version = var.cluster_autoscaler_version

  # Control plane ENIs span both app AZs; workers stay in the first AZ for the lab.
  control_plane_subnet_ids = module.vpc.app_private_subnet_ids
  node_subnet_ids          = [module.vpc.app_private_subnet_ids[0]]

  node_instance_types = var.node_instance_types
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
  instance_class    = var.db_instance_class
  subnet_ids        = module.vpc.rds_private_subnet_ids
  availability_zone = local.azs[0]

  allowed_security_group_ids = [module.eks.cluster_security_group_id]

  tags = local.tags
}

module "s3" {
  source = "../../modules/s3"

  name                 = "${local.name}-s3"
  bucket_name          = local.bucket_name
  app_origins          = var.app_origins
  oidc_provider_arn    = module.eks.oidc_provider_arn
  oidc_provider_url    = module.eks.oidc_provider_url
  namespace            = var.api_namespace
  service_account_name = var.api_service_account

  tags = local.tags
}
