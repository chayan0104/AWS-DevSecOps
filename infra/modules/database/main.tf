variable "name" { type = string }
variable "vpc_id" { type = string }
variable "subnets" { type = list(string) }
variable "cluster_sg" { type = string }

resource "aws_security_group" "db" {
  vpc_id      = var.vpc_id
  name_prefix = "netflix-db-"
  ingress {
    protocol        = "tcp"
    from_port       = 5432
    to_port         = 5432
    security_groups = [var.cluster_sg]
  }
}
resource "aws_db_subnet_group" "db" {
  name       = var.name
  subnet_ids = var.subnets
}
resource "aws_db_instance" "db" {
  identifier                  = var.name
  engine                      = "postgres"
  engine_version              = "16"
  instance_class              = "db.t4g.micro"
  allocated_storage           = 20
  storage_encrypted           = true
  db_name                     = "orders"
  username                    = "ordersapp"
  manage_master_user_password = true
  publicly_accessible         = false
  db_subnet_group_name        = aws_db_subnet_group.db.name
  vpc_security_group_ids      = [aws_security_group.db.id]
  skip_final_snapshot         = true
}
output "connection" {
  value = {
    endpoint = aws_db_instance.db.endpoint
    secret   = aws_db_instance.db.master_user_secret[0].secret_arn
  }
}
