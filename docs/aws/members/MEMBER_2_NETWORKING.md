# Member 2 — Networking and Edge Security

Study guide for the networking slice of the ExpenseHub AWS migration. Region
`ap-southeast-2` (Sydney), account `569100044425`. Every claim here is defensible
from the repository plus the live account.

## 0. Current verified status (2026-12-01)

Legend: **LIVE** = queried in AWS · **PARTIAL** · **PENDING** = not built.

| Item | State | Evidence / note |
|---|---|---|
| VPC `10.0.0.0/16` (`vpc-0240716c670d9aac8`) | **LIVE** | DNS support + hostnames enabled |
| Public `10.0.1.0/24`, `10.0.2.0/24` · private `10.0.11.0/24`, `10.0.12.0/24` | **LIVE** | two AZs (`ap-southeast-2a/2b`) |
| IGW + public route table (`0.0.0.0/0 → IGW`) | **LIVE** | exported as `internet_gateway_id`, `public_route_table_id` |
| Private route table, **no default route** | **LIVE** | `private_route_table_id`; this is the no-NAT decision |
| `expensehub-web-sg` (80/443, **no 22**) and `expensehub-rds-sg` (5432 from web SG only) | **LIVE** | SG-to-SG reference, not CIDR |
| Private NACL | **LIVE, broader than the design** | applied rule allows 5432 from the whole `10.0.0.0/16`, not just the two public /24s — say that plainly; narrowing is pending |
| `web-sg` outbound | **LIVE, allow-all** | a pending hardening item, not a completed control |
| ALB, WAF, VPC Flow Logs, TLS/domain | **PENDING** | cost / scope; no listener, no certificate |

**Depends on / provides.** Depends on Member 1 for the instance that carries `web-sg`, and on Member 3 for the database that `rds-sg` protects. Provides the only path from the internet to the app, and the private-subnet isolation the data section relies on.

## 1. Your role in one page

**You own** the network fabric and the packet-level security:

| Owned | Artefact |
|---|---|
| VPC and CIDR plan | `aws_vpc.main`, `10.0.0.0/16` |
| Four subnets, two AZs | `public_a`, `public_b`, `private_a`, `private_b` |
| IGW and route tables | `aws_internet_gateway.main`, `aws_route_table.public/.private` |
| Which subnet is "public" | four `aws_route_table_association` blocks |
| Firewalls | `expensehub-web-sg`, `expensehub-rds-sg`, `expensehub-private-nacl` |
| Isolation guarantee | `publicly_accessible=false` + no default route in the private table |
| Deferred edge layer | ALB and WAF — designed, priced, **not built** |

**You do not own:** the EC2 instance, AMI or container images (Member 1); the RDS
instance, S3 bucket, EBS volume or KMS key (Member 3); IAM roles, CI/CD,
CloudWatch, deploy scripts (Member 4). You write the rules that let those things
talk; you do not configure the things.

**"What did you build?", one paragraph.** A two-tier VPC in `ap-southeast-2`:
`10.0.0.0/16` split into two public `/24`s (`10.0.1.0/24`, `10.0.2.0/24`) and two
private `/24`s (`10.0.11.0/24`, `10.0.12.0/24`), one pair per availability zone.
The public pair routes `0.0.0.0/0` to an Internet Gateway so the app host is
reachable on 80/443; the private pair has only the implicit local route, so the
database tier has no path to the internet and no NAT Gateway is needed. Postgres
5432 is granted by referencing the app security group from the database security
group rather than by CIDR, so the rule survives instance replacement, and a
stateless network ACL on the private subnets provides the
stateful-versus-stateless comparison the course unit asks for. Port 22 exists
nowhere; administration is SSM Session Manager. ALB and WAF are deferred with a
written decision and a price, not forgotten.

## 2. Architecture diagram

```mermaid
flowchart TB
  U(("Browser / psql<br/>outside AWS")) -->|"TCP 80, 443"| IGW
  subgraph VPC["VPC vpc-0240716c670d9aac8 · 10.0.0.0/16 · ap-southeast-2"]
    IGW(("Internet Gateway<br/>id to be confirmed"))
    subgraph PUB["PUBLIC · public-rt · 0.0.0.0/0 to IGW"]
      PA["subnet-08dfa73956a53a50f<br/>10.0.1.0/24 · AZ a<br/>EC2 i-0f2e6edab55a68fa9<br/>16.178.254.170"]
      PB["subnet-0a452da0992f5576f<br/>10.0.2.0/24 · AZ b<br/>empty, future ALB node"]
    end
    subgraph PRIV["PRIVATE · private-rt · local route only"]
      PRA["subnet-01e0e045dd83f868a<br/>10.0.11.0/24 · AZ a"]
      PRB["subnet-079eaf4951d249615<br/>10.0.12.0/24 · AZ b"]
      RDS[("RDS expensehub-db<br/>db.t4g.micro · PG 16<br/>publicly_accessible = false")]
    end
    PA -->|"TCP 5432 · rds-sg allows web-sg"| RDS
    PRA --- RDS
    PRB --- RDS
  end
  IGW --- PA
  PA -->|"443 egress via IGW"| EXT["ECR / S3 / Clerk / SSM"]
  PRIV -.->|"no route, no NAT Gateway (D2)"| X["no egress path"]
```

