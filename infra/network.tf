# Availability zones are discovered rather than hardcoded, so changing
# aws_region does not produce a plan full of invalid AZ names. Index 0 feeds
# the "a" subnets, index 1 feeds the "b" subnets.
data "aws_availability_zones" "available" {
  state = "available"
}

# The VPC is the isolation boundary for the whole project: DNS support is
# required for the RDS endpoint name to resolve, hostnames give the app
# instance a resolvable name inside the VPC.
resource "aws_vpc" "main" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_support   = true
  enable_dns_hostnames = true

  tags = {
    Name = "${var.project}-vpc"
  }
}

# Public subnet A hosts the app instance. Public because the app is reached
# directly by users (no ALB in this phase) and needs no NAT egress.
resource "aws_subnet" "public_a" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "10.0.1.0/24"
  availability_zone       = data.aws_availability_zones.available.names[0]
  map_public_ip_on_launch = true

  tags = {
    Name = "${var.project}-public-a"
    Tier = "public"
  }
}

# Second public subnet in a different AZ. Not strictly needed by a single
# instance, but it keeps the multi-AZ story honest for the Unit II scaling
# discussion and gives an ASG/ALB somewhere to land in Phase 7.
resource "aws_subnet" "public_b" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "10.0.2.0/24"
  availability_zone       = data.aws_availability_zones.available.names[1]
  map_public_ip_on_launch = true

  tags = {
    Name = "${var.project}-public-b"
    Tier = "public"
  }
}

# Private subnet A hosts RDS. No route to the internet and no public IP: the
# database is reachable only from the app security group.
resource "aws_subnet" "private_a" {
  vpc_id            = aws_vpc.main.id
  cidr_block        = "10.0.11.0/24"
  availability_zone = data.aws_availability_zones.available.names[0]

  tags = {
    Name = "${var.project}-private-a"
    Tier = "private"
  }
}

# Private subnet B is the second member of the RDS subnet group, which is what
# makes a future multi-AZ failover possible without re-plumbing the network.
resource "aws_subnet" "private_b" {
  vpc_id            = aws_vpc.main.id
  cidr_block        = "10.0.12.0/24"
  availability_zone = data.aws_availability_zones.available.names[1]

  tags = {
    Name = "${var.project}-private-b"
    Tier = "private"
  }
}

# Single Internet Gateway: the only path out of the public subnets, and the
# component that makes the public route table's default route real.
resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id

  tags = {
    Name = "${var.project}-igw"
  }
}

# Public route table: local routes plus the default route to the IGW.
resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }

  tags = {
    Name = "${var.project}-public-rt"
  }
}

# Both public subnets share the public route table so either AZ can host the
# app instance without a routing change.
resource "aws_route_table_association" "public_a" {
  subnet_id      = aws_subnet.public_a.id
  route_table_id = aws_route_table.public.id
}

resource "aws_route_table_association" "public_b" {
  subnet_id      = aws_subnet.public_b.id
  route_table_id = aws_route_table.public.id
}

# Private route table: deliberately no 0.0.0.0/0 route. Only the implicit
# local route exists, so nothing in the private subnets can reach the internet
# and no NAT Gateway (~$33/mo) is needed. Egress is a Phase 7 decision.
resource "aws_route_table" "private" {
  vpc_id = aws_vpc.main.id

  tags = {
    Name = "${var.project}-private-rt"
  }
}

# Both private subnets are attached to the route-table-less table above; this
# is the association that proves the DB tier has no path to the IGW.
resource "aws_route_table_association" "private_a" {
  subnet_id      = aws_subnet.private_a.id
  route_table_id = aws_route_table.private.id
}

resource "aws_route_table_association" "private_b" {
  subnet_id      = aws_subnet.private_b.id
  route_table_id = aws_route_table.private.id
}

# Stateless packet filter for the private (database) subnets — the explicit
# Unit VI artefact. Security groups are stateful, a NACL is not, so every
# direction must be written out. Return traffic from Postgres lands on an
# ephemeral port (1024-65535); the DB itself listens on 5432.
resource "aws_network_acl" "private" {
  vpc_id     = aws_vpc.main.id
  subnet_ids = [aws_subnet.private_a.id, aws_subnet.private_b.id]

  # Inbound: client ephemeral-port replies (only the VPC may talk to the DB tier).
  ingress {
    rule_no    = 100
    action     = "allow"
    protocol   = "tcp"
    from_port  = 1024
    to_port    = 65535
    cidr_block = aws_vpc.main.cidr_block
  }

  # Inbound: the Postgres port, VPC-internal sources only. The security group
  # narrows this further to expensehub-web-sg.
  ingress {
    rule_no    = 110
    action     = "allow"
    protocol   = "tcp"
    from_port  = 5432
    to_port    = 5432
    cidr_block = aws_vpc.main.cidr_block
  }

  # Outbound: Postgres replies toward the client's ephemeral port.
  egress {
    rule_no    = 100
    action     = "allow"
    protocol   = "tcp"
    from_port  = 5432
    to_port    = 5432
    cidr_block = aws_vpc.main.cidr_block
  }

  # Outbound: a DB-initiated connection would use an ephemeral source port.
  egress {
    rule_no    = 110
    action     = "allow"
    protocol   = "tcp"
    from_port  = 1024
    to_port    = 65535
    cidr_block = aws_vpc.main.cidr_block
  }

  # Explicit deny-all master rules. Rules are evaluated lowest number first, so
  # these sit after the allows and before the implicit 32767 default.
  ingress {
    rule_no    = 32766
    action     = "deny"
    protocol   = "-1"
    from_port  = 0
    to_port    = 0
    cidr_block = "0.0.0.0/0"
  }

  egress {
    rule_no    = 32766
    action     = "deny"
    protocol   = "-1"
    from_port  = 0
    to_port    = 0
    cidr_block = "0.0.0.0/0"
  }

  tags = {
    Name = "${var.project}-private-nacl"
  }
}

# App-tier security group. 80/443 are the only internet-facing ports; 3000 is
# open to the VPC only so an operator can hit the container directly while
# debugging. There is deliberately no ingress on 22 — admin access is SSM
# Session Manager (see the AmazonSSMManagedInstanceCore attachment in iam.tf).
resource "aws_security_group" "web" {
  name        = "${var.project}-web-sg"
  description = "Public HTTP/HTTPS for the ExpenseHub app host; no SSH."
  vpc_id      = aws_vpc.main.id

  ingress {
    description = "HTTP from the internet (TLS terminated on the host when a domain exists)."
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    description = "HTTPS from the internet."
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    description = "Next.js container port, VPC-internal debugging only."
    from_port   = 3000
    to_port     = 3000
    protocol    = "tcp"
    cidr_blocks = [aws_vpc.main.cidr_block]
  }

  egress {
    description = "All outbound: apt, ECR pulls, Clerk and Sentry APIs."
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name = "${var.project}-web-sg"
  }
}

# Database security group: one inbound rule, sourced from the app security
# group rather than a CIDR, so only the EC2 host can open a Postgres session.
# No egress rules at all — security groups are stateful, so RDS replies on an
# established connection are allowed without one, and the DB can start nothing
# outbound.
resource "aws_security_group" "rds" {
  name        = "${var.project}-rds-sg"
  description = "PostgreSQL 5432 from expensehub-web-sg only; no egress."
  vpc_id      = aws_vpc.main.id

  ingress {
    description     = "PostgreSQL from the app security group only."
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.web.id]
  }

  tags = {
    Name = "${var.project}-rds-sg"
  }
}
