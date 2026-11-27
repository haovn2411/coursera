# Local state until an explicit migration is requested.
# Once terraform/bootstrap/state has produced the bucket, uncomment and run:
# terraform init -backend-config=backend.hcl -migrate-state
#
# terraform {
#   backend "s3" {}
# }
