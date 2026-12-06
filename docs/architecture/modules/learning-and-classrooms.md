<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main app service](../components/main-app-service.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Main app service](../components/main-app-service.md) › Learning and classrooms modules

# Learning and classrooms: modules

Provides courses and classroom services, course library content, certificates, attestations and verifiable credentials.

[Open the live slate](https://app.slatebox.com/canvas/4332dafeeb): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_myujnllcnftc["Learning and classrooms"]
    ga_2jzb4ce3brw3["Course Services<br>Assignments, enrollments, certificates and…"]
    ga_4nihvposx2tf["Credentials<br>Verifiable credentials and digital identity"]
    ga_5jsjkwvhdxqx["Classroom<br>Classroom posts, links and imports"]
    ga_b7ftzzxlom3m["Shared Course Library<br>Shared course models and content"]
    ga_kpddbv6aqv4z["Attestations<br>Attestation issuance and verification"]
  end
  ga_2jzb4ce3brw3 -->|"reads and writes"| ga_4nihvposx2tf
  ga_2jzb4ce3brw3 -->|"uses"| ga_b7ftzzxlom3m
  ga_2jzb4ce3brw3 <-->|"reads and writes"| ga_kpddbv6aqv4z
  ga_5jsjkwvhdxqx -->|"reads and writes"| ga_2jzb4ce3brw3
  ga_kpddbv6aqv4z <-->|"reads and writes"| ga_4nihvposx2tf
```
