moved {
  from = aws_security_group.servers
  to   = module.servers.aws_security_group.servers
}
moved {
  from = aws_iam_instance_profile.jenkins
  to   = module.servers.aws_iam_instance_profile.jenkins
}
moved {
  from = aws_instance.server
  to   = module.servers.aws_instance.server
}
moved {
  from = aws_iam_role_policy_attachment.eks
  to   = module.eks.aws_iam_role_policy_attachment.eks
}
moved {
  from = aws_eks_cluster.lab
  to   = module.eks.aws_eks_cluster.lab
}
moved {
  from = aws_security_group_rule.ci_api
  to   = module.eks.aws_security_group_rule.ci_api
}
moved {
  from = aws_eks_node_group.lab
  to   = module.eks.aws_eks_node_group.lab
}
moved {
  from = aws_iam_role_policy.describe
  to   = module.eks.aws_iam_role_policy.describe
}
moved {
  from = aws_eks_access_entry.ci
  to   = module.eks.aws_eks_access_entry.ci
}
