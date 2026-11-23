# Lab keeps state local (terraform.tfstate in this directory — gitignored).
# When the state needs to be shared or this becomes real infrastructure, move
# it to a remote backend, e.g.:
#
# terraform {
#   backend "s3" {
#     bucket         = "dev-open-courses-s3-tfstate-REPLACE_ACCOUNT_ID"
#     key            = "dev/terraform.tfstate"
#     region         = "ap-southeast-1"
#     dynamodb_table = "dev-open-courses-dynamodb-tfstate-locks"
#     encrypt        = true
#   }
# }
