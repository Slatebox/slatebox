# Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
# The Slatebox read-only cluster reporter. Build from the repository root:
#   docker build -f enterprise/infra-agent/kubernetes/Dockerfile -t ghcr.io/slatebox/k8s-reporter:0.1.0 .
# No dependencies: three files of plain Node on Google's distroless Node image (no shell, no
# package manager), running as the image's non-root user.
FROM gcr.io/distroless/nodejs22-debian12:nonroot
WORKDIR /app
COPY enterprise/server/infra/kubernetes/collect.mjs enterprise/server/infra/kubernetes/kube-client.mjs /app/enterprise/server/infra/kubernetes/
COPY enterprise/infra-agent/kubernetes/reporter.mjs /app/enterprise/infra-agent/kubernetes/reporter.mjs
USER 65532:65532
ENTRYPOINT ["/nodejs/bin/node", "/app/enterprise/infra-agent/kubernetes/reporter.mjs"]