Three layers. **Edge:** nothing between the internet and the instance but a
security group — no ALB, WAF or CDN. **Public tier:** one running instance in
`10.0.1.0/24`; the second public subnet is deliberately idle so multi-AZ is real
and an ALB has somewhere to attach later. **Private tier:** RDS in a two-subnet
DB subnet group across `10.0.11.0/24` and `10.0.12.0/24`, reachable only from
`expensehub-web-sg`.

**Connection to the other members.** Member 1's instance sits in *your*
`public_a` with *your* `web-sg`; its reachability is your route table plus your
80/443 rules. Member 3's RDS sits in *your* private subnets, and
`publicly_accessible=false` is only meaningful because your private table has no
default route — the subnet group is theirs, the isolation is yours. Member 4's
SSM path exists because 22 is absent, and works because your `web-sg` egress
reaches the SSM and ECR endpoints. Delete one rule and both slices stop.

## 3. The actual network, with real values

### 3.1 VPC

| Property | Value |
|---|---|
| VPC id | `vpc-0240716c670d9aac8` |
| CIDR | `10.0.0.0/16` (65,536 addresses) |
| DNS support / hostnames | both enabled (endpoint resolution, named hosts) |
| Tenancy / Name tag | default / `expensehub-vpc` |

### 3.2 Subnets

| Name tag | Subnet id | CIDR | AZ | Public? | Purpose |
|---|---|---|---|---|---|
| `expensehub-public-a` | `subnet-08dfa73956a53a50f` | `10.0.1.0/24` | a | yes | EC2 app host, auto-assign public IPv4 on |
| `expensehub-public-b` | `subnet-0a452da0992f5576f` | `10.0.2.0/24` | b | yes | reserved: future ALB node or replacement instance |
| `expensehub-private-a` | `subnet-01e0e045dd83f868a` | `10.0.11.0/24` | a | no | RDS primary |
| `expensehub-private-b` | `subnet-079eaf4951d249615` | `10.0.12.0/24` | b | no | RDS subnet-group member; standby if Multi-AZ |

AZs come from `data.aws_availability_zones.available.names[0]` and `[1]`, never
hardcoded, so changing the region variable cannot produce invalid AZ names. The
resolved names for `ap-southeast-2` are to be confirmed from `describe-subnets`
(expect `ap-southeast-2a` / `2b`).

### 3.3 Route tables

| Route table | Id | Subnets | Routes |
|---|---|---|---|
| `expensehub-public-rt` | to be confirmed | `10.0.1.0/24`, `10.0.2.0/24` | `0.0.0.0/0` → IGW (id to be confirmed); `10.0.0.0/16` → local |
| `expensehub-private-rt` | to be confirmed | `10.0.11.0/24`, `10.0.12.0/24` | `10.0.0.0/16` → local only — **no default route** |
| default (VPC-created) | to be confirmed | none (unused) | `10.0.0.0/16` → local |

The private table's missing `0.0.0.0/0` row *is* ADR D2 — that omission is the
no-NAT decision.

### 3.4 Security groups

`expensehub-web-sg` — `sg-094343b59c048dfa2`, on the EC2 instance.

| Direction | Port | Protocol | Source / destination | Why |
|---|---|---|---|---|
| Inbound | 80 | TCP | `0.0.0.0/0` | HTTP (Docker publishes 80→3000) |
| Inbound | 443 | TCP | `0.0.0.0/0` | HTTPS once TLS terminates on the host |
| Inbound | 3000 | TCP | `10.0.0.0/16` | container port, VPC-internal debugging |
| Inbound | 22 | — | — | **no rule exists**, by design |
| Outbound | all | all | `0.0.0.0/0` | apt, ECR, S3, Clerk, Sentry, SSM |

`expensehub-rds-sg` — `sg-099b298af518765f6`, on RDS.

| Direction | Port | Protocol | Source / destination | Why |
|---|---|---|---|---|
| Inbound | 5432 | TCP | `sg-094343b59c048dfa2` (SG reference) | only the app tier may open a session |
| Outbound | — | — | — | none; stateful tracking lets replies out |

### 3.5 Network ACL

