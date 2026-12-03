<!-- Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE). -->

# Slatebox cluster reporter (Kubernetes)

A small read-only program that runs in one pod in your cluster, reads what Slatebox needs to draw it, and sends a snapshot out to Slatebox every 5 minutes. Slatebox never connects in to your cluster, and the reporter opens no port.

## What it reads

Namespaces, nodes (region, zone, machine type, pool), Deployments, StatefulSets, DaemonSets (replicas, images, which ConfigMaps and volume claims they name), Services, Ingresses, Gateways, ConfigMap **names** (asked for as metadata only, never their contents) and PersistentVolumeClaims (size, storage class).

It never reads Secrets, environment values, annotations or logs, and it changes nothing. Its ClusterRole (`chart/templates/clusterrole.yaml`) allows only `get`, `list` and `watch` on the lists above. Slatebox keeps only an allowlist of fields from each snapshot, whatever is sent.

## Install

In Slatebox, choose **Connect a cluster**, name it, and run the one command it shows:

```sh
kubectl apply -f 'https://app.slatebox.com/infra/k8s/agent.yaml?code=…'
```

The link works once, for 30 minutes. It installs the reporter in the `slatebox-agent` namespace with its own token. Running a new link again replaces the token.

With Helm instead: choose **Install with Helm** in Slatebox to see the token once, save it to a file, then:

```sh
helm install slatebox-agent enterprise/infra-agent/kubernetes/chart \
  --namespace slatebox-agent --create-namespace \
  --set slatebox.snapshotUrl=https://app.slatebox.com/infra/k8s/snapshots \
  --set slatebox.clusterName=prod-eu \
  --set-file slatebox.token=./slatebox-token.txt
```

## Remove

Disconnect the cluster in Slatebox (its token stops working at once), then:

```sh
kubectl delete namespace slatebox-agent && kubectl delete clusterrole,clusterrolebinding slatebox-agent-reader
```

## Self-hosted Slatebox: a kubeconfig instead

An admin can name kubeconfig files (JSON: `kubectl config view --raw --minify --flatten -o json`) on the Slatebox server in settings (`infra.kubernetes.kubeconfigs: [{ id, name, path, context }]`). Slatebox then reads the cluster directly with the same read-only calls. Use a ServiceAccount token kubeconfig bound to the ClusterRole above. Kubeconfigs that run a program to sign in (`exec`, `auth-provider`, as EKS, GKE and AKS write by default), use a password, or turn off certificate checks are refused. This is not offered on Slatebox Cloud.

## The image

`Dockerfile` builds `ghcr.io/slatebox/k8s-reporter` from the repository root: plain Node, no dependencies, on Google's distroless Node image, as a non-root user.

```sh
docker build -f enterprise/infra-agent/kubernetes/Dockerfile -t ghcr.io/slatebox/k8s-reporter:0.1.0 .
```

Publishing it is an owner step (see the branch handoff): build for linux/amd64 and linux/arm64, push to ghcr.io/slatebox, make the package public, and pin the digest in `manifest.mjs` and `chart/values.yaml`.
