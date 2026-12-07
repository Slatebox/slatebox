<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main application server](../components/main-application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Main application server](../components/main-application-server.md) › Actions and diagram import modules

# Actions and diagram import: modules

Methods for admin and chatActions.

[Open the live slate](https://app.slatebox.com/canvas/8fab5148f7): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_bfc7wtgohf6c["Actions and diagram import"]
    ga_3zxudiljunzq["Agents<br>data: agentRunDays, agentSlateControls"]
    ga_7t5kq5iuywqp["Actions<br>data: apiIdempotencyRecords +4"]
    ga_biaeyea6dmyd["MCP<br>calls GitHub"]
    ga_k3fw7svrzlyh["+4 more folders"]
    ga_l25ywz7psnrj[/"Chat actions<br>methods: chatActions.*"/]
    ga_l2wj7vprygxp["Agent reach<br>data: agentClientDays, agentFirstActions +1"]
    ga_ohfvhxs5ewjd["Infographics<br>data: infographicHeroUses, infographicPlans"]
    ga_qi4pv5sb3yaa["Audit<br>data: auditChains, auditCheckpoints +4"]
    ga_qkgpzmfmld7f["Exec<br>data: execConfirmations, execLocks, execRuns"]
    ga_vnhsrfv3hg7k["Diagram import"]
    ga_yagaqqqgusxw["Classroom<br>data: classroomImports, classroomLinks +1"]
    ga_yruqparb3a7b["Presence<br>data: agentPresenceKeys"]
  end
  ga_3zxudiljunzq <-->|"reads and writes"| ga_7t5kq5iuywqp
  ga_3zxudiljunzq -->|"reads and writes"| ga_qkgpzmfmld7f
  ga_7t5kq5iuywqp <-->|"uses / reads and writes"| ga_biaeyea6dmyd
  ga_7t5kq5iuywqp -->|"uses"| ga_k3fw7svrzlyh
  ga_7t5kq5iuywqp <-->|"reads and writes"| ga_ohfvhxs5ewjd
  ga_7t5kq5iuywqp -->|"reads and writes"| ga_qi4pv5sb3yaa
  ga_7t5kq5iuywqp -->|"uses"| ga_vnhsrfv3hg7k
  ga_7t5kq5iuywqp -->|"reads and writes"| ga_yagaqqqgusxw
  ga_7t5kq5iuywqp -->|"reads and writes"| ga_yruqparb3a7b
  ga_l25ywz7psnrj -->|"reads and writes"| ga_7t5kq5iuywqp
  ga_ohfvhxs5ewjd -->|"uses"| ga_k3fw7svrzlyh
  ga_qkgpzmfmld7f <-->|"reads and writes"| ga_7t5kq5iuywqp
```

As of Slatebox/slatebox @ 9a65bfb.

Actions and diagram import: Methods for admin and chatActions. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

4 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, code by BlockSurvey, hierarchy by Stephen Copinger.
