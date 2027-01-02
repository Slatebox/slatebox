# Microsoft Azure for Living architecture (infrastructure)

The Azure provider (`enterprise/server/infra/providers/azure.mjs`) reads what runs in the Azure
subscriptions a person can see and draws it: virtual machines, virtual networks and subnets, network
security groups, load balancers and application gateways, SQL, PostgreSQL, MySQL and Cosmos DB,
Redis, Service Bus and Event Hubs, storage accounts, DNS zones, Front Door and CDN, AKS clusters and
node pools, App Service and Functions apps, Container Apps and container instances, and how they
connect (which subnet each sits in, what guards it, what routes to what).

**Read only.** Slatebox makes three calls and no others: list directories
(`GET /tenants`), list subscriptions (`GET /subscriptions`) and one Azure Resource Graph query
(`POST /providers/Microsoft.ResourceGraph/resources`). Everything else is refused in code before it
is sent (`scripts/infra-azure.test.mjs` proves it). It never opens databases or storage. It keeps a short
fixed list of facts about each thing; settings values that come with Azure's answer are dropped.

## For people

Click **Connect Azure**, sign in with your Microsoft work account and approve, then pick the
subscriptions to draw. Slatebox reads the ones you pick and no others. For a subscription in another
directory (or with a personal Microsoft account), type that directory's ID first (Azure portal ›
Microsoft Entra ID › Overview › Tenant ID). Slatebox sees what your own
Azure role assignments let you see; the **Reader** role on a subscription (or a management group) is
all it needs. If your directory does not let people approve apps themselves, a Microsoft Entra
administrator approves Slatebox for Azure once for everyone (below). To stop it, click **Disconnect** (Slatebox forgets the
sign-in); Microsoft has no way for an app to end one itself, so also remove Slatebox at
https://myapplications.microsoft.com/.

Each run reads up to 2000 resources (subnets and node pools count) and says when it stopped early;
pick fewer regions to see the rest. When Azure itself sends fewer resources than it says there are, the run
says so and calls nothing in Azure gone.

## For the owner (Slatebox Cloud) and self-host administrators

Azure has a Microsoft Entra app **of its own**, for this and nothing else. Customers never register one.

**Why not the app "Continue with Microsoft" uses.** Schools approve that app for every student. Asking for
Azure only at sign-in, with nothing added to the app, would do for the token endpoint: Microsoft's v2
sign-in asks for what the request names. It is not enough for a company whose administrator must approve
first. Microsoft's own pages disagree there: *Admin consent* says the v2 address asks for what its `scope`
names; *Overview of permissions and consent* says approval for a whole organization needs the permissions
registered on the app. So the permission has to be on an app, and once it is, every page that approves
"everything the app lists" shows it: Entra's **Grant admin consent** button and the older `/adminconsent`
address. A separate app has its own client id, its own approval and its own secret, so nothing done for
Azure can reach a school. (Pages read 2026-12-22: https://learn.microsoft.com/entra/identity-platform/v2-admin-consent,
https://learn.microsoft.com/entra/identity-platform/consent-types-developer.) If someone enters the sign-in app's client id for
Azure, Slatebox leaves Azure off and says why in the log.

The school link ([education/school-it-allowlist.md](education/school-it-allowlist.md)) is the v2 address
with `openid email profile` named, so it asks for signing in and nothing else, whatever that app lists.

1. **Register the app.** Microsoft Entra admin center › Entra ID › App registrations › **New
   registration**. Name: `Slatebox for Azure`. Supported account types: **Multiple Entra ID tenants**
   (older pages: *Accounts in any organizational directory*). **Register**.
2. **Redirect address.** Authentication › Add Redirect URI › **Web**:
   `<your Slatebox address>/connectors/oauth/callback`.
3. **Permission.** API permissions › Add a permission › **Azure Service Management** › Delegated
   permissions › `user_impersonation` › Add permissions. Nothing else: Microsoft gives lasting access
   (`offline_access`) with any delegated permission. Microsoft adds `User.Read` (Microsoft Graph) to a new
   app by itself; leave it. Slatebox does not ask for it.
4. **Secret.** Certificates & secrets › Client secrets › New client secret. Copy its **Value**; it is
   shown once and ends on the date you pick (24 months at most).
5. **Enter both** in Admin › AI control › Integration apps › **Microsoft Azure**: the Application (client)
   ID from the app's Overview page, and the secret.
6. **Publisher verification** (Branding & properties › Add Partner ID to verify publisher). It is per app.
   The app's **Publisher domain**, on the same page, must be your own domain first. If the directory does not
   have it as a verified domain, Microsoft reads
   `https://<your domain>/.well-known/microsoft-identity-association.json`, which names the app's client ID:
   `{"associatedApplications":[{"applicationId":"<client id>"}]}`, served as `application/json`.
   Without it, people in many companies cannot approve the app themselves.
7. **Turn it on.** `settings.infra.azure.enabled: true` (exactly `true`). Until then Azure is listed,
   switched off.

The token is sealed in the vault (`SLATEBOX_KEY_ENCRYPTION_KEY`), renewed there, never logged and
never shown. The sign-in is `enterprise/server/infra/cloud-connect.mjs`.

### What a customer's Microsoft administrator may need to do

- `user_impersonation` on Azure Service Management does not need administrator consent by default,
  so most people approve it themselves. Directories that turned off user consent need an
  administrator to approve once, either from the consent prompt (*Consent on behalf of your
  organization*) or at this address, which asks for that one permission:
  `https://login.microsoftonline.com/organizations/v2.0/adminconsent?client_id=<the Azure app's client id>&scope=https://management.azure.com/user_impersonation&redirect_uri=<your Slatebox address>/connectors/oauth/callback`.
  They come back to a Slatebox page that says whether it is approved.
- Give the people who connect the **Reader** role where they want Slatebox to look. Slatebox sees
  nothing their role does not show.
- Conditional Access policies apply to Slatebox like any other app.