`expensehub-private-nacl` — id to be confirmed; attached to
`subnet-01e0e045dd83f868a` and `subnet-079eaf4951d249615` only. Stateless, so
both directions are written out; the lowest rule number wins.

| Rule # | Direction | Action | Protocol | Ports | CIDR | Purpose |
|---|---|---|---|---|---|---|
| 100 | Inbound | allow | TCP | 1024–65535 | `10.0.0.0/16` | replies to a DB-initiated flow |
| 110 | Inbound | allow | TCP | 5432 | `10.0.0.0/16` | Postgres from inside the VPC; the SG narrows it to one group |
| 32766 | Inbound | deny | all | all | `0.0.0.0/0` | explicit catch-all before the implicit `*` deny |
| 100 | Outbound | allow | TCP | 5432 | `10.0.0.0/16` | Postgres replies toward the client's ephemeral port |
| 110 | Outbound | allow | TCP | 1024–65535 | `10.0.0.0/16` | DB-initiated connections |
| 32766 | Outbound | deny | all | all | `0.0.0.0/0` | no egress at all |

The public subnets keep the **default** NACL (allow all both ways) deliberately:
the web tier needs arbitrary ephemeral return traffic and the security group is
the real control there.

**Documentation drift, know this before the viva.**
`AWS_MIGRATION_PLAN.md` §3 prints an older NACL shape (inbound 5432 from
`10.0.1.0/24` and `10.0.2.0/24` separately, return traffic at rule 120) and a
narrower `web-sg` egress (443 and 5432 only). `infra/network.tf` is what ran.
Quote the Terraform; cite the plan as design intent.

## 4. Theory you must be able to explain

- **CIDR and subnet math.** `a.b.c.d/n` keeps `n` network bits and the rest as hosts: `/16` leaves 16 bits (65,536 addresses), `/24` leaves 8 (256). ExpenseHub uses `10.0.0.0/16` because RFC 1918 space is free, routable only inside the VPC, and wide enough to carve sixteen `/24`s without renumbering. AWS reserves five addresses per subnet (network, VPC router, DNS, future use, broadcast), so a `/24` yields **251 usable** hosts and the `/16` 65,531.
- **Public versus private subnet.** The distinction is not the name, tag or public IP — it is which route table is associated. `10.0.1.0/24` is public because its table has `0.0.0.0/0 → igw-…`; `10.0.11.0/24` is private because its table has only `local`, so a packet to 8.8.8.8 has no match and is dropped. `map_public_ip_on_launch` is on for the public pair, but an address alone would not make the subnet routable.
- **Internet Gateway versus NAT Gateway.** An IGW is a highly available VPC attachment doing one-to-one NAT between an instance's public and private IPv4 in both directions; it is free apart from data transfer and is what makes a public default route real. A NAT Gateway is a managed device in a public subnet that lets private hosts *initiate* outbound traffic while staying unreachable inbound, and bills hourly plus per GB (~$33/mo, D2). ExpenseHub has the IGW and refuses the NAT, so the app is reachable and the database is not.
- **Route table longest-prefix match.** The table is searched for the most specific prefix covering the destination; ties break by route origin, never by entry order. Traffic from `10.0.1.15` to `10.0.11.20` matches both `10.0.0.0/16 → local` and `0.0.0.0/0 → igw`, and the `/16` wins — which is why database traffic stays inside the VPC even on the public subnet's table.
- **Stateful SG versus stateless NACL.** A security group tracks connections, so an allowed inbound SYN on 80 permits the reply with no return rule. A NACL judges every packet alone, so a reply from 5432 to the client's **ephemeral port** (a kernel-chosen source port, 32768–60999 on Linux, covered by the AWS convention 1024–65535) needs its own egress allow. ExpenseHub's private NACL has that rule; `rds-sg` deliberately has no egress rule at all.
- **SG reference versus CIDR source.** A rule may name a source security group, meaning "any ENI in this group", instead of a CIDR. `rds-sg` allows 5432 from `sg-094343b59c048dfa2`, so replacing the instance changes its IP but not its access, whereas a `10.0.1.0/24` rule would also admit any future host in that subnet. NACLs can only use CIDRs — one reason the SG is the finer control.
- **Target groups and health checks.** An ALB has listeners, rules and target groups; a target group carries targets plus a health check (path, interval, timeout, thresholds), and an unhealthy target is removed from rotation instead of serving errors. ExpenseHub has no ALB, so `/api/health` — 200 with `database:'up'`, 503 with `database:'down'` — is polled only by the deploy script.
- **WAF layer 7 versus SG layer 3/4.** A security group sees addresses, ports and protocol; it cannot tell `GET /dashboard` from a SQL-injection payload. WAF inspects URI, headers, body, IP reputation and request rate, blocking OWASP top-ten patterns, bad bots or floods before they reach the app. With no WAF, ExpenseHub's injection defences are `ExpenseValidation.ts` and Drizzle's parameterised queries.
- **Defence in depth.** Each layer should be sufficient alone. The database has four independent barriers: `publicly_accessible=false`, a private subnet with no default route, an SG allowing one source group, and a NACL allowing only VPC-internal 5432. Any one of them blocks the internet, which is why the NACL here is a teaching artefact rather than the control.

