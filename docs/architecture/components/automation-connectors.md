<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › Automation connectors

# Automation connectors: components

These are integration modules built for connecting with third-party automation software.

[Open the live slate](https://app.slatebox.com/canvas/7a633ea682): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_7raef7lcg7iv["Application server<br>[Meteor on Node]<br>10 components"]
  subgraph ga_e3owmpscik2a["Automation connectors [n8n-nodes-slatebox, zapier-slatebox]"]
    ga_5xcupxdewksr("Searches")
    ga_jnaa2kj7ofqp("Zapier and creates")
    ga_ph7lcvanjei5("Triggers")
    ga_tlmwpeq6srnn("Slatebox and credentials")
    ga_xda3bcuv4e5n("Zapier library code")
  end
  ga_sdgyot4mqbhf["External services"]
  ga_5xcupxdewksr -->|"uses"| ga_xda3bcuv4e5n
  ga_e3owmpscik2a -->|"calls the API [HTTPS]"| ga_7raef7lcg7iv
  ga_jnaa2kj7ofqp -->|"uses"| ga_5xcupxdewksr
  ga_jnaa2kj7ofqp -->|"uses"| ga_ph7lcvanjei5
  ga_jnaa2kj7ofqp -->|"runs automations [HTTPS]"| ga_sdgyot4mqbhf
  ga_jnaa2kj7ofqp -->|"uses"| ga_xda3bcuv4e5n
  ga_ph7lcvanjei5 -->|"uses"| ga_xda3bcuv4e5n
  ga_tlmwpeq6srnn -->|"uses [HTTPS]"| ga_sdgyot4mqbhf
```

As of Slatebox/slatebox @ 83d6113.

Automation connectors: These are integration modules built for connecting with third-party automation software. Each part links to its folder on GitHub.

Not drawn: single-import links.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA.

## Parts

- **Zapier and creates** (n8n-nodes-slatebox, zapier-slatebox): Code in integrations/zapier and integrations/zapier/creates.
- **Triggers** (n8n-nodes-slatebox, zapier-slatebox): Code in integrations/zapier/triggers.
- **Zapier library code** (n8n-nodes-slatebox, zapier-slatebox): Code in integrations/zapier/lib.
- **Slatebox and credentials** (n8n-nodes-slatebox, zapier-slatebox): Code in packages/n8n-nodes-slatebox/credentials and packages/n8n-nodes-slatebox/nodes/Slatebox and more.
- **Searches** (n8n-nodes-slatebox, zapier-slatebox): Code in integrations/zapier/searches.
