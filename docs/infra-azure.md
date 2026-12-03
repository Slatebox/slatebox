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
is sent (`scripts/infra-azure.test.mjs` proves it). It never reads secrets, keys, connection strings
or the data inside databases and storage.

## For people

Click **Connect**, sign in with your Microsoft work account and approve. Slatebox sees what your own
Azure role assignments let you see; the **Reader** role on a subscription (or a management group) is
all it needs. If your directory does not let people approve apps themselves, an Azure administrator
approves Slatebox once for everyone (below). To stop it, remove Slatebox at
https://myapplications.microsoft.com/.

Each run reads up to 2000 resources (subnets and node pools count) and says when it stopped early;
pick fewer regions to see the rest.

## For the owner (Slatebox Cloud) and self-host administrators

Azure uses the same Microsoft Entra app as **Continue with Microsoft** (the app whose client id and
secret are in the `microsoft` sign-in service configuration). Nobody registers a second app, and
customers never register one of their own. Before the Azure card works:

1. **Add the API permission.** Microsoft Entra admin center › App registrations › (the Slatebox
   sign-in app) › API permissions › Add a permission › **Azure Service Management** › Delegated
   permissions › `user_impersonation` › Add. Also make sure Microsoft Graph `offline_access`
   (delegated) is listed, so the recipe keeps working with nobody present.
2. **Add the redirect address.** Same app › Authentication › Web › Redirect URIs: add
   `<your Slatebox address>/connectors/oauth/callback` (for Cloud,
   `https://app.slatebox.com/connectors/oauth/callback` and
   `https://test.slatebox.com/connectors/oauth/callback`), next to the existing `/_oauth/microsoft`.
3. **Keep it multi-tenant.** Supported account types stays *Accounts in any organizational directory
   and personal Microsoft accounts*. Azure signs in through the work-or-school authority
   (`organizations`); a personal account reaches Azure through the directory its subscription lives
   in.
4. **Publisher verification.** If the app is not yet publisher verified (App registrations ›
   Branding & properties › Publisher verification, with the Microsoft AI Cloud Partner Program
   ID of Slatebox LLC), many directories block people from approving it. Verify it once.
5. **Consent in the Slatebox directory (optional).** API permissions › *Grant admin consent for
   Slatebox* lets the team test without each person approving.

Nothing goes in settings: the client id and secret already there serve both sign-in and Azure. The
token is sealed in the vault (`SLATEBOX_KEY_ENCRYPTION_KEY`), never logged and never shown.

### What a customer's Azure administrator may need to do

- `user_impersonation` on Azure Service Management does not need administrator consent by default,
  so most people approve it themselves. Directories that turned off user consent (Entra ID ›
  Enterprise applications › Consent and permissions) need an administrator to approve once, either
  from the consent prompt (*Consent on behalf of your organization*) or at
  `https://login.microsoftonline.com/<their tenant id>/adminconsent?client_id=<Slatebox client id>`.
- Give the people who connect the **Reader** role where they want Slatebox to look. Slatebox sees
  nothing their role does not show.
- Conditional Access policies apply to Slatebox like any other app.