## 5. How the traffic actually flows

**(a) A browser request to port 80 reaching the Next.js container.**

1. The browser sends a SYN to `16.178.254.170:80`. Nothing sits in front of the instance — no ALB, CloudFront or WAF.
2. The IGW on `vpc-0240716c670d9aac8` translates the public address to the instance's private address and forwards into `subnet-08dfa73956a53a50f`.
3. The public subnet's NACL is the default allow-all, so nothing is blocked at that layer.
4. `expensehub-web-sg` allows inbound TCP 80 from `0.0.0.0/0` — the only layer-3/4 decision that matters.
5. Docker's `80:3000` publish hands the connection to the container; Next.js answers, redirecting to Clerk if a session is needed.
6. The reply leaves from source port 80 with no outbound rule consulted, because the group is stateful and the flow is already tracked.

**(b) The app container opening a TCP connection to RDS on 5432.**

1. The connection string names `expensehub-db.cxuqae8kuo01.ap-southeast-2.rds.amazonaws.com:5432`; VPC DNS (enabled) resolves it to `10.0.11.x` or `10.0.12.x`.
2. `public-rt` longest-prefix matches `10.0.0.0/16 → local`, so the packet stays inside the VPC and never touches the IGW despite the "public" subnet.
3. `web-sg` egress allow-all covers TCP 5432 toward the RDS address. (Design §3 had a narrower 5432-to-`rds-sg` rule; the applied Terraform allows all egress.)
4. The private NACL inbound rule **110** allows TCP 5432 from `10.0.0.0/16`; rule 100 (1024–65535) does not match, since the destination port is 5432.
5. `rds-sg` inbound allows TCP 5432 from `sg-094343b59c048dfa2`; the instance's ENI is a member. Another host in the same subnet would be denied here even though the NACL admitted it.
6. RDS replies from source 5432 to the container's ephemeral port (say 41234). Leaving the private subnet, NACL egress rule **110** matches that destination port and allows it; egress rule 100 does not.
7. The security group needs **no** return rule — connection tracking already knows the packet belongs to an established flow. That asymmetry is the best sentence to say in the viva.

**(c) An outbound HTTPS call to S3/ECR, and why the private subnets cannot.**

1. `aws ecr get-login-password` or an S3 `GetObject` opens TCP 443 to a public AWS endpoint.
2. `web-sg` egress allow-all admits it; `public-rt` sends it to the IGW, which source-NATs to `16.178.254.170` and delivers it.
3. Replies return along the same mapping because the flow started inside. The presigned receipt GET in `ReceiptStorage.ts` uses this path, and the bucket policy denies any non-TLS request.
4. A host in `10.0.11.0/24` cannot: `private-rt` has no `0.0.0.0/0`, so the packet is dropped before any security group is consulted; even with a route it would need a NAT Gateway or a VPC endpoint. That is exactly why RDS lives there and no compute does — the moment private compute needs egress, D2's saving becomes a NAT bill.

## 6. Exact files and configuration

| File | Block | What it does |
|---|---|---|
| `infra/network.tf` | `data.aws_availability_zones.available` | resolves AZ names, nothing hardcoded |
| | `aws_vpc.main` | the `/16`, DNS support + hostnames |
| | `aws_subnet.public_a/.public_b` | `10.0.1.0/24`, `10.0.2.0/24`, public IP on launch |
| | `aws_subnet.private_a/.private_b` | `10.0.11.0/24`, `10.0.12.0/24`, no public IP |
| | `aws_internet_gateway.main` | only route target for the public default route |
| | `aws_route_table.public` + 2 associations | `0.0.0.0/0 → IGW`; makes the pair public |
| | `aws_route_table.private` + 2 associations | local only; the no-NAT decision |
| | `aws_network_acl.private` | six rules plus two deny catch-alls |
| | `aws_security_group.web` | 80/443 world, 3000 VPC, egress all, no 22 |
| | `aws_security_group.rds` | 5432 from `web-sg` by reference, no egress |
| `infra/data.tf` | `aws_db_subnet_group.main` | pins RDS to the two private subnets |
| | `aws_db_instance.expensehub` | `publicly_accessible=false`, `vpc_security_group_ids`, `port=5432` |
| | `aws_s3_bucket_policy.receipts` | `aws:SecureTransport=false` deny — a transport control at S3's edge |
| `infra/outputs.tf` | `vpc_id`, `public_subnet_ids`, `private_subnet_ids`, `web_sg_id`, `rds_sg_id`, `db_address`, `elastic_ip` | every value quoted here is exported |
| `infra/compute.tf` | `aws_instance.app` (`subnet_id`, `vpc_security_group_ids`) | binds Member 1's instance to your subnet and SG |
| `docs/aws/AWS_MIGRATION_PLAN.md` | §3 network design, §15 D2 / D6 | design intent and the two decisions you will be asked about |

