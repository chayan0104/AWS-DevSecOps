variable "name" { type = string }
variable "subnets" { type = list(string) }
variable "admin_cidr" { type = string }
variable "server_sg" { type = string }
variable "roles" { type = map(object({ name = string, arn = string, id = string })) }

resource "aws_iam_role_policy_attachment" "eks" {
  for_each = {
    AmazonEKSClusterPolicy             = "cluster"
    AmazonEKSWorkerNodePolicy          = "nodes"
    AmazonEKS_CNI_Policy               = "nodes"
    AmazonEC2ContainerRegistryPullOnly = "nodes"
  }
  role       = var.roles[each.value].name
  policy_arn = "arn:aws:iam::aws:policy/${each.key}"
}
resource "aws_eks_cluster" "lab" {
  name     = var.name
  role_arn = var.roles["cluster"].arn
  access_config {
    authentication_mode                         = "API"
    bootstrap_cluster_creator_admin_permissions = true
  }
  vpc_config {
    subnet_ids              = var.subnets
    endpoint_private_access = true
    endpoint_public_access  = true
    public_access_cidrs     = [var.admin_cidr]
  }
  depends_on = [aws_iam_role_policy_attachment.eks]
}
resource "aws_security_group_rule" "ci_api" {
  type                     = "ingress"
  protocol                 = "tcp"
  from_port                = 443
  to_port                  = 443
  source_security_group_id = var.server_sg
  security_group_id        = aws_eks_cluster.lab.vpc_config[0].cluster_security_group_id
}
resource "aws_eks_node_group" "lab" {
  cluster_name    = aws_eks_cluster.lab.name
  node_group_name = "netflix-workers"
  node_role_arn   = var.roles["nodes"].arn
  subnet_ids      = var.subnets
  instance_types  = ["t3.medium"]
  ami_type        = "AL2023_x86_64_STANDARD"
  scaling_config {
    desired_size = 2
    min_size     = 1
    max_size     = 3
  }
}
resource "aws_eks_addon" "metrics_server" {
  cluster_name = aws_eks_cluster.lab.name
  addon_name   = "metrics-server"
  depends_on   = [aws_eks_node_group.lab]
}

resource "aws_iam_role_policy" "describe" {
  role = var.roles["jenkins"].id
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "eks:DescribeCluster", Resource = aws_eks_cluster.lab.arn }]
  })
}
resource "aws_eks_access_entry" "ci" {
  cluster_name      = aws_eks_cluster.lab.name
  principal_arn     = var.roles["jenkins"].arn
  kubernetes_groups = ["netflix-deployers"]
}

output "cluster_sg" { value = aws_eks_cluster.lab.vpc_config[0].cluster_security_group_id }
