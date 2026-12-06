<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Slatebox](README.md)

# Slatebox: data

Where the system keeps its data, and who reads and writes it.

[Open the live slate](https://app.slatebox.com/canvas/fcd159a3a1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_eublbgxc7fo2["Main database [mongo]"]
    ga_6drq7xkgmuhm["Chat and collaboration<br>3 collections"]
    ga_6xlloewmsklr["Visual boards and diagrams<br>3 collections"]
    ga_fcfrjdl4o7vp["Metering and audit<br>8 collections"]
    ga_flr6gjth64gi["Enterprise Integrations<br>41 collections"]
    ga_g7greccrwcgz["Accounts and sign-in<br>25 collections"]
    ga_j6hfhqnwgyf5["Learning and classrooms<br>26 collections"]
    ga_ofibqfyywczt["Live rooms and voice<br>2 collections"]
    ga_pu2qklffeqbd["Core server and methods<br>106 collections"]
    ga_r2qgvupcxefb["Rooms and projects<br>11 collections"]
    ga_wkffgunmrhu3["AI agents and usage<br>8 collections"]
    ga_xguhr4i4s3kq["Shared client API<br>4 collections"]
    ga_zkyghb36e5jy["Enterprise and Integrations<br>3 collections"]
  end

  ga_6drq7xkgmuhm ~~~ ga_6xlloewmsklr ~~~ ga_fcfrjdl4o7vp
  ga_flr6gjth64gi ~~~ ga_g7greccrwcgz ~~~ ga_j6hfhqnwgyf5
  ga_ofibqfyywczt ~~~ ga_pu2qklffeqbd ~~~ ga_r2qgvupcxefb
  ga_wkffgunmrhu3 ~~~ ga_xguhr4i4s3kq ~~~ ga_zkyghb36e5jy
```

As of Slatebox/slatebox @ 655f45b.

Collections by the part of the code that keeps them; each box links to that part's container.

Icons from Noun Project (public domain): bucket by OCHA Visual.

## Parts

- **Main database** (mongo): Keeps the data.