```bash
# One command per object; all read-only
aws ec2 describe-vpcs --region ap-southeast-2 --vpc-ids vpc-0240716c670d9aac8 \
  --query 'Vpcs[0].{id:VpcId,cidr:CidrBlock,dns:DnsSupport,hosts:EnableDnsHostnames}'
aws ec2 describe-subnets --region ap-southeast-2 --filters Name=vpc-id,Values=vpc-0240716c670d9aac8 \
  --query 'Subnets[].{id:SubnetId,cidr:CidrBlock,az:AvailabilityZone,publicIp:MapPublicIpOnLaunch}' --output table
aws ec2 describe-route-tables --region ap-southeast-2 --filters Name=vpc-id,Values=vpc-0240716c670d9aac8 \
  --query 'RouteTables[].{table:RouteTableId,routes:Routes[].{dest:DestinationCidrBlock,gw:GatewayId},subnets:Associations[].SubnetId}'
aws ec2 describe-internet-gateways --region ap-southeast-2 \
  --filters Name=attachment.vpc-id,Values=vpc-0240716c670d9aac8
aws ec2 describe-security-groups --region ap-southeast-2 \
  --group-ids sg-094343b59c048dfa2 sg-099b298af518765f6 \
  --query 'SecurityGroups[].{name:GroupName,in:IpPermissions,out:IpPermissionsEgress}'
aws ec2 describe-network-acls --region ap-southeast-2 \
  --filters Name=vpc-id,Values=vpc-0240716c670d9aac8 --output json
aws rds describe-db-instances --region ap-southeast-2 --db-instance-identifier expensehub-db \
  --query 'DBInstances[0].{public:PubliclyAccessible,az:AvailabilityZone,sgs:VpcSecurityGroups[].VpcSecurityGroupId,subnets:DBSubnetGroup.Subnets[].SubnetIdentifier}'
terraform -chdir=infra output vpc_id public_subnet_ids private_subnet_ids web_sg_id rds_sg_id db_address
```

## 7. Status: implemented, partial, pending

| Item | Status | Evidence / gap |
|---|---|---|
| VPC, 4 subnets, IGW, 2 route tables, 4 associations | **Implemented** | live ids in §3; `terraform output` matches |
| SGs with no 22 and 5432 by SG reference | **Implemented** | `describe-security-groups` shows the rules |
| Private NACL (stateful/stateless artefact) | **Implemented** | attached to both private subnets |
| RDS private placement | **Implemented** | `publicly_accessible=false`, subnet group over the two private `/24`s |
| Network isolation **proof** | **Partial** | config right; the failing `psql` from outside and succeeding one over SSM not captured |
| Application Load Balancer | **Not implemented** | D6 |
| AWS WAF | **Not implemented** | documented skip |

**What adding the ALB requires.** (1) A target group, HTTP, port 3000, health check on `/api/health` expecting 200 — the endpoint returns `database:'up'/'down'`, so the probe is meaningful. (2) A listener on 80 then 443 with a default forward action; host/path rules only if a second service ever exists. (3) The ALB spans **both** public subnets (`subnet-08dfa73956a53a50f`, `subnet-0a452da0992f5576f`) — that is why the second public `/24` was built, and an ALB in one AZ is money with no benefit. (4) An ACM certificate plus a 443 listener and an 80→443 redirect. (5) New groups: `alb-sg` (80/443 world) and a narrowed `web-sg` ingress of 3000 **from `alb-sg`** instead of the whole VPC — the real security gain, because the instance stops being internet-facing. (6) The Elastic IP becomes unnecessary and can be released. Cost: about +$18–22/mo for the ALB (hourly + LCU-hours), WAF on top at roughly +$6–7/mo for one ACL with a couple of rules (plan §14 quotes $7–10 for a WAF/CloudFront bundle).

Say it plainly: the delivered architecture is **one instance behind a security group**, and the ALB/WAF rows are a designed next step with a price. Claiming otherwise is the fastest way to lose marks. The isolation proof still needs both halves — a `psql` from outside the VPC failing, and one from inside (through SSM) succeeding.

## 8. How to demonstrate it

