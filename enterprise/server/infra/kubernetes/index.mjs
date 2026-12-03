// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Kubernetes clusters for Living architecture's infrastructure view: registerInfraKubernetes(api,
// context) is called once from enterprise/server/index.js. Off unless settings.infra.kubernetes.enabled
// is true (no actions, no routes). The provider module that turns a snapshot into resources and edges
// is ../providers/kubernetes.mjs.
import { kubernetesActions } from './actions.mjs'
import { kubernetesRoutes } from './routes.mjs'
import { setKubernetesService } from './hand-off.mjs'

export const isKubernetesOn = (context) => context?.settings?.infra?.kubernetes?.enabled === true

export function registerInfraKubernetes(api, context) {
  if (!isKubernetesOn(context)) return null
  let started = null
  const running = () => {
    if (!started) throw Object.assign(new Error('Slatebox is starting. Try again in a moment.'), { status: 409, code: 'starting' })
    return started
  }
  api.addActions(kubernetesActions(running))
  for (const route of kubernetesRoutes({
    running: () => started,
    origin: () => started?.origin?.() || '',
    // eslint-disable-next-line no-console
    log: (entry) => console.log('[infra-k8s]', JSON.stringify(entry)),
  })) api.addRoute(route)
  api.onStartup(async () => {
    const { startKubernetes } = await import('./meteor.js')
    started = startKubernetes({ via: context.via })
    // Living architecture: infrastructure reads each person's own clusters through it (hand-off.mjs)
    setKubernetesService(started)
  })
  return { running: () => started }
}
