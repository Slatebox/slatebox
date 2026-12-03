<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Slatebox](README.md)

# Slatebox: data

Where the system keeps its data, and who reads and writes it.

[Open the live slate](https://app.slatebox.com/canvas/d2010724c1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_eublbgxc7fo2["Main Database [mongo]"]
    ga_afx566utyt6n["Platform Security and Admin<br>15 collections ›"]
    ga_flr6gjth64gi["Enterprise Integrations<br>28 collections ›"]
    ga_kappaalpgckj["Live Voice and Metering<br>2 collections ›"]
    ga_pu2qklffeqbd["Core Server and Methods<br>62 collections ›"]
    ga_qu7sxt3qoijo["AI Agents and Integrations<br>3 collections ›"]
    ga_r3xrkuvtudl6["AI Agents and Control<br>8 collections ›"]
    ga_vgdhlhjejskj["Accounts and Identity<br>24 collections ›"]
    ga_xagvj2fqs7er["Canvas and Boards<br>4 collections ›"]
    ga_xuc6olmgaohf["Shared API and Client<br>3 collections ›"]
    ga_ycbuzzqio2qw["Diagrams and Architecture<br>2 collections ›"]
    ga_ynlo6etgdohk["Shared API Code<br>69 collections ›"]
    ga_zuobm7zf7tud["Usage and Voice<br>4 collections ›"]
  end

  ga_afx566utyt6n ~~~ ga_flr6gjth64gi ~~~ ga_kappaalpgckj
  ga_pu2qklffeqbd ~~~ ga_qu7sxt3qoijo ~~~ ga_r3xrkuvtudl6
  ga_vgdhlhjejskj ~~~ ga_xagvj2fqs7er ~~~ ga_xuc6olmgaohf
  ga_ycbuzzqio2qw ~~~ ga_ynlo6etgdohk ~~~ ga_zuobm7zf7tud
```

## Parts

- **Main Database** (mongo): It keeps the data.