```bash
export AWS_REGION=ap-southeast-2
eval "$(aws configure export-credentials --format env)"   # short-lived operator creds
aws sts get-caller-identity

# 1 VPC
aws ec2 describe-vpcs --region $AWS_REGION --vpc-ids vpc-0240716c670d9aac8 \
  --query 'Vpcs[0].{id:VpcId,cidr:CidrBlock}'
# 2 four subnets: CIDR, AZ, public-IP flag true/true/false/false
aws ec2 describe-subnets --region $AWS_REGION --filters Name=vpc-id,Values=vpc-0240716c670d9aac8 \
  --query 'Subnets[].{id:SubnetId,cidr:CidrBlock,az:AvailabilityZone,publicIp:MapPublicIpOnLaunch}' --output table
# 3 route tables: 0.0.0.0/0 on the public table, absent on the private one
aws ec2 describe-route-tables --region $AWS_REGION --filters Name=vpc-id,Values=vpc-0240716c670d9aac8 \
  --query 'RouteTables[].{table:RouteTableId,routes:Routes[].{dest:DestinationCidrBlock,gw:GatewayId},subnets:Associations[].SubnetId}'
# 4 IGW attachment
aws ec2 describe-internet-gateways --region $AWS_REGION \
  --filters Name=attachment.vpc-id,Values=vpc-0240716c670d9aac8
# 5 SG rules: 80/443 present, 22 absent, 5432 sourced from the web SG
aws ec2 describe-security-groups --region $AWS_REGION \
  --group-ids sg-094343b59c048dfa2 sg-099b298af518765f6 --output json
# 6 NACL: six rules, ordered, deny catch-alls
aws ec2 describe-network-acls --region $AWS_REGION --filters Name=vpc-id,Values=vpc-0240716c670d9aac8 \
  --query 'NetworkAcls[].{id:NetworkAclId,rules:Entries[].{no:RuleNumber,egress:Egress,allow:RuleAction,from:PortRange.From,to:PortRange.To,cidr:CidrBlock}}'
# 7 isolation, half one: MUST FAIL from your laptop
nc -vz expensehub-db.cxuqae8kuo01.ap-southeast-2.rds.amazonaws.com 5432
# 8 isolation, half two: MUST SUCCEED through the instance
aws ssm start-session --region $AWS_REGION --target i-0f2e6edab55a68fa9 \
  --document-name AWS-StartPortForwardingSessionToRemoteHost \
  --parameters '{"host":["expensehub-db.cxuqae8kuo01.ap-southeast-2.rds.amazonaws.com"],"portNumber":["5432"],"localPortNumber":["15432"]}'
psql "host=127.0.0.1 port=15432 dbname=expensehub user=expensehub" -c 'select 1;'
```

`start-session` needs the Session Manager plugin locally. Without it, run the same `psql` on the instance via `aws ssm send-command --instance-ids i-0f2e6edab55a68fa9 --document-name AWS-RunShellScript`, taking the password from SSM (`/expensehub/app.env`, SecureString) instead of typing it. Also show `curl -I http://16.178.254.170/api/health` returning 200 `database:'up'` — only possible because the 5432 path in §5(b) works end to end.

## 9. AWS CLI workflows

```bash
export AWS_REGION=ap-southeast-2
VPC=vpc-0240716c670d9aac8; WEB_SG=sg-094343b59c048dfa2; RDS_SG=sg-099b298af518765f6
# read-only inventory
aws ec2 describe-vpcs --region $AWS_REGION --vpc-ids $VPC                                       # read-only
aws ec2 describe-subnets --region $AWS_REGION --filters Name=vpc-id,Values=$VPC                  # read-only
aws ec2 describe-route-tables --region $AWS_REGION --filters Name=vpc-id,Values=$VPC             # read-only
aws ec2 describe-internet-gateways --region $AWS_REGION --filters Name=attachment.vpc-id,Values=$VPC  # read-only
aws ec2 describe-security-groups --region $AWS_REGION --group-ids $WEB_SG $RDS_SG                 # read-only
aws ec2 describe-network-acls --region $AWS_REGION --filters Name=vpc-id,Values=$VPC              # read-only
aws elbv2 describe-load-balancers --region $AWS_REGION                                            # read-only, empty today
aws elbv2 describe-target-groups --region $AWS_REGION                                             # read-only, empty today
# mutating: open 80 (already applied; idempotent if repeated)
aws ec2 authorize-security-group-ingress --region $AWS_REGION --group-id $WEB_SG \
  --ip-permissions 'IpProtocol=tcp,FromPort=80,ToPort=80,IpRanges=[{CidrIp=0.0.0.0/0}]'   # mutating
# mutating: close it again
aws ec2 revoke-security-group-ingress --region $AWS_REGION --group-id $WEB_SG \
  --ip-permissions 'IpProtocol=tcp,FromPort=80,ToPort=80,IpRanges=[{CidrIp=0.0.0.0/0}]'    # mutating
# mutating: grant / revoke 5432 by SG reference
aws ec2 authorize-security-group-ingress --region $AWS_REGION --group-id $RDS_SG \
  --ip-permissions "IpProtocol=tcp,FromPort=5432,ToPort=5432,UserIdGroupPairs=[{GroupId=$WEB_SG}]"  # mutating
aws ec2 revoke-security-group-ingress --region $AWS_REGION --group-id $RDS_SG \
  --ip-permissions "IpProtocol=tcp,FromPort=5432,ToPort=5432,UserIdGroupPairs=[{GroupId=$WEB_SG}]"   # mutating
# mutating, never do: --port 5432 --cidr 0.0.0.0/0 on $RDS_SG publishes Postgres;
# --port 22 on $WEB_SG re-opens SSH and defeats the SSM-only design.
```

