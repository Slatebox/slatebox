// A team's switch "Picture and icon search": on unless its owner or an admin turns it off (organizations.pictureSearch 'off').
// What off means is the one rule every door asks: server/classroom/outside-search.mjs. MIT, runs without Meteor.
const refuse = () => { throw Object.assign(new Error('Only the team\u2019s owner and admins change this.'), { code: 'forbidden' }) }

/** managesTeam(userId, orgId) → whether they run it now; audit(entry) → the team's activity log; offered() → whether this server has the open
 *  collections on. Without them the page shows no switch, but for a team that has already turned its search off. */
export function createPictureSearchSwitch({ organizations, managesTeam, audit, offered }) {
  const mine = async (userId, orgId) => { if (typeof orgId !== 'string' || !orgId || !(await managesTeam(userId, orgId))) refuse() }
  return {
    async get(userId, orgId) {
      await mine(userId, orgId)
      const on = (await organizations.findOne({ _id: orgId }, { projection: { pictureSearch: 1 } }))?.pictureSearch !== 'off'
      return { on, shown: !on || offered() }
    },
    async set(userId, orgId, on) {
      await mine(userId, orgId)
      const { modifiedCount } = await organizations.updateOne({ _id: orgId, pictureSearch: on ? 'off' : { $ne: 'off' } }, on ? { $unset: { pictureSearch: '' } } : { $set: { pictureSearch: 'off' } })
      if (modifiedCount) {
        await Promise.resolve().then(() => audit({ action: 'team.pictureSearchChanged', orgId, actor: { kind: 'person', userId }, target: { type: 'team', id: orgId }, details: { mode: on ? 'on' : 'off' } }))
          .catch((error) => console.error('[picture-search]', error?.message))
      }
      return { on }
    },
  }
}
