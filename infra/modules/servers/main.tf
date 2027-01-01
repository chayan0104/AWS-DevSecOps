variable "vpc_id" { type = string }
variable "admin_cidr" { type = string }
variable "key_name" { type = string }
variable "subnet" { type = string }
variable "jenkins_role" { type = string }
variable "scripts" { type = map(string) }

data "aws_ami" "rhel" {
  owners      = ["309956199498"] # Red Hat
  most_recent = true
  filter {
    name   = "name"
    values = ["RHEL-9.*_HVM-*-x86_64-*-Hourly2-GP*"]
  }
  filter {
    name   = "state"
    values = ["available"]
  }
}
resource "aws_security_group" "servers" {
  name_prefix = "netflix-servers-"
  vpc_id      = var.vpc_id
  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [var.admin_cidr]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}
resource "aws_iam_instance_profile" "jenkins" {
  name_prefix = "netflix-ci-"
  role        = var.jenkins_role
}
resource "aws_instance" "server" {
  for_each = {
    #jenkins    = { type = "t3.large", disk_gib = 30 }
    jenkins_monitoring = { type = "t3.micro", disk_gib = 20 }
  }
  ami                         = data.aws_ami.rhel.id
  instance_type               = each.value.type
  subnet_id                   = var.subnet
  associate_public_ip_address = true
  key_name                    = var.key_name
  vpc_security_group_ids      = [aws_security_group.servers.id]
  iam_instance_profile        = each.key == "jenkins" ? aws_iam_instance_profile.jenkins.name : null
  user_data                   = join("\n", [file("${path.module}/rhel.sh"), var.scripts[each.key]])
  user_data_replace_on_change = true
  metadata_options { http_tokens = "required" }
  root_block_device {
    volume_type = "gp3"
    volume_size = each.value.disk_gib
    encrypted   = true
  }
  tags = { Name = "netflix-${each.key}" }
}
output "servers" {
  value = { for k, v in aws_instance.server : k => v.public_ip }
}

output "security_group" { value = aws_security_group.servers.id }