**Team rule:** change `infra/network.tf` and read `terraform -chdir=infra plan`. A console or CLI change is drift — the next `apply` reverts it and the plan diff is the only warning. Use CLI mutations only to demonstrate a rule, then revert, saying so out loud.

## 10. Evidence to capture later

- [ ] `describe-vpcs`: id, `10.0.0.0/16`, DNS support and hostnames true. To capture.
- [ ] `describe-subnets --output table`: four rows, `10.0.1.0/24`, `10.0.2.0/24`, `10.0.11.0/24`, `10.0.12.0/24`, two AZs, public-IP true/true/false/false. To capture.
- [ ] `describe-route-tables`: public table with `0.0.0.0/0 → igw-…`, private table with only `local`. To capture.
- [ ] `describe-security-groups` for `sg-094343b59c048dfa2`: 80, 443, 3000 and **no 22** in one image. To capture.
- [ ] `describe-security-groups` for `sg-099b298af518765f6`: one inbound rule sourced from the web SG id, zero egress rules. To capture.
- [ ] `describe-network-acls`: six rules with numbers, deny catch-alls, both associated subnet ids. To capture.
- [ ] `publicly_accessible: false` alongside the two private subnet ids. To capture.
- [ ] Failed public attempt: `nc -vz <rds-endpoint> 5432` timing out from a laptop outside the VPC, timestamp visible. To capture.
- [ ] Successful internal attempt: `psql -c 'select 1'` over the SSM port-forward, same session, row visible. To capture.
- [ ] `curl -i http://16.178.254.170/api/health` → 200 `database:'up'`. To capture.
- [ ] `elbv2 describe-load-balancers` → empty, as evidence ALB is *not* claimed. To capture.

## 11. Viva questions with answers

