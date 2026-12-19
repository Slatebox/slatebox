// A diagram of every kind a link draws, for the checks of /draw's first page (draw-page.test.mjs, draw-link.spec.mjs), and
// the one its speed is measured with (boot-tbt-budget.mjs): 11 notes and 11 lines, as an agent draws a small system.
import { deflateRawSync } from 'node:zlib'

/** The fragment of a link that carries a diagram (skills/draw-diagram/scripts/link.mjs writes the same). */
export const fragmentOf = (mermaid, title = '') => `#d=1.${deflateRawSync(Buffer.from(JSON.stringify({ mermaid, ...(title && { title }) }))).toString('base64url')}`

export const SHOP = `flowchart LR
  shopper[Shoppers]:::actor --> web[Storefront]:::web-app
  web --> api[Orders API]:::api
  api --> db[(Orders)]:::database
  api -->|charge| pay[Stripe]:::external
  api --> q[Jobs]:::queue --> w[Worker]:::worker --> db
  web --> cdn[CDN]:::cdn
  api --> c[(Cache)]:::cache
  w --> mail[Email]:::external
  api --> log[Logs]:::observability`

export const DIAGRAMS = Object.freeze({
  shop: SHOP,
  steps: 'flowchart TD\n  a([Start here]) --> b{Is the order paid for already?}\n  b -->|yes| c[Pack the box and print the shipping label for the carrier to collect]\n  b -->|no| d[/Send a reminder/]\n  d --> b\n  c ==> e{{Prepare}} <--> f((Done))',
  frames: 'flowchart LR\n  subgraph Web[Web tier]\n    ui[React app]:::frontend\n    api[API]:::gateway\n  end\n  subgraph Data[Data tier]\n    db[(Postgres)]:::database\n    cache[(Redis)]:::cache\n  end\n  user[Customer]:::actor --> ui --> api\n  api -->|reads and writes| db\n  api -.->|hot keys| cache',
  cloud: 'flowchart LR\n  u[Users]:::actor --> cf[CloudFront]\n  cf --> s3[Amazon S3]\n  cf --> l[AWS Lambda]\n  l --> d[DynamoDB]\n  l --> k[Azure Kubernetes Service]\n  l --> g[GitHub]',
  words: 'flowchart TD\n  a["Supercalifragilisticexpialidocious antidisestablishmentarianism"] --> b["https://example.com/a/very/long/path/that/never/ends/index.html"]\n  b --> c["日本語のとても長いラベルです emoji"]\n  classDef hot fill:#f00,stroke:#900,color:#fff\n  a --- d["Line one<br/>Line two<br/>Line three"]:::hot',
  mindmap: 'mindmap\n  root((Launch plan))\n    Product\n      Docs\n      Beta feedback from twenty teams\n    Marketing\n      Blog post\n      Video\n    Sales\n      Pricing',
  gantt: 'gantt\n  title Plan\n  dateFormat YYYY-MM-DD\n  section Build\n  Design :a1, 2026-01-01, 10d\n  Code :a2, after a1, 20d\n  section Ship\n  Test :b1, after a2, 8d\n  Release :milestone, m1, after b1, 0d',
  classes: 'classDiagram\n  class Animal {\n    +String name\n    +int age\n    +eat() void\n  }\n  class Dog {\n    +bark()\n  }\n  Animal <|-- Dog\n  Dog --> Owner : belongs to',
  state: 'stateDiagram-v2\n  [*] --> Idle\n  Idle --> Running : start\n  Running --> Idle : stop\n  Running --> Failed : error\n  Failed --> [*]',
  tables: 'erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  ORDER ||--|{ LINE_ITEM : contains\n  CUSTOMER {\n    string name\n    string email PK\n  }',
  c4: 'C4Container\n  title Bank\n  Person(c, "Customer", "Uses the bank")\n  System_Boundary(b, "Banking") {\n    Container(w, "Web app", "React", "Shows accounts")\n    ContainerDb(d, "Database", "Postgres", "Stores accounts")\n  }\n  Rel(c, w, "Uses", "HTTPS")\n  Rel(w, d, "Reads", "SQL")',
  architecture: 'architecture-beta\n  group api(cloud)[API]\n  service db(database)[Database] in api\n  service disk(disk)[Storage] in api\n  service server(server)[Server] in api\n  db:L -- R:server\n  disk:T -- B:server',
  // steps named as every JavaScript object's own parts
  names: 'flowchart LR\n  constructor[A step whose words need far more room than its box was first given, so that it has to grow taller on the page] --> toString{Is it valueOf?}\n  toString --> valueOf[(Kept)]\n  hasOwnProperty --> __proto__',
  looks: 'flowchart TB\n  a>Flag] --x b[[Subroutine]]\n  b --o c[/Lean\\]\n  c --- d[\\Lean/]\n  d ~~~ e(((Ring)))\n  a -. a long label on a dotted line that runs on .-> e\n  style a fill:#123456,stroke:#fedcba,stroke-width:4px,stroke-dasharray:5 5,color:#ffffff\n  classDef soft fill:#eeeeee,stroke:none,opacity:0.5,font-size:22px\n  class b,c soft\n  linkStyle 0 stroke:#ff0000,stroke-width:5px',
  scripts: 'flowchart LR\n  a["مرحبا بالعالم هذا نص طويل"] -->|"שלום"| b["数据库 и ещё слова"]\n  b --> c["🚀 Launch 👩‍💻 day"]\n  c --> d["a<br/><br/>blank line above"]',
  one: 'flowchart LR\n  a[Only one]',
})
