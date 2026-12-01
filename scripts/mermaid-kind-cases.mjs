// Mermaid texts of every kind Slatebox reads beyond flowcharts, mind maps and Gantt charts, for
// the reading, drawing and round-trip tests (mermaid-kinds.test.mjs, mermaid-api.test.mjs). Each
// is Mermaid that Mermaid itself reads.
export const KIND_CASES = {
  class: `---
title: Zoo
---
classDiagram
  direction LR
  class Animal {
    <<abstract>>
    +String name
    +int age
    +makeSound() void
  }
  class Duck~T~
  class Shape["A shape with a label"]
  <<interface>> Shape
  Shape : +area() double
  Animal <|-- Duck
  Animal <|-- Fish : swims
  Shape <|.. Duck
  Duck "1" *-- "many" Feather : has
  Zoo o-- Animal
  Duck ..> Water
  Duck --> Pond
  Pond -- Water
  Duck : +swim()
  note for Duck "can fly<br>and swim"
  namespace Sea {
    class Fish
    class Coral
  }`,
  state: `stateDiagram-v2
  [*] --> Still
  Still --> [*]
  Still --> Moving : push
  Moving --> Still
  Moving --> Crash
  Crash --> [*]
  state Moving {
    [*] --> Slow
    Slow --> Fast : speed up
    Fast --> [*]
  }
  state check <<choice>>
  Crash --> check
  check --> Still : fixed
  state split <<fork>>
  Still --> split
  split --> Wash
  split --> Wax
  state "Parked for the night" as Parked
  Parked : engine off
  Wax --> Parked
  note right of Crash : call a tow`,
  er: `erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ LINE-ITEM : contains
  CUSTOMER }|..|{ DELIVERY-ADDRESS : uses
  PRODUCT |o--o| LINE-ITEM : "listed in"
  CUSTOMER {
    string name PK "full name"
    string email UK
  }
  ORDER {
    int id PK
    int customerId FK
    date placed
  }
  LINE-ITEM {
    int orderId PK, FK
    int qty
  }`,
  c4: `C4Container
  title Internet banking containers
  Person(customer, "Customer", "A customer of the bank")
  System_Boundary(bank, "Internet banking") {
    Container(web, "Web app", "React", "Lets customers bank")
    ContainerDb(db, "Database", "Postgres", "Accounts and history")
    ContainerQueue(jobs, "Jobs", "SQS")
  }
  System_Ext(mail, "E-mail system", "Sends e-mail")
  Rel(customer, web, "Uses", "HTTPS")
  Rel(web, db, "Reads and writes", "SQL")
  BiRel(web, jobs, "Queues work")
  Rel_Back(mail, web, "Sends e-mail")
  UpdateLayoutConfig($c4ShapeInRow="3")`,
  architecture: `architecture-beta
  group api(cloud)[API]
  group data(cloud)[Data] in api
  service db(database)[Database] in data
  service disk1(disk)[Storage] in data
  service server(server)[Server] in api
  service web(internet)[Internet]
  junction hub in api
  db:L -- R:server
  disk1:T -- B:server
  web:R --> L:server
  server:B -- T:hub`,
  kanban: `---
title: Sprint 12
---
kanban
  todo[To do]
    docs[Write the docs]@{ assigned: 'kim', priority: 'High' }
    blog[Blog post]
  doing[In progress]
    grammar[Design grammar]@{ ticket: MC-2037 }
  review[Review]
  done[Done]
    ship[Ship it]`,
  quadrant: `quadrantChart
  title Reach and engagement
  x-axis Low Reach --> High Reach
  y-axis Low Engagement --> High Engagement
  quadrant-1 We should expand
  quadrant-2 Need to promote
  quadrant-3 Re-evaluate
  quadrant-4 May be improved
  Campaign A: [0.3, 0.6]
  Campaign B: [0.45, 0.23]
  Campaign C: [0.57, 0.69]
  Campaign D: [0.78, 0.34]
  Campaign E: [0.40, 0.34]
  Campaign F: [0.35, 0.78]`,
}

/** The kinds export writes back (and the round trip covers). */
export const ROUND_TRIP_KINDS = ['class', 'state', 'er']