| # | Question | Answer |
|---|---|---|
| 1 | Why private subnets if RDS is already SG-protected? | Controls fail independently: one bad rule change could publish the database, while no route means the packet cannot leave the VPC at all. An SG also cannot stop something already inside the VPC, which the subnet boundary and NACL can. |
| 2 | What can a NACL do that an SG cannot? | Deny. SGs are allow-only; NACLs support explicit numbered deny rules evaluated in order, so a specific CIDR can be blocked while the rest stays open. A NACL also covers a whole subnet, making it a cheap backstop for a shared tier. |
| 3 | Why no NAT Gateway, and what breaks if a private host needs the internet? | Nothing private needs egress — RDS only answers connections — and a NAT Gateway costs ~$33/mo, more than the rest of the baseline (D2). A private compute host could not pull images, install packages or call AWS APIs until a NAT, VPC endpoint or a move back to the public subnet existed. |
| 4 | How many usable IPs in a /24? | 256 minus AWS's five reserved (network, VPC router, DNS, future use, broadcast) = **251**, so `10.0.1.0/24` supports 251 ENIs. |
| 5 | What does the IGW actually do? | It is a VPC attachment doing one-to-one NAT between an instance's public and private IPv4 and forwarding in both directions. It is neither a firewall nor a subnet router — it does nothing unless a route table points `0.0.0.0/0` at it. |
| 6 | Why is 5432 allowed by SG reference, not CIDR? | The rule then means "the app tier", not "whatever holds `10.0.1.x`". Replacing the instance keeps access with no rule change, whereas a `10.0.1.0/24` rule would also admit any host an attacker launched into that subnet. |
| 7 | What is an ephemeral port, and why does the NACL need 1024–65535? | It is the short-lived source port a kernel picks for an outbound connection (Linux 32768–60999, AWS convention 1024–65535). The DB replies from 5432 to that port, so the reply leaving the private subnet only matches an egress rule spanning ephemeral ports; the SG needs no such rule because it tracks the connection. |
| 8 | What happens if you delete the default SG's rules? | Nothing here — no resource uses it; the instance is in `expensehub-web-sg` and RDS in `expensehub-rds-sg`. It would break a VPC where instances were launched without an explicit group, since those land in the default one. |
| 9 | How does an ALB change the architecture? | The instance stops being internet-facing: the ALB takes the public subnets and the 80/443 rules, and `web-sg` narrows to 3000 from `alb-sg` only. It adds a target group with a `/api/health` check, ACM-terminated TLS, and the attachment point for a second instance or an ASG. |
| 10 | What would WAF block that an SG cannot? | Application-layer abuse: SQL injection and XSS payloads, credential-stuffing bursts, bad IP reputation, and request floods per five minutes. An SG sees only address, port and protocol, so each of those looks like a legitimate TCP 443 connection. |
| 11 | Why is 22 closed, and how do admins get in? | A public SSH port is the most scanned surface on the internet and adds key management for no benefit. The instance holds `AmazonSSMManagedInstanceCore`, so the agent opens an *outbound* connection and the operator attaches with `aws ssm start-session` — no inbound port, IAM-authorised, CloudTrail-logged. |
| 12 | How would TLS terminate? | Today nowhere: 443 is open but there is no certificate, so the design assumes host-level termination (Caddy/nginx) once a domain exists. With an ALB, an ACM certificate on a 443 listener terminates TLS and the ALB speaks plain HTTP to 3000, with 80 redirected to 443. |
| 13 | What does a target group health check do? | It probes a path on each target and marks it healthy only on the expected status within the timeout and threshold; unhealthy targets leave the rotation. `/api/health` returns 503 when `select 1` fails, so it is a readiness probe, not a liveness ping. |
| 14 | What does SG statefulness mean for return traffic? | The group remembers the flow, so replies to an allowed inbound request pass with no outbound rule — which is why `rds-sg` has none and still serves queries. It also means one direction of an established flow cannot be blocked with an SG; only a NACL can. |
| 15 | Why both a NACL and an SG? | They fail differently: the SG is granular (per-ENI, per-source-group, stateful) and primary; the NACL is coarse (per-subnet, stateless, deny-capable) and survives an SG mistake. Here the NACL is also the graded artefact for the stateful/stateless comparison, and it is honest to say its practical value is small because the route table already blocks the internet. |
| 16 | What single change would most improve security? | An ALB in front with `web-sg` narrowed to 3000 from `alb-sg`, so the instance is no longer directly reachable. Second best and cheaper: replace the allow-all egress with explicit 443 (ECR, S3, Clerk, SSM) and 5432-to-`rds-sg`, which makes exfiltration from a compromised container much harder. |

## 12. Common mistakes / gotchas

- **"Public subnet" ≠ "has a public IP".** `map_public_ip_on_launch` only assigns an address; routability comes from the `0.0.0.0/0 → igw` route. A subnet with public IPs and no IGW route is effectively private, and the instance looks healthy in the console while being unreachable.
- **Forgetting the private table has no default route.** People add a NAT "to be safe" and spend $33/mo, or add `0.0.0.0/0 → igw` to the private table, which does not work (an IGW only routes addresses it holds NAT entries for) and destroys the isolation story in one line.
- **NACL deny without an allow for the return path.** The symptom is a connection that establishes then hangs: the SYN arrived on 5432 but the reply to the client's ephemeral port was denied outbound. The lowest number wins, so a deny at 100 beats an allow at 200, and the implicit `*` deny catches whatever you forgot.
- **SG referencing a CIDR instead of the other SG.** It works today and breaks when the instance is replaced or a second one appears in another subnet. The tell is `5432 from 10.0.1.0/24` where `from sg-…` was intended.
- **Assuming every region behaves the same.** `ap-south-1` is blocked by an Organizations SCP for `ec2:CreateVpc`, `DescribeImages`, `DescribeAvailabilityZones` and `ssm:GetParameter`, so the same Terraform fails there with an access-denied that reads like an IAM bug. That SCP is why the stack runs in `ap-southeast-2` and why AZs are resolved from a data source.
- **Expecting an ALB demo that does not exist.** `describe-load-balancers` returns an empty list. The honest line is "deferred, D6, +$18–22/mo, here is exactly what it would take".
- **Editing the console instead of Terraform.** A CLI-added rule is drift the next `apply` reverts; the plan diff is the only warning, so capture the plan first.
- **Believing `publicly_accessible=false` alone is the isolation.** It is one of four barriers — subnet group, missing default route and SG reference are the others. Say all four and the answer is complete.
- **Reading §3 of the plan as applied state.** The NACL and `web-sg` egress shapes there differ from `infra/network.tf`. Check both before quoting a rule number.
