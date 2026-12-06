<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main application server](../components/main-application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Main application server](../components/main-application-server.md) › Accounts and sign-in modules

# Accounts and sign-in: modules

Handles sign-in, single sign-on, OAuth and social login, LTI and SCIM provisioning, profiles, registration, and self-hosted setup.

[Open the live slate](https://app.slatebox.com/canvas/072ebefcee): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_ehix34o6o7cy["Accounts and sign-in"]
    ga_3e7powbo45sj["OAuth<br>OAuth clients, codes, grants, and…"]
    ga_b5v6kzfp7pgl["Install Registration<br>Self-host installation registration and…"]
    ga_gyxog5u2pv2r[/"SCIM<br>User and group provisioning API routes"/]
    ga_iswnv6wji4o2["Social signin<br>Social provider sign-in and account…"]
    ga_l7jd6oba74a5("Self-host setup<br>Self-hosted setup guard and state")
    ga_n757ijzdpqcb("Profile<br>Profile storage, imports, and integration…")
    ga_sqhzgnglfgzt["SSO<br>Single sign-on connections, claims, and…"]
    ga_tknzopqozntl["LTI Launch Provisioning<br>Launches, registrations, grade links and…"]
  end
  ga_gyxog5u2pv2r -->|"reads and writes"| ga_sqhzgnglfgzt
  ga_iswnv6wji4o2 -->|"uses"| ga_n757ijzdpqcb
  ga_iswnv6wji4o2 -->|"reads and writes"| ga_sqhzgnglfgzt
  ga_l7jd6oba74a5 <-->|"reads and writes / uses"| ga_sqhzgnglfgzt
  ga_tknzopqozntl -->|"reads and writes"| ga_sqhzgnglfgzt
```

As of Slatebox/slatebox @ 655f45b.

Accounts and sign-in: Handles sign-in, single sign-on, OAuth and social login, LTI and SCIM provisioning, profiles, registration, and self-hosted setup. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
