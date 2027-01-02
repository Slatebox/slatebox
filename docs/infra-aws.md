# AWS for Living architecture (infrastructure)

Slatebox reads what runs in a customer's AWS account and draws it. It is read only by design: it
lists and describes, and it can never create, change, start, stop or delete anything, or read what
is inside a bucket, queue, database or function.

Code: `enterprise/server/infra/providers/aws.mjs` (the provider), `enterprise/server/infra/sigv4.mjs`
(request signing with `node:crypto`, checked against AWS's published SigV4 test vectors),
`enterprise/server/infra/xml.mjs` (a small XML reader), the role template
`enterprise/server/infra/providers/aws-role.cfn.yaml`. Tests: `scripts/infra-aws.test.mjs`, with
answers recorded from AWS's documented response shapes in `scripts/fixtures/infra/aws/` (no live
calls). It runs in `npm run test:enterprise`.

## What it reads

S3 bucket names, Route 53 hosted zones and CloudFront distributions once per account; per chosen
region: VPCs, subnets, security groups, EC2 instances, load balancers (ALB/NLB), RDS instances,
ElastiCache clusters, EKS clusters and node groups, Lambda functions, ECS clusters and services,
SQS queues. Exactly these calls, and the role allows nothing else:

`ec2:DescribeVpcs`, `ec2:DescribeSubnets`, `ec2:DescribeSecurityGroups`, `ec2:DescribeInstances`,
`elasticloadbalancing:DescribeLoadBalancers`, `rds:DescribeDBInstances`,
`elasticache:DescribeCacheClusters`, `s3:ListAllMyBuckets`, `route53:ListHostedZones`,
`cloudfront:ListDistributions`, `eks:ListClusters`, `eks:DescribeCluster`, `eks:ListNodegroups`,
`eks:DescribeNodegroup`, `lambda:ListFunctions`, `ecs:ListClusters`, `ecs:DescribeClusters`,
`ecs:ListServices`, `ecs:DescribeServices`, `sqs:ListQueues`.

Every list is paged. A run stops at 2,000 resources or 1,500 calls (50 pages per list) and says
where it stopped and what it did not read. A service the role cannot read in a region is noted by
AWS's error code and skipped. Only a short fixed list of attributes is kept per resource: never
Lambda environment variables, instance user data, tags other than Name, or any secret.

## How a customer connects

1. **Connect AWS** opens AWS's CloudFormation quick-create page with the role template filled in:
   Slatebox's principal, a random ExternalId for this connection, and a role name
   (`SlateboxReadOnly-<8 hex>`).
2. They tick the box that lets the stack create a named IAM role and click **Create stack**.
3. Back in Slatebox they type their 12-digit account number (with or without its dashes). Slatebox assumes
   `arn:aws:iam::<account>:role/SlateboxReadOnly-<…>` with the ExternalId and shows what it can see.

The link is AWS's documented quick-create form (`#/stacks/create/review`), and no parameter of the
template is `NoEcho`: AWS ignores those in a link, so the person would be asked for the ExternalId.
Pressing Connect again before finishing gives the same role and ExternalId, so a stack already made
still works; a connection that works is never replaced by one that is not finished.

To cut access they delete the stack. Slatebox keeps only the account number, role name and
ExternalId for a connection. The role's keys last 15 minutes and live only in one run's memory.

AWS has no OAuth for account access, so this is as close to one click as AWS allows: one click to
the console, one click to create, then the account number. Only the commercial partition is offered
(not GovCloud or China).

## Owner setup (once, before it works live)

Slatebox's side needs one AWS principal that is allowed to assume customers' roles and nothing else.

1. **In Slatebox's own AWS account**, create an IAM user `slatebox-infra-reader` with no console
   access and only this inline policy:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       { "Effect": "Allow", "Action": "sts:AssumeRole", "Resource": "arn:aws:iam::*:role/SlateboxReadOnly-*" }
     ]
   }
   ```

   Create one access key for it. Its ARN (`arn:aws:iam::<slatebox-account>:user/slatebox-infra-reader`)
   is the principal every customer's role trusts. Rotate the key yearly; customers' roles do not
   change when it rotates. (The ARN must not change: a role trusts that exact ARN.)

2. **Host the role template** where CloudFormation can fetch it (an S3 address, nothing else): upload
   `enterprise/server/infra/providers/aws-role.cfn.yaml` to an S3 bucket in that account with public
   read on that one object (for example
   `https://<bucket>.s3.us-east-1.amazonaws.com/aws-role.cfn.yaml`). New buckets block public access:
   turn off *Block all public access* on that bucket first, and keep nothing else in it. Re-upload it
   when the template changes in the repo.

3. **Give the server the principal**, on the server only (never in a browser-visible setting):
   - `settings.infra.aws.principalArn`: the user's ARN.
   - `settings.infra.aws.templateUrl`: the template's S3 address.
   - The key, either sealed in settings (`settings.infra.aws.accessKeyId` plus
     `settings.infra.aws.secret`, the secret access key sealed with the server's vault under
     `SLATEBOX_KEY_ENCRYPTION_KEY`, owner `{ ownerType: 'infra', ownerId: 'aws-principal', provider: <accessKeyId> }`),
     or the server's secret env `SLATEBOX_AWS_ACCESS_KEY_ID` and `SLATEBOX_AWS_SECRET_ACCESS_KEY`
     (with `SLATEBOX_AWS_PRINCIPAL_ARN` and `SLATEBOX_AWS_TEMPLATE_URL`), from the Kubernetes secret
     like the other keys. A Deployment that lists its variables one by one (Slatebox Cloud's does)
     needs a line for each of the four: a key only in the secret never reaches the server.

Without the principal's ARN and key, `principalFrom()` returns null and AWS is not offered; without
the template address, **Connect AWS** says the template is not set.

Self-hosted installs that want AWS do the same in their own AWS account: their own
`slatebox-infra-reader`, their own copy of the template, their own settings.
