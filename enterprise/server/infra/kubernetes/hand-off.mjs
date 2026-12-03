// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The running Kubernetes connection service (service.mjs), for Living architecture: infrastructure's
// clouds vendor (recipes/vendors/clouds/registry-clouds.mjs). Set once at server start when
// settings.infra.kubernetes.enabled is true (index.mjs); until then, or with it off, null: the recipe
// says Kubernetes is not on yet. Runs read a person's snapshots only through
// connections.snapshotsFor(ownerId).
let current = null

export function setKubernetesService(service) {
  current = service && service.connections ? service : null
}

export const kubernetesService = () => current
