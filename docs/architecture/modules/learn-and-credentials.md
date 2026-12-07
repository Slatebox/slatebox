<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main application server](../components/main-application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Main application server](../components/main-application-server.md) › Learn and credentials modules

# Learn and credentials: modules

Code in web/app/server/attestations and web/app/server/credentials and more.

[Open the live slate](https://app.slatebox.com/canvas/1e7e4dd005): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_zkl4bnjzrf4v["Learn and credentials"]
    ga_hhpmr5g2trf7["Learn<br>data: courseDrafts, courseRatings +15"]
    ga_i54dkjk4kodh("Evidence")
    ga_qztjq6cxu5uv["Attestations<br>data: attestationKeys, slateAttestations"]
    ga_sw5pi4tpol4o["Credentials<br>data: credentialKeys +3"]
    ga_wxoxavex4m5o["Sharing<br>data: slateEmailInvites"]
  end
  ga_hhpmr5g2trf7 <-->|"reads and writes"| ga_qztjq6cxu5uv
  ga_hhpmr5g2trf7 -->|"reads and writes"| ga_sw5pi4tpol4o
  ga_hhpmr5g2trf7 -->|"reads and writes"| ga_wxoxavex4m5o
  ga_qztjq6cxu5uv -->|"uses"| ga_i54dkjk4kodh
  ga_qztjq6cxu5uv <-->|"reads and writes"| ga_sw5pi4tpol4o
```

As of Slatebox/slatebox @ 9a65bfb.

Learn and credentials: Code in web/app/server/attestations and web/app/server/credentials and more. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Server by YOSHA, hierarchy by Stephen Copinger.
