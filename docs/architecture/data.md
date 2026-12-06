<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Slatebox system](README.md)

# Slatebox system: data

Where the system keeps its data, and who reads and writes it.

[Open the live slate](https://app.slatebox.com/canvas/fcd159a3a1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_eublbgxc7fo2["Main data store [mongo]"]
    ga_6xlloewmsklr["Visual boards and diagrams<br>3 collections ›"]
    ga_flr6gjth64gi["Enterprise Integrations<br>31 collections ›"]
    ga_j6hfhqnwgyf5["Learning and classrooms<br>26 collections ›"]
    ga_ofibqfyywczt["Live rooms and voice<br>9 collections ›"]
    ga_pu2qklffeqbd["Core server and methods<br>107 collections ›"]
    ga_s4nie3j6gogc["+2 more parts<br>2 collections"]
    ga_vewq72slp32x["Metering Audit and Export<br>10 collections ›"]
    ga_w7htbrhdeull["Accounts and access<br>33 collections ›"]
    ga_wkffgunmrhu3["AI agents and usage<br>8 collections ›"]
    ga_xagvj2fqs7er["Canvas and boards<br>3 collections ›"]
    ga_xguhr4i4s3kq["Shared client API<br>3 collections ›"]
    ga_zkyghb36e5jy["Enterprise and Integrations<br>3 collections ›"]
  end

  ga_6xlloewmsklr ~~~ ga_flr6gjth64gi ~~~ ga_j6hfhqnwgyf5
  ga_ofibqfyywczt ~~~ ga_pu2qklffeqbd ~~~ ga_s4nie3j6gogc
  ga_vewq72slp32x ~~~ ga_w7htbrhdeull ~~~ ga_wkffgunmrhu3
  ga_xagvj2fqs7er ~~~ ga_xguhr4i4s3kq ~~~ ga_zkyghb36e5jy
```

## Parts

- **Main data store** (mongo): Keeps all of the data.
