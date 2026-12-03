// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The manifest GET /infra/k8s/agent.yaml?code=... answers (kubectl apply -f it): the read-only
// reporter, in its own namespace. The same objects as the Helm chart in
// enterprise/infra-agent/kubernetes/chart (a test keeps the two rule sets equal):
//   Namespace slatebox-agent
//   ServiceAccount slatebox-agent
//   ClusterRole slatebox-agent-reader      get, list, watch on the lists collect.mjs reads; no Secrets,
//                                          no pods/exec, no logs, no writes of any kind
//   ClusterRoleBinding slatebox-agent-reader
//   Secret slatebox-agent-token            the reporter's own Slatebox token (its only Secret; the
//                                          reporter reads it as an env var, never through the API)
//   Deployment slatebox-agent              one small pod: non-root, read-only filesystem, no
//                                          capabilities, no service, no inbound port
//   NetworkPolicy slatebox-agent           nothing may connect in to the pod
import { RESOURCES } from './collect.mjs'
import { SNAPSHOT_PATH } from './connections.mjs'

export const REPORTER_IMAGE = 'ghcr.io/slatebox/k8s-reporter'
export const REPORTER_VERSION = '0.1.0'
export const NAMESPACE = 'slatebox-agent'
export const READ_VERBS = Object.freeze(['get', 'list', 'watch'])

/** The ClusterRole's rules: one per API group, read verbs only. */
export function rbacRules() {
  const groups = new Map()
  for (const { group, plural } of RESOURCES) groups.set(group, [...(groups.get(group) || []), plural])
  return [...groups].map(([group, resources]) => ({ apiGroups: [group], resources, verbs: [...READ_VERBS] }))
}

const q = (text) => JSON.stringify(String(text)) // a YAML double-quoted scalar is a JSON string

/** The manifest text. token is the reporter's (minted for this fetch); clusterName the person's label. */
export function renderManifest({ origin, token, clusterName, image = `${REPORTER_IMAGE}:${REPORTER_VERSION}`, intervalSeconds = 300 }) {
  if (!/^https:\/\/[^\s'"]+$/.test(origin) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) throw new Error('The Slatebox address must use https.')
  const rules = rbacRules().map((rule) => `  - apiGroups: [${rule.apiGroups.map(q).join(', ')}]
    resources: [${rule.resources.map(q).join(', ')}]
    verbs: [${rule.verbs.map(q).join(', ')}]`).join('\n')
  return `# Slatebox read-only cluster reporter. It reads names, workloads, services and routing
# (never Secrets, never ConfigMap contents) and posts a snapshot to Slatebox every ${Math.round(intervalSeconds / 60)} minutes.
# Nothing connects in. Remove it: kubectl delete namespace ${NAMESPACE} && kubectl delete clusterrole,clusterrolebinding slatebox-agent-reader
apiVersion: v1
kind: Namespace
metadata:
  name: ${NAMESPACE}
  labels:
    app.kubernetes.io/name: slatebox-agent
    pod-security.kubernetes.io/enforce: restricted
---
apiVersion: v1
kind: ServiceAccount
metadata:
  name: slatebox-agent
  namespace: ${NAMESPACE}
automountServiceAccountToken: true
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: slatebox-agent-reader
  labels:
    app.kubernetes.io/name: slatebox-agent
rules:
${rules}
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRoleBinding
metadata:
  name: slatebox-agent-reader
  labels:
    app.kubernetes.io/name: slatebox-agent
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: ClusterRole
  name: slatebox-agent-reader
subjects:
  - kind: ServiceAccount
    name: slatebox-agent
    namespace: ${NAMESPACE}
---
apiVersion: v1
kind: Secret
metadata:
  name: slatebox-agent-token
  namespace: ${NAMESPACE}
type: Opaque
stringData:
  token: ${q(token)}
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: slatebox-agent
  namespace: ${NAMESPACE}
  labels:
    app.kubernetes.io/name: slatebox-agent
spec:
  replicas: 1
  selector:
    matchLabels:
      app.kubernetes.io/name: slatebox-agent
  template:
    metadata:
      labels:
        app.kubernetes.io/name: slatebox-agent
    spec:
      serviceAccountName: slatebox-agent
      securityContext:
        runAsNonRoot: true
        runAsUser: 65532
        runAsGroup: 65532
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: reporter
          image: ${q(image)}
          imagePullPolicy: IfNotPresent
          env:
            - name: SLATEBOX_SNAPSHOT_URL
              value: ${q(origin + SNAPSHOT_PATH)}
            - name: SLATEBOX_CLUSTER_NAME
              value: ${q(clusterName)}
            - name: SLATEBOX_INTERVAL_SECONDS
              value: ${q(intervalSeconds)}
            - name: SLATEBOX_TOKEN
              valueFrom:
                secretKeyRef:
                  name: slatebox-agent-token
                  key: token
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
          resources:
            requests:
              cpu: 10m
              memory: 48Mi
            limits:
              cpu: 200m
              memory: 192Mi
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: slatebox-agent
  namespace: ${NAMESPACE}
spec:
  podSelector:
    matchLabels:
      app.kubernetes.io/name: slatebox-agent
  policyTypes: ["Ingress"]
  ingress: []
`
}
