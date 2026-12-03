<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Slatebox](README.md)

# Slatebox: data

Where the system keeps its data, and who reads and writes it.

[Open the live slate](https://app.slatebox.com/canvas/d2010724c1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_eublbgxc7fo2["MongoDB [mongo]"]
    ga_4c6vo5ethcq7["Audit Security and Licensing<br>16 collections ›"]
    ga_dwgekpwp3n6b["Components and AI Agents<br>1 collection ›"]
    ga_ellhm6nr5efj["Enterprise Platform and Integrations<br>26 collections ›"]
    ga_equ52kdlczzj["Canvas and Editing<br>2 collections ›"]
    ga_kappaalpgckj["Live Voice and Metering<br>2 collections ›"]
    ga_loxrqsbz3ele["Boards Library and Content<br>9 collections ›"]
    ga_pu2qklffeqbd["Core Server and Methods<br>25 collections ›"]
    ga_r3xrkuvtudl6["AI Agents and Control<br>8 collections ›"]
    ga_tweuqi2jrbzt["Enterprise and Admin<br>3 collections ›"]
    ga_vgdhlhjejskj["Accounts and Identity<br>23 collections ›"]
    ga_xuc6olmgaohf["Shared API and Client<br>3 collections ›"]
    ga_ynlo6etgdohk["Shared API Code<br>69 collections ›"]
  end

  ga_4c6vo5ethcq7 ~~~ ga_dwgekpwp3n6b ~~~ ga_ellhm6nr5efj
  ga_equ52kdlczzj ~~~ ga_kappaalpgckj ~~~ ga_loxrqsbz3ele
  ga_pu2qklffeqbd ~~~ ga_r3xrkuvtudl6 ~~~ ga_tweuqi2jrbzt
  ga_vgdhlhjejskj ~~~ ga_xuc6olmgaohf ~~~ ga_ynlo6etgdohk
```

## Parts

- **MongoDB** (mongo): It keeps the data.
