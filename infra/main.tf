terraform {
  required_version = ">= 1.5"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.100"
    }
  }
}

variable "region" { default = "ap-south-1" }
variable "key_name" { type = string }
variable "admin_cidr" {
  type = string
  validation {
    condition     = can(cidrnetmask(var.admin_cidr)) && endswith(var.admin_cidr, "/32")
    error_message = "Use your public IPv4 address with /32."
  }
}
provider "aws" {
  region = var.region
  default_tags {
    tags = {
      Project = "netflix-lab"
      User    = "Chayan"
      usage   = "devsecops"
    }
  }
}
data "aws_vpc" "default" { default = true }
data "aws_subnets" "public" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }
  filter {
    name   = "default-for-az"
    values = ["true"]
  }
}
locals {
  subnets = slice(sort(data.aws_subnets.public.ids), 0, 2)
  name    = "netflix-lab"
}
resource "aws_iam_role" "role" {
  for_each    = toset(["jenkins", "cluster", "nodes"])
  name_prefix = "netflix-${each.key}-"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow", Action = "sts:AssumeRole"
      Principal = { Service = each.key == "cluster" ? "eks.amazonaws.com" : "ec2.amazonaws.com" }
    }]
  })
}

module "servers" {
  source       = "./modules/servers"
  subnet       = local.subnets[0]
  vpc_id       = data.aws_vpc.default.id
  key_name     = var.key_name
  admin_cidr   = var.admin_cidr
  jenkins_role = aws_iam_role.role["jenkins"].name
  scripts      = [file("${path.module}/jenkins.sh"), file("${path.module}/monitoring.sh")]
}
module "eks" {
  source     = "./modules/eks"
  name       = local.name
  subnets    = local.subnets
  admin_cidr = var.admin_cidr
  server_sg  = module.servers.security_group
  roles      = aws_iam_role.role
}
module "database" {
  source     = "./modules/database"
  name       = local.name
  subnets    = local.subnets
  vpc_id     = data.aws_vpc.default.id
  cluster_sg = module.eks.cluster_sg
}
output "servers" { value = module.servers.servers }
output "database" { value = module.database.connection }
