<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main application server](../components/main-application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Main application server](../components/main-application-server.md) › Recipes modules

# Recipes: modules

Code in enterprise/recipes.

[Open the live slate](https://app.slatebox.com/canvas/10af323deb): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_2oj4gvzpuac5["Recipes"]
    ga_4435qmy7t7q3["GitHub mermaid sync<br>calls GitHub"]
    ga_4xrhmqse6sbu("Custom")
    ga_5t4456s56bbr["GitHub code<br>calls GitHub"]
    ga_5tatc2i4db4z("GitHub infrastructure")
    ga_cfaad4zrywlt("Linear cycle board")
    ga_jqsjxlozyu2z("GitHub PR impact")
    ga_mbocpxfuydej["GitHub architecture<br>calls GitHub"]
    ga_mnjf5t6peiio("Google design doc")
    ga_mnk6tv3qbopd("Slack ledger")
    ga_pwfisukohft4("Google sheet board")
    ga_sdeorclnfcer("Shared")
    ga_twn5fxkecnnt["+10 more folders"]
  end
  ga_4xrhmqse6sbu -->|"uses"| ga_mnk6tv3qbopd
  ga_4xrhmqse6sbu -->|"uses"| ga_sdeorclnfcer
  ga_5tatc2i4db4z -->|"uses"| ga_5t4456s56bbr
  ga_cfaad4zrywlt -->|"uses"| ga_sdeorclnfcer
  ga_cfaad4zrywlt -->|"uses"| ga_twn5fxkecnnt
  ga_jqsjxlozyu2z -->|"uses"| ga_5t4456s56bbr
  ga_mbocpxfuydej -->|"uses"| ga_5t4456s56bbr
  ga_mnjf5t6peiio -->|"uses"| ga_sdeorclnfcer
  ga_mnk6tv3qbopd -->|"uses"| ga_sdeorclnfcer
  ga_pwfisukohft4 -->|"uses"| ga_sdeorclnfcer
  ga_twn5fxkecnnt -->|"uses"| ga_mnk6tv3qbopd
  ga_twn5fxkecnnt -->|"uses"| ga_sdeorclnfcer
```

As of Slatebox/slatebox @ 9a65bfb.

Recipes: Code in enterprise/recipes. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

10 smaller folders are shown together as one box.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA.
