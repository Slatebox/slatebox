Kubernetes API list responses for scripts/infra-kubernetes.test.mjs, written from the shapes in the
Kubernetes API reference (v1.31: NamespaceList, NodeList, apps/v1 DeploymentList, StatefulSetList,
DaemonSetList, ServiceList, networking.k8s.io/v1 IngressList, gateway.networking.k8s.io/v1
GatewayList, meta.k8s.io/v1 PartialObjectMetadataList for ConfigMaps, PersistentVolumeClaimList).
No live calls: names, ids and addresses are made up. The Deployment list is two pages (limit and
continue), and carries values the reporter must drop (an env value, a Secret reference, annotations).
