// The presentations Slatebox built for the site (the Presentations page's six, then the decks the other pages play),
// as library items (server/library/showcase.mjs).
// Written by the site's scripts/make-present-decks.mjs (--app): change them there, not here.
export const showcasePresentations = [
 {
  "slug": "launch-war-room",
  "title": "Launch day war room",
  "summary": "A launch, live: the countdown, the signals, the owners and the risks, in Neon. An example built by Slatebox.",
  "slate": {
   "options": {
    "name": "Launch day war room",
    "containerStyle": {
     "backgroundColor": "#f3f1e4"
    }
   },
   "nodes": [
    {
     "options": {
      "id": "launch",
      "text": "Launch day:\nversion 2 goes live",
      "xPos": 0,
      "yPos": 205,
      "width": 300,
      "height": 160,
      "backgroundColor": "#f2d27c",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 30,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "launch-countdown",
        "parentId": "launch",
        "childId": "countdown"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "launch-signals",
        "parentId": "launch",
        "childId": "signals"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "launch-owners",
        "parentId": "launch",
        "childId": "owners"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "launch-risks",
        "parentId": "launch",
        "childId": "risks"
       }
      ]
     }
    },
    {
     "options": {
      "id": "countdown",
      "text": "The countdown",
      "xPos": 480,
      "yPos": 0,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "countdown-golive",
        "parentId": "countdown",
        "childId": "golive"
       }
      ]
     }
    },
    {
     "options": {
      "id": "golive",
      "text": "09:00\nGo live",
      "xPos": 800,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "golive-announce",
        "parentId": "golive",
        "childId": "announce"
       }
      ]
     }
    },
    {
     "options": {
      "id": "announce",
      "text": "09:15\nPost the announcement",
      "xPos": 1120,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "announce-firstcall",
        "parentId": "announce",
        "childId": "firstcall"
       }
      ]
     }
    },
    {
     "options": {
      "id": "firstcall",
      "text": "10:00\nFirst customer call",
      "xPos": 1440,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "signals",
      "text": "The signals",
      "xPos": 480,
      "yPos": 150,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "signals-signups",
        "parentId": "signals",
        "childId": "signups"
       }
      ]
     }
    },
    {
     "options": {
      "id": "signups",
      "text": "4,812 sign-ups\nin 24 hours",
      "xPos": 800,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "signups-errors",
        "parentId": "signups",
        "childId": "errors"
       }
      ]
     }
    },
    {
     "options": {
      "id": "errors",
      "text": "Error rate\n0.4%",
      "xPos": 1120,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "errors-replies",
        "parentId": "errors",
        "childId": "replies"
       }
      ]
     }
    },
    {
     "options": {
      "id": "replies",
      "text": "Support replies\nunder 2 hours",
      "xPos": 1440,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "owners",
      "text": "Who owns what",
      "xPos": 480,
      "yPos": 300,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "owners-release",
        "parentId": "owners",
        "childId": "release"
       }
      ]
     }
    },
    {
     "options": {
      "id": "release",
      "text": "Mara:\nthe release",
      "xPos": 800,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "release-oncall",
        "parentId": "release",
        "childId": "oncall"
       }
      ]
     }
    },
    {
     "options": {
      "id": "oncall",
      "text": "Dev:\non call",
      "xPos": 1120,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "oncall-support",
        "parentId": "oncall",
        "childId": "support"
       }
      ]
     }
    },
    {
     "options": {
      "id": "support",
      "text": "Ines:\nsupport",
      "xPos": 1440,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "risks",
      "text": "What could break",
      "xPos": 480,
      "yPos": 450,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "risks-load",
        "parentId": "risks",
        "childId": "load"
       }
      ]
     }
    },
    {
     "options": {
      "id": "load",
      "text": "Checkout\nunder load",
      "xPos": 800,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "load-imports",
        "parentId": "load",
        "childId": "imports"
       }
      ]
     }
    },
    {
     "options": {
      "id": "imports",
      "text": "Large file\nimports",
      "xPos": 1120,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    }
   ]
  },
  "look": {
   "style": "neon",
   "direction": {
    "title": "Launch day war room",
    "kicker": "Version 2 · live",
    "subtitle": "One slate the whole team watches from 09:00.",
    "steps": [
     {
      "layout": "overview",
      "nodeIds": [
       "launch",
       "countdown",
       "signals",
       "owners",
       "risks"
      ],
      "kicker": "T minus 0",
      "caption": "Everything we watch today is on one slate."
     },
     {
      "layout": "trace",
      "nodeIds": [
       "countdown",
       "golive",
       "announce",
       "firstcall"
      ],
      "headline": "Live at 09:00",
      "kicker": "The countdown",
      "caption": "Live at nine, the post at quarter past, a customer by ten."
     },
     {
      "layout": "bigNumber",
      "nodeIds": [
       "signals",
       "signups"
      ],
      "number": "4,812",
      "numberLabel": "sign-ups in the first 24 hours",
      "kicker": "The signal",
      "caption": "The number the whole room is watching."
     },
     {
      "layout": "group",
      "nodeIds": [
       "signals",
       "errors",
       "replies"
      ],
      "headline": "Still healthy",
      "kicker": "Still healthy",
      "caption": "Errors stay low and support keeps up."
     },
     {
      "layout": "treeBuild",
      "nodeIds": [
       "owners",
       "release",
       "oncall",
       "support"
      ],
      "headline": "Who owns what",
      "kicker": "Owners",
      "caption": "One name on every part of the day."
     },
     {
      "layout": "hero",
      "nodeIds": [
       "risks",
       "load",
       "imports"
      ],
      "headline": "What could break",
      "kicker": "Eyes open",
      "caption": "Two things could still break. Both have an owner."
     }
    ],
    "closing": "Every number here is a note the team updates.",
    "cta": "Open the war room"
   }
  }
 },
 {
  "slug": "checkout-postmortem",
  "title": "The 41-minute checkout outage",
  "summary": "An incident review that replays the timeline minute by minute, in Blueprint. An example built by Slatebox.",
  "slate": {
   "options": {
    "name": "The 41-minute checkout outage",
    "containerStyle": {
     "backgroundColor": "#f3f1e4"
    }
   },
   "nodes": [
    {
     "options": {
      "id": "outage",
      "text": "Checkout outage,\n14 March",
      "xPos": 0,
      "yPos": 205,
      "width": 300,
      "height": 160,
      "backgroundColor": "#f2d27c",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 30,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "outage-timeline",
        "parentId": "outage",
        "childId": "timeline"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "outage-cause",
        "parentId": "outage",
        "childId": "cause"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "outage-held",
        "parentId": "outage",
        "childId": "held"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "outage-changes",
        "parentId": "outage",
        "childId": "changes"
       }
      ]
     }
    },
    {
     "options": {
      "id": "timeline",
      "text": "The timeline",
      "xPos": 480,
      "yPos": 0,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "timeline-deploy",
        "parentId": "timeline",
        "childId": "deploy"
       }
      ]
     }
    },
    {
     "options": {
      "id": "deploy",
      "text": "14:02\nDeploy 418 goes out",
      "xPos": 800,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "deploy-spike",
        "parentId": "deploy",
        "childId": "spike"
       }
      ]
     }
    },
    {
     "options": {
      "id": "spike",
      "text": "14:09\nPayment errors spike",
      "xPos": 1120,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "spike-rollback",
        "parentId": "spike",
        "childId": "rollback"
       }
      ]
     }
    },
    {
     "options": {
      "id": "rollback",
      "text": "14:31\nRollback starts",
      "xPos": 1440,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "rollback-recovered",
        "parentId": "rollback",
        "childId": "recovered"
       }
      ]
     }
    },
    {
     "options": {
      "id": "recovered",
      "text": "14:43\nCheckout recovers",
      "xPos": 1760,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "cause",
      "text": "Why it broke",
      "xPos": 480,
      "yPos": 150,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "cause-retry",
        "parentId": "cause",
        "childId": "retry"
       }
      ]
     }
    },
    {
     "options": {
      "id": "retry",
      "text": "A retry loop\ndoubled the load",
      "xPos": 800,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "retry-noalert",
        "parentId": "retry",
        "childId": "noalert"
       }
      ]
     }
    },
    {
     "options": {
      "id": "noalert",
      "text": "No alert on\npayment errors",
      "xPos": 1120,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "held",
      "text": "What held",
      "xPos": 480,
      "yPos": 300,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "held-carts",
        "parentId": "held",
        "childId": "carts"
       }
      ]
     }
    },
    {
     "options": {
      "id": "carts",
      "text": "Every cart\nwas saved",
      "xPos": 800,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "carts-status",
        "parentId": "carts",
        "childId": "status"
       }
      ]
     }
    },
    {
     "options": {
      "id": "status",
      "text": "Status page\nupdated in 6 minutes",
      "xPos": 1120,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "changes",
      "text": "What changes",
      "xPos": 480,
      "yPos": 450,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "changes-alert",
        "parentId": "changes",
        "childId": "alert"
       }
      ]
     }
    },
    {
     "options": {
      "id": "alert",
      "text": "Alert on\npayment errors",
      "xPos": 800,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "alert-canary",
        "parentId": "alert",
        "childId": "canary"
       }
      ]
     }
    },
    {
     "options": {
      "id": "canary",
      "text": "A canary for\nevery deploy",
      "xPos": 1120,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "canary-minutes",
        "parentId": "canary",
        "childId": "minutes"
       }
      ]
     }
    },
    {
     "options": {
      "id": "minutes",
      "text": "41 minutes,\nnever again",
      "xPos": 1440,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    }
   ]
  },
  "look": {
   "style": "blueprint",
   "direction": {
    "title": "The 41-minute checkout outage",
    "kicker": "Incident review · 14 March",
    "subtitle": "What broke, what held and what we change.",
    "steps": [
     {
      "layout": "overview",
      "nodeIds": [
       "outage",
       "timeline",
       "cause",
       "held",
       "changes"
      ],
      "kicker": "Fig. 1",
      "caption": "The whole incident on one sheet."
     },
     {
      "layout": "bigNumber",
      "nodeIds": [
       "changes",
       "minutes"
      ],
      "number": "41",
      "numberLabel": "minutes of failed checkouts",
      "kicker": "Impact",
      "caption": "From the deploy to the last failed payment."
     },
     {
      "layout": "trace",
      "nodeIds": [
       "timeline",
       "deploy",
       "spike",
       "rollback",
       "recovered"
      ],
      "headline": "14:02 to 14:43",
      "kicker": "Replay",
      "caption": "Minute by minute, from the deploy to recovery."
     },
     {
      "layout": "compare",
      "nodeIds": [
       "cause",
       "retry",
       "noalert",
       "held",
       "carts",
       "status"
      ],
      "headlines": [
       "Why it broke",
       "What held"
      ],
      "kicker": "Cause and cover",
      "caption": "A loop doubled the load. The carts survived it."
     },
     {
      "layout": "treeBuild",
      "nodeIds": [
       "changes",
       "alert",
       "canary"
      ],
      "headline": "What changes",
      "kicker": "Actions",
      "caption": "Two changes, each with an owner and a date."
     }
    ],
    "closing": "The timeline stays on the slate for the next review.",
    "cta": "Open the review"
   }
  }
 },
 {
  "slug": "investor-update",
  "title": "Q3 investor update",
  "summary": "A quarterly update with the runway as the headline, in Editorial. An example built by Slatebox.",
  "slate": {
   "options": {
    "name": "Q3 investor update",
    "containerStyle": {
     "backgroundColor": "#f3f1e4"
    }
   },
   "nodes": [
    {
     "options": {
      "id": "quarter",
      "text": "Q3 at a glance",
      "xPos": 0,
      "yPos": 280,
      "width": 300,
      "height": 160,
      "backgroundColor": "#f2d27c",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 30,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "quarter-growth",
        "parentId": "quarter",
        "childId": "growth"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "quarter-runway",
        "parentId": "quarter",
        "childId": "runway"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "quarter-team",
        "parentId": "quarter",
        "childId": "team"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "quarter-voice",
        "parentId": "quarter",
        "childId": "voice"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "quarter-ask",
        "parentId": "quarter",
        "childId": "ask"
       }
      ]
     }
    },
    {
     "options": {
      "id": "growth",
      "text": "Growth",
      "xPos": 480,
      "yPos": 0,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "growth-mrr",
        "parentId": "growth",
        "childId": "mrr"
       }
      ]
     }
    },
    {
     "options": {
      "id": "mrr",
      "text": "Revenue $84k a month,\nup 18%",
      "xPos": 800,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "mrr-teams",
        "parentId": "mrr",
        "childId": "teams"
       }
      ]
     }
    },
    {
     "options": {
      "id": "teams",
      "text": "312 paying teams",
      "xPos": 1120,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "runway",
      "text": "Runway",
      "xPos": 480,
      "yPos": 150,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "runway-months",
        "parentId": "runway",
        "childId": "months"
       }
      ]
     }
    },
    {
     "options": {
      "id": "months",
      "text": "19 months\nof runway",
      "xPos": 800,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "months-burn",
        "parentId": "months",
        "childId": "burn"
       }
      ]
     }
    },
    {
     "options": {
      "id": "burn",
      "text": "Burn $96k\na month",
      "xPos": 1120,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "team",
      "text": "Team",
      "xPos": 480,
      "yPos": 300,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "team-hires",
        "parentId": "team",
        "childId": "hires"
       }
      ]
     }
    },
    {
     "options": {
      "id": "hires",
      "text": "Two engineers\nhired",
      "xPos": 800,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "hires-support",
        "parentId": "hires",
        "childId": "support"
       }
      ]
     }
    },
    {
     "options": {
      "id": "support",
      "text": "Head of support\nstarts in October",
      "xPos": 1120,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "voice",
      "text": "From a pilot team",
      "xPos": 480,
      "yPos": 450,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "voice-quote",
        "parentId": "voice",
        "childId": "quote"
       }
      ]
     }
    },
    {
     "options": {
      "id": "quote",
      "text": "“Three docs retired in a week.”",
      "xPos": 800,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "ask",
      "text": "Our ask",
      "xPos": 480,
      "yPos": 600,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "ask-intros",
        "parentId": "ask",
        "childId": "intros"
       }
      ]
     }
    },
    {
     "options": {
      "id": "intros",
      "text": "Intros to two\ndesign partners",
      "xPos": 800,
      "yPos": 605,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "intros-cfo",
        "parentId": "intros",
        "childId": "cfo"
       }
      ]
     }
    },
    {
     "options": {
      "id": "cfo",
      "text": "A finance lead\none day a month",
      "xPos": 1120,
      "yPos": 605,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    }
   ]
  },
  "look": {
   "style": "editorial",
   "direction": {
    "title": "Q3 investor update",
    "kicker": "The quarterly issue",
    "subtitle": "Growth, runway, the team and one ask.",
    "steps": [
     {
      "layout": "overview",
      "nodeIds": [
       "quarter",
       "growth",
       "runway",
       "team",
       "voice",
       "ask"
      ],
      "kicker": "In this issue",
      "caption": "Five stories from one quarter."
     },
     {
      "layout": "bigNumber",
      "nodeIds": [
       "runway",
       "months",
       "burn"
      ],
      "number": "19",
      "numberLabel": "months of runway",
      "kicker": "The headline",
      "caption": "At today’s burn, with no new money."
     },
     {
      "layout": "split",
      "nodeIds": [
       "growth",
       "mrr",
       "teams"
      ],
      "headline": "Growth",
      "kicker": "Growth",
      "caption": "Up eighteen percent, three hundred and twelve teams."
     },
     {
      "layout": "quote",
      "nodeIds": [
       "voice",
       "quote"
      ],
      "quote": "Three docs retired in a week.",
      "kicker": "In their words",
      "caption": "A pilot team, in week two."
     },
     {
      "layout": "group",
      "nodeIds": [
       "team",
       "hires",
       "support"
      ],
      "headline": "The team",
      "kicker": "The team",
      "caption": "Two engineers in, support lead from October."
     },
     {
      "layout": "hero",
      "nodeIds": [
       "ask",
       "intros",
       "cfo"
      ],
      "headline": "Our ask",
      "kicker": "The ask",
      "caption": "Two introductions and a day a month."
     }
    ],
    "closing": "Reply on the slate: every figure is a note.",
    "cta": "Open the update"
   }
  }
 },
 {
  "slug": "trial-research",
  "title": "Why trials stall: 212 answers",
  "summary": "A research readout built from survey piles, in Sketchbook. An example built by Slatebox.",
  "slate": {
   "options": {
    "name": "Why trials stall",
    "containerStyle": {
     "backgroundColor": "#f3f1e4"
    }
   },
   "nodes": [
    {
     "options": {
      "id": "question",
      "text": "Why do trials stall?\n212 answers",
      "xPos": 0,
      "yPos": 205,
      "width": 300,
      "height": 160,
      "backgroundColor": "#f2d27c",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 30,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "question-invite",
        "parentId": "question",
        "childId": "invite"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "question-setup",
        "parentId": "question",
        "childId": "setup"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "question-value",
        "parentId": "question",
        "childId": "value"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "question-next",
        "parentId": "question",
        "childId": "next"
       }
      ]
     }
    },
    {
     "options": {
      "id": "invite",
      "text": "Can’t find\nthe invite",
      "xPos": 480,
      "yPos": 0,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "invite-inviteq",
        "parentId": "invite",
        "childId": "inviteq"
       }
      ]
     }
    },
    {
     "options": {
      "id": "inviteq",
      "text": "“Where do I add my team?”",
      "xPos": 800,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "inviteq-invites",
        "parentId": "inviteq",
        "childId": "invites"
       }
      ]
     }
    },
    {
     "options": {
      "id": "invites",
      "text": "74 answers",
      "xPos": 1120,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "setup",
      "text": "Setup takes\ntoo long",
      "xPos": 480,
      "yPos": 150,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "setup-setupq",
        "parentId": "setup",
        "childId": "setupq"
       }
      ]
     }
    },
    {
     "options": {
      "id": "setupq",
      "text": "“I gave up at the import.”",
      "xPos": 800,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "setupq-setups",
        "parentId": "setupq",
        "childId": "setups"
       }
      ]
     }
    },
    {
     "options": {
      "id": "setups",
      "text": "58 answers",
      "xPos": 1120,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "value",
      "text": "Didn’t see\nthe point yet",
      "xPos": 480,
      "yPos": 300,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "value-valueq",
        "parentId": "value",
        "childId": "valueq"
       }
      ]
     }
    },
    {
     "options": {
      "id": "valueq",
      "text": "“It looked empty without my data.”",
      "xPos": 800,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "valueq-values",
        "parentId": "valueq",
        "childId": "values"
       }
      ]
     }
    },
    {
     "options": {
      "id": "values",
      "text": "41 answers",
      "xPos": 1120,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "next",
      "text": "What we test next",
      "xPos": 480,
      "yPos": 450,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "next-first",
        "parentId": "next",
        "childId": "first"
       }
      ]
     }
    },
    {
     "options": {
      "id": "first",
      "text": "Invite on the\nfirst screen",
      "xPos": 800,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "first-sample",
        "parentId": "first",
        "childId": "sample"
       }
      ]
     }
    },
    {
     "options": {
      "id": "sample",
      "text": "A sample slate\nat sign-up",
      "xPos": 1120,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    }
   ]
  },
  "look": {
   "style": "sketch",
   "direction": {
    "title": "Why trials stall",
    "kicker": "Survey readout",
    "subtitle": "212 answers, sorted into three piles.",
    "steps": [
     {
      "layout": "overview",
      "nodeIds": [
       "question",
       "invite",
       "setup",
       "value",
       "next"
      ],
      "kicker": "The piles",
      "caption": "Every answer, sorted on one slate."
     },
     {
      "layout": "bigNumber",
      "nodeIds": [
       "question"
      ],
      "number": "212",
      "numberLabel": "answers from stalled trials",
      "kicker": "We asked",
      "caption": "Everyone who stopped in the first week."
     },
     {
      "layout": "quote",
      "nodeIds": [
       "invite",
       "inviteq",
       "invites"
      ],
      "quote": "Where do I add my team?",
      "kicker": "Pile one · 74",
      "caption": "The biggest pile: nobody found the invite."
     },
     {
      "layout": "quote",
      "nodeIds": [
       "setup",
       "setupq",
       "setups"
      ],
      "quote": "I gave up at the import.",
      "kicker": "Pile two · 58",
      "caption": "Setup asked for too much, too soon."
     },
     {
      "layout": "hero",
      "nodeIds": [
       "value",
       "valueq",
       "values"
      ],
      "headline": "It looked empty",
      "kicker": "Pile three · 41",
      "caption": "An empty slate hid what it could do."
     },
     {
      "layout": "treeBuild",
      "nodeIds": [
       "next",
       "first",
       "sample"
      ],
      "headline": "What we test next",
      "kicker": "Next",
      "caption": "Two tests, one for each of the big piles."
     }
    ],
    "closing": "Every quote is still on the slate, in its pile.",
    "cta": "Open the piles"
   }
  }
 },
 {
  "slug": "roadmap-bets",
  "title": "2027: three bets",
  "summary": "A travel app’s roadmap told as three bets, in Voyage. An example built by Slatebox.",
  "slate": {
   "options": {
    "name": "2027: three bets",
    "containerStyle": {
     "backgroundColor": "#f3f1e4"
    }
   },
   "nodes": [
    {
     "options": {
      "id": "year",
      "text": "2027 roadmap",
      "xPos": 0,
      "yPos": 205,
      "width": 300,
      "height": 160,
      "backgroundColor": "#f2d27c",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 30,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "year-offline",
        "parentId": "year",
        "childId": "offline"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "year-groups",
        "parentId": "year",
        "childId": "groups"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "year-carbon",
        "parentId": "year",
        "childId": "carbon"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "year-not",
        "parentId": "year",
        "childId": "not"
       }
      ]
     }
    },
    {
     "options": {
      "id": "offline",
      "text": "Bet 1:\nOffline maps",
      "xPos": 480,
      "yPos": 0,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "offline-o1",
        "parentId": "offline",
        "childId": "o1"
       }
      ]
     }
    },
    {
     "options": {
      "id": "o1",
      "text": "Q1: maps that\nwork on a plane",
      "xPos": 800,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "o1-o2",
        "parentId": "o1",
        "childId": "o2"
       }
      ]
     }
    },
    {
     "options": {
      "id": "o2",
      "text": "Q2: routes saved\nfor 30 days",
      "xPos": 1120,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "groups",
      "text": "Bet 2:\nGroup trips",
      "xPos": 480,
      "yPos": 150,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "groups-g1",
        "parentId": "groups",
        "childId": "g1"
       }
      ]
     }
    },
    {
     "options": {
      "id": "g1",
      "text": "Q2: one plan for\nthe whole group",
      "xPos": 800,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "g1-g2",
        "parentId": "g1",
        "childId": "g2"
       }
      ]
     }
    },
    {
     "options": {
      "id": "g2",
      "text": "Q3: split the costs\nin the app",
      "xPos": 1120,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "carbon",
      "text": "Bet 3:\nCarbon receipts",
      "xPos": 480,
      "yPos": 300,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "carbon-c1",
        "parentId": "carbon",
        "childId": "c1"
       }
      ]
     }
    },
    {
     "options": {
      "id": "c1",
      "text": "Q3: the footprint\nof every booking",
      "xPos": 800,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "c1-c2",
        "parentId": "c1",
        "childId": "c2"
       }
      ]
     }
    },
    {
     "options": {
      "id": "c2",
      "text": "Q4: the greener\nroute by default",
      "xPos": 1120,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "not",
      "text": "Not this year",
      "xPos": 480,
      "yPos": 450,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "not-n1",
        "parentId": "not",
        "childId": "n1"
       }
      ]
     }
    },
    {
     "options": {
      "id": "n1",
      "text": "Hotel bookings",
      "xPos": 800,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "n1-n2",
        "parentId": "n1",
        "childId": "n2"
       }
      ]
     }
    },
    {
     "options": {
      "id": "n2",
      "text": "A desktop app",
      "xPos": 1120,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    }
   ]
  },
  "look": {
   "style": "voyage",
   "direction": {
    "title": "2027: three bets",
    "kicker": "Roadmap",
    "subtitle": "Where we fly next year, and what we leave behind.",
    "steps": [
     {
      "layout": "overview",
      "nodeIds": [
       "year",
       "offline",
       "groups",
       "carbon",
       "not"
      ],
      "kicker": "The map",
      "caption": "Three bets and one honest no."
     },
     {
      "layout": "dive",
      "nodeIds": [
       "offline",
       "o1",
       "o2"
      ],
      "kicker": "Bet one",
      "caption": "Maps that keep working at thirty thousand feet.",
      "detail": {
       "label": "30",
       "fine": "Routes stay saved for 30 days without signal.",
       "caption": "The detail that sold it."
      }
     },
     {
      "layout": "treeBuild",
      "nodeIds": [
       "groups",
       "g1",
       "g2"
      ],
      "headline": "Group trips",
      "kicker": "Bet two",
      "caption": "One plan for everyone, costs split in the app."
     },
     {
      "layout": "hero",
      "nodeIds": [
       "carbon",
       "c1",
       "c2"
      ],
      "headline": "Carbon receipts",
      "kicker": "Bet three",
      "caption": "Every booking shows its footprint."
     },
     {
      "layout": "group",
      "nodeIds": [
       "not",
       "n1",
       "n2"
      ],
      "headline": "Not this year",
      "kicker": "Not this year",
      "caption": "Saying no keeps the three bets funded."
     }
    ],
    "closing": "Move a bet and the roadmap moves with it.",
    "cta": "Open the roadmap"
   }
  }
 },
 {
  "slug": "first-month",
  "title": "Your first month",
  "summary": "A new teammate’s first 30 days as a route with stops, in Journey. An example built by Slatebox.",
  "slate": {
   "options": {
    "name": "Your first month",
    "containerStyle": {
     "backgroundColor": "#f3f1e4"
    }
   },
   "nodes": [
    {
     "options": {
      "id": "welcome",
      "text": "Welcome aboard:\nyour first 30 days",
      "xPos": 0,
      "yPos": 205,
      "width": 300,
      "height": 160,
      "backgroundColor": "#f2d27c",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 30,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "welcome-week1",
        "parentId": "welcome",
        "childId": "week1"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "welcome-week2",
        "parentId": "welcome",
        "childId": "week2"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "welcome-week3",
        "parentId": "welcome",
        "childId": "week3"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "welcome-week4",
        "parentId": "welcome",
        "childId": "week4"
       }
      ]
     }
    },
    {
     "options": {
      "id": "week1",
      "text": "Week 1:\nmeet the team",
      "xPos": 480,
      "yPos": 0,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "week1-buddy",
        "parentId": "week1",
        "childId": "buddy"
       }
      ]
     }
    },
    {
     "options": {
      "id": "buddy",
      "text": "Lunch with\nyour buddy",
      "xPos": 800,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "buddy-tour",
        "parentId": "buddy",
        "childId": "tour"
       }
      ]
     }
    },
    {
     "options": {
      "id": "tour",
      "text": "A tour of\nthe product",
      "xPos": 1120,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "week2",
      "text": "Week 2:\nship something small",
      "xPos": 480,
      "yPos": 150,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "week2-fix",
        "parentId": "week2",
        "childId": "fix"
       }
      ]
     }
    },
    {
     "options": {
      "id": "fix",
      "text": "Your first fix,\nreviewed by Dev",
      "xPos": 800,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "fix-demo",
        "parentId": "fix",
        "childId": "demo"
       }
      ]
     }
    },
    {
     "options": {
      "id": "demo",
      "text": "Show it at\nFriday demo",
      "xPos": 1120,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "week3",
      "text": "Week 3:\nsit with customers",
      "xPos": 480,
      "yPos": 300,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "week3-calls",
        "parentId": "week3",
        "childId": "calls"
       }
      ]
     }
    },
    {
     "options": {
      "id": "calls",
      "text": "Join three\ncustomer calls",
      "xPos": 800,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "calls-notes",
        "parentId": "calls",
        "childId": "notes"
       }
      ]
     }
    },
    {
     "options": {
      "id": "notes",
      "text": "Share what\nyou heard",
      "xPos": 1120,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "week4",
      "text": "Week 4:\nown a project",
      "xPos": 480,
      "yPos": 450,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "week4-plan",
        "parentId": "week4",
        "childId": "plan"
       }
      ]
     }
    },
    {
     "options": {
      "id": "plan",
      "text": "Write your\nfirst plan",
      "xPos": 800,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "plan-check",
        "parentId": "plan",
        "childId": "check"
       }
      ]
     }
    },
    {
     "options": {
      "id": "check",
      "text": "30-day check-in\nwith Mara",
      "xPos": 1120,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    }
   ]
  },
  "look": {
   "style": "journey",
   "direction": {
    "title": "Your first month",
    "kicker": "Onboarding",
    "subtitle": "Four weeks, eight stops, one route.",
    "steps": [
     {
      "layout": "overview",
      "nodeIds": [
       "welcome",
       "week1",
       "week2",
       "week3",
       "week4"
      ],
      "kicker": "The route",
      "caption": "Thirty days from hello to your own project."
     },
     {
      "layout": "group",
      "nodeIds": [
       "week1",
       "buddy",
       "tour"
      ],
      "headline": "Meet the team",
      "kicker": "Stop one",
      "caption": "People first: a buddy and a tour."
     },
     {
      "layout": "treeBuild",
      "nodeIds": [
       "week2",
       "fix",
       "demo"
      ],
      "headline": "Ship something small",
      "kicker": "Stop two",
      "caption": "Something small, shipped and shown on Friday."
     },
     {
      "layout": "hero",
      "nodeIds": [
       "week3",
       "calls",
       "notes"
      ],
      "headline": "Sit with customers",
      "kicker": "Stop three",
      "caption": "Hear customers before you build for them."
     },
     {
      "layout": "trace",
      "nodeIds": [
       "week4",
       "plan",
       "check"
      ],
      "headline": "Own a project",
      "kicker": "Stop four",
      "caption": "Your own plan, and a check-in at day thirty."
     }
    ],
    "closing": "Tick a stop off on the slate as you pass it.",
    "cta": "Open the route"
   }
  }
 },
 {
  "slug": "night-shift",
  "title": "What night nurses told us",
  "summary": "Forty interviews with night nurses, sorted into piles and the pilots they led to, in Sketchbook. An example built by Slatebox.",
  "slate": {
   "options": {
    "name": "What night nurses told us",
    "containerStyle": {
     "backgroundColor": "#f3f1e4"
    }
   },
   "nodes": [
    {
     "options": {
      "id": "study",
      "text": "Night-shift handover:\n40 interviews",
      "xPos": 0,
      "yPos": 205,
      "width": 300,
      "height": 160,
      "backgroundColor": "#f2d27c",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 30,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "study-paper",
        "parentId": "study",
        "childId": "paper"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "study-alarms",
        "parentId": "study",
        "childId": "alarms"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "study-long",
        "parentId": "study",
        "childId": "long"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "study-pilot",
        "parentId": "study",
        "childId": "pilot"
       }
      ]
     }
    },
    {
     "options": {
      "id": "paper",
      "text": "Notes live\non paper",
      "xPos": 480,
      "yPos": 0,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "paper-paperq",
        "parentId": "paper",
        "childId": "paperq"
       }
      ]
     }
    },
    {
     "options": {
      "id": "paperq",
      "text": "“I chart at 3 a.m., one-handed.”",
      "xPos": 800,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "paperq-papern",
        "parentId": "paperq",
        "childId": "papern"
       }
      ]
     }
    },
    {
     "options": {
      "id": "papern",
      "text": "27 of 40",
      "xPos": 1120,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "alarms",
      "text": "Alarms drown\nthe signal",
      "xPos": 480,
      "yPos": 150,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "alarms-alarmq",
        "parentId": "alarms",
        "childId": "alarmq"
       }
      ]
     }
    },
    {
     "options": {
      "id": "alarmq",
      "text": "“Half the beeps mean nothing.”",
      "xPos": 800,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "alarmq-alarmn",
        "parentId": "alarmq",
        "childId": "alarmn"
       }
      ]
     }
    },
    {
     "options": {
      "id": "alarmn",
      "text": "31 of 40",
      "xPos": 1120,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "long",
      "text": "Handover\nruns long",
      "xPos": 480,
      "yPos": 300,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "long-longq",
        "parentId": "long",
        "childId": "longq"
       }
      ]
     }
    },
    {
     "options": {
      "id": "longq",
      "text": "“Day shift waits on us.”",
      "xPos": 800,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "longq-longn",
        "parentId": "longq",
        "childId": "longn"
       }
      ]
     }
    },
    {
     "options": {
      "id": "longn",
      "text": "22 minutes\non average",
      "xPos": 1120,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "pilot",
      "text": "What we pilot",
      "xPos": 480,
      "yPos": 450,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "pilot-voice",
        "parentId": "pilot",
        "childId": "voice"
       }
      ]
     }
    },
    {
     "options": {
      "id": "voice",
      "text": "Voice notes at\nthe bedside",
      "xPos": 800,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "voice-quiet",
        "parentId": "voice",
        "childId": "quiet"
       }
      ]
     }
    },
    {
     "options": {
      "id": "quiet",
      "text": "Quiet hours for\nlow alarms",
      "xPos": 1120,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    }
   ]
  },
  "look": {
   "style": "sketch",
   "direction": {
    "title": "What night nurses told us",
    "kicker": "Ward research",
    "subtitle": "40 interviews about the 7am handover.",
    "steps": [
     {
      "layout": "overview",
      "nodeIds": [
       "study",
       "paper",
       "paperq",
       "papern",
       "alarms",
       "alarmq",
       "alarmn",
       "long",
       "longq",
       "longn",
       "pilot",
       "voice",
       "quiet"
      ],
      "kicker": "The whole page",
      "caption": "Forty interviews in four piles."
     },
     {
      "layout": "quote",
      "nodeIds": [
       "paper",
       "paperq",
       "papern"
      ],
      "quote": "I chart at 3 a.m., one-handed.",
      "kicker": "Pile one · 27",
      "caption": "Most notes still start on paper."
     },
     {
      "layout": "bigNumber",
      "nodeIds": [
       "alarms",
       "alarmn"
      ],
      "number": "31",
      "numberLabel": "of 40 said alarms drown the signal",
      "kicker": "Pile two",
      "caption": "The loudest pile, literally."
     },
     {
      "layout": "quote",
      "nodeIds": [
       "long",
       "longq",
       "longn"
      ],
      "quote": "Day shift waits on us.",
      "kicker": "Pile three",
      "caption": "Twenty-two minutes, every morning."
     },
     {
      "layout": "treeBuild",
      "nodeIds": [
       "pilot",
       "voice",
       "quiet"
      ],
      "headline": "What we pilot",
      "kicker": "Next",
      "caption": "Two pilots on Ward 6 from June."
     }
    ],
    "closing": "Every quote stays on the slate, in its pile.",
    "cta": "Open the piles"
   }
  }
 },
 {
  "slug": "trail-crew",
  "title": "Trail crew season",
  "summary": "A volunteer trail crew’s season: six weeks, four camps, one trail, in Journey. An example built by Slatebox.",
  "slate": {
   "options": {
    "name": "Trail crew season",
    "containerStyle": {
     "backgroundColor": "#f3f1e4"
    }
   },
   "nodes": [
    {
     "options": {
      "id": "season",
      "text": "Trail crew:\nsix weeks, four camps",
      "xPos": 0,
      "yPos": 205,
      "width": 300,
      "height": 160,
      "backgroundColor": "#f2d27c",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 30,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "season-camp1",
        "parentId": "season",
        "childId": "camp1"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "season-camp2",
        "parentId": "season",
        "childId": "camp2"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "season-camp3",
        "parentId": "season",
        "childId": "camp3"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "season-camp4",
        "parentId": "season",
        "childId": "camp4"
       }
      ]
     }
    },
    {
     "options": {
      "id": "camp1",
      "text": "Camp 1:\nRidge Creek",
      "xPos": 480,
      "yPos": 0,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "camp1-tools",
        "parentId": "camp1",
        "childId": "tools"
       }
      ]
     }
    },
    {
     "options": {
      "id": "tools",
      "text": "Learn the tools",
      "xPos": 800,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "tools-deadfall",
        "parentId": "tools",
        "childId": "deadfall"
       }
      ]
     }
    },
    {
     "options": {
      "id": "deadfall",
      "text": "Clear 3 miles\nof deadfall",
      "xPos": 1120,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "camp2",
      "text": "Camp 2:\nSwitchback Hill",
      "xPos": 480,
      "yPos": 150,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "camp2-steps",
        "parentId": "camp2",
        "childId": "steps"
       }
      ]
     }
    },
    {
     "options": {
      "id": "steps",
      "text": "Rebuild 40\nstone steps",
      "xPos": 800,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "steps-meadow",
        "parentId": "steps",
        "childId": "meadow"
       }
      ]
     }
    },
    {
     "options": {
      "id": "meadow",
      "text": "Drain the\nwet meadow",
      "xPos": 1120,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "camp3",
      "text": "Camp 3:\nLake Basin",
      "xPos": 480,
      "yPos": 300,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "camp3-bridge",
        "parentId": "camp3",
        "childId": "bridge"
       }
      ]
     }
    },
    {
     "options": {
      "id": "bridge",
      "text": "Bridge the\noutlet stream",
      "xPos": 800,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "bridge-trace",
        "parentId": "bridge",
        "childId": "trace"
       }
      ]
     }
    },
    {
     "options": {
      "id": "trace",
      "text": "Leave-no-trace\ncheck",
      "xPos": 1120,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "camp4",
      "text": "Camp 4:\nSummit Hut",
      "xPos": 480,
      "yPos": 450,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "camp4-restock",
        "parentId": "camp4",
        "childId": "restock"
       }
      ]
     }
    },
    {
     "options": {
      "id": "restock",
      "text": "Restock\nthe hut",
      "xPos": 800,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "restock-fire",
        "parentId": "restock",
        "childId": "fire"
       }
      ]
     }
    },
    {
     "options": {
      "id": "fire",
      "text": "Last-night\ncampfire",
      "xPos": 1120,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    }
   ]
  },
  "look": {
   "style": "journey",
   "direction": {
    "title": "Trail crew season",
    "kicker": "Volunteer handbook",
    "subtitle": "Six weeks, four camps, one trail.",
    "steps": [
     {
      "layout": "overview",
      "nodeIds": [
       "season",
       "camp1",
       "tools",
       "deadfall",
       "camp2",
       "steps",
       "meadow",
       "camp3",
       "bridge",
       "trace",
       "camp4",
       "restock",
       "fire"
      ],
      "kicker": "The route",
      "caption": "Four camps along one trail."
     },
     {
      "layout": "hero",
      "nodeIds": [
       "camp1",
       "tools",
       "deadfall"
      ],
      "headline": "Ridge Creek",
      "kicker": "Camp one",
      "caption": "Tools first, then three miles of deadfall."
     },
     {
      "layout": "group",
      "nodeIds": [
       "camp2",
       "steps",
       "meadow"
      ],
      "headline": "Switchback Hill",
      "kicker": "Camp two",
      "caption": "Forty stone steps and a dry meadow."
     },
     {
      "layout": "hero",
      "nodeIds": [
       "camp3",
       "bridge",
       "trace"
      ],
      "headline": "Lake Basin",
      "kicker": "Camp three",
      "caption": "A bridge over the outlet stream."
     },
     {
      "layout": "group",
      "nodeIds": [
       "camp4",
       "restock",
       "fire"
      ],
      "headline": "Summit Hut",
      "kicker": "Camp four",
      "caption": "Restock the hut, then the last campfire."
     }
    ],
    "closing": "Tick off a camp on the slate as you pass it.",
    "cta": "Open the route"
   }
  }
 },
 {
  "slug": "self-host",
  "title": "Your own Slatebox",
  "summary": "Your own Slatebox: one command, one container, on your own server, in Neon. An example built by Slatebox.",
  "slate": {
   "options": {
    "name": "Your own Slatebox",
    "containerStyle": {
     "backgroundColor": "#f3f1e4"
    }
   },
   "nodes": [
    {
     "options": {
      "id": "own",
      "text": "Your own\nSlatebox",
      "xPos": 0,
      "yPos": 355,
      "width": 300,
      "height": 160,
      "backgroundColor": "#f2d27c",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 30,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "own-install",
        "parentId": "own",
        "childId": "install"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "own-address",
        "parentId": "own",
        "childId": "address"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "own-route",
        "parentId": "own",
        "childId": "route"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "own-container",
        "parentId": "own",
        "childId": "container"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "own-team",
        "parentId": "own",
        "childId": "team"
       },
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "own-care",
        "parentId": "own",
        "childId": "care"
       }
      ]
     }
    },
    {
     "options": {
      "id": "install",
      "text": "1 command",
      "xPos": 640,
      "yPos": 0,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "install-docker",
        "parentId": "install",
        "childId": "docker"
       }
      ]
     }
    },
    {
     "options": {
      "id": "docker",
      "text": "Docker ✓",
      "xPos": 960,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "docker-cpu",
        "parentId": "docker",
        "childId": "cpu"
       }
      ]
     }
    },
    {
     "options": {
      "id": "cpu",
      "text": "Processor ✓",
      "xPos": 1280,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "cpu-node",
        "parentId": "cpu",
        "childId": "node"
       }
      ]
     }
    },
    {
     "options": {
      "id": "node",
      "text": "Node 22 ✓",
      "xPos": 1600,
      "yPos": 5,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "address",
      "text": "Your address",
      "xPos": 640,
      "yPos": 150,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "address-acme",
        "parentId": "address",
        "childId": "acme"
       }
      ]
     }
    },
    {
     "options": {
      "id": "acme",
      "text": "Name it\nacme",
      "xPos": 960,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "acme-code",
        "parentId": "acme",
        "childId": "code"
       }
      ]
     }
    },
    {
     "options": {
      "id": "code",
      "text": "Approve a\nshort code",
      "xPos": 1280,
      "yPos": 155,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "route",
      "text": "Your browser",
      "xPos": 640,
      "yPos": 300,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "route-url",
        "parentId": "route",
        "childId": "url"
       }
      ]
     }
    },
    {
     "options": {
      "id": "url",
      "text": "Team\naddress",
      "xPos": 960,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "url-tunnel",
        "parentId": "url",
        "childId": "tunnel"
       }
      ]
     }
    },
    {
     "options": {
      "id": "tunnel",
      "text": "Secure tunnel",
      "xPos": 1280,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "tunnel-box",
        "parentId": "tunnel",
        "childId": "box"
       }
      ]
     }
    },
    {
     "options": {
      "id": "box",
      "text": "Your server",
      "xPos": 1600,
      "yPos": 305,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "container",
      "text": "One container",
      "xPos": 640,
      "yPos": 450,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "container-app",
        "parentId": "container",
        "childId": "app"
       }
      ]
     }
    },
    {
     "options": {
      "id": "app",
      "text": "The app",
      "xPos": 960,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "app-live",
        "parentId": "app",
        "childId": "live"
       }
      ]
     }
    },
    {
     "options": {
      "id": "live",
      "text": "Live editing",
      "xPos": 1280,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "live-db",
        "parentId": "live",
        "childId": "db"
       }
      ]
     }
    },
    {
     "options": {
      "id": "db",
      "text": "The database",
      "xPos": 1600,
      "yPos": 455,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "team",
      "text": "Your team",
      "xPos": 640,
      "yPos": 600,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "team-said",
        "parentId": "team",
        "childId": "said"
       }
      ]
     }
    },
    {
     "options": {
      "id": "said",
      "text": "“I saw Ines move it the same second.”",
      "xPos": 960,
      "yPos": 605,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    },
    {
     "options": {
      "id": "care",
      "text": "Looks after itself",
      "xPos": 640,
      "yPos": 750,
      "width": 250,
      "height": 110,
      "backgroundColor": "#cfe3d6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 24,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "care-keep",
        "parentId": "care",
        "childId": "keep"
       }
      ]
     }
    },
    {
     "options": {
      "id": "keep",
      "text": "14 backups\nkept",
      "xPos": 960,
      "yPos": 755,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "keep-backup",
        "parentId": "keep",
        "childId": "backup"
       }
      ]
     }
    },
    {
     "options": {
      "id": "backup",
      "text": "A backup\nevery night",
      "xPos": 1280,
      "yPos": 755,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": [
       {
        "lineType": "straight",
        "lineColor": "#5d6b64",
        "lineWidth": 3,
        "showChildArrow": true,
        "id": "backup-rollback",
        "parentId": "backup",
        "childId": "rollback"
       }
      ]
     }
    },
    {
     "options": {
      "id": "rollback",
      "text": "Rolls back\non failure",
      "xPos": 1600,
      "yPos": 755,
      "width": 260,
      "height": 100,
      "backgroundColor": "#eef0e6",
      "foregroundColor": "#22302a",
      "borderColor": "#7d8a82",
      "fontFamily": "Arial, sans-serif",
      "fontSize": 20,
      "textXAlign": "center",
      "shapeHint": "roundedRectangle",
      "borderWidth": 1
     },
     "relationships": {
      "associations": []
     }
    }
   ]
  },
  "look": {
   "style": "neon",
   "direction": {
    "title": "Your own Slatebox",
    "kicker": "Self-host · 100% free",
    "subtitle": "One command. Your servers. Your team, live.",
    "steps": [
     {
      "layout": "overview",
      "nodeIds": [
       "own",
       "install",
       "address",
       "route",
       "container",
       "team",
       "care"
      ],
      "kicker": "The whole setup",
      "caption": "From one command to your team, live."
     },
     {
      "layout": "bigNumber",
      "nodeIds": [
       "install"
      ],
      "number": "1",
      "numberLabel": "command: npx slatebox install",
      "kicker": "Install",
      "caption": "Type one line. Nothing else to set up."
     },
     {
      "layout": "treeBuild",
      "nodeIds": [
       "install",
       "docker",
       "cpu",
       "node"
      ],
      "headline": "It checks first",
      "kicker": "Before it starts",
      "caption": "Your machine is checked before anything changes."
     },
     {
      "layout": "hero",
      "nodeIds": [
       "address",
       "acme",
       "code"
      ],
      "headline": "Yours, with HTTPS",
      "kicker": "Your address",
      "caption": "Pick a name, approve a code in your browser."
     },
     {
      "layout": "treeBuild",
      "nodeIds": [
       "route",
       "url",
       "tunnel",
       "box"
      ],
      "headline": "No DNS. No ports.",
      "kicker": "A secure tunnel",
      "caption": "The tunnel opens from inside. Nothing opens on your router."
     },
     {
      "layout": "group",
      "nodeIds": [
       "container",
       "app",
       "live",
       "db"
      ],
      "headline": "One container",
      "kicker": "What runs",
      "caption": "The app, live editing and the database, together."
     },
     {
      "layout": "quote",
      "nodeIds": [
       "team",
       "said"
      ],
      "quote": "I saw Ines move it the same second.",
      "kicker": "Your team joins",
      "caption": "Tomas opens the same address from anywhere."
     },
     {
      "layout": "bigNumber",
      "nodeIds": [
       "care",
       "keep",
       "backup",
       "rollback"
      ],
      "number": "14",
      "numberLabel": "nightly backups kept, always",
      "kicker": "Looks after itself",
      "caption": "A new version backs up first and rolls back on failure."
     }
    ],
    "closing": "100% free. MIT licensed. Yours to run.",
    "cta": "npx slatebox install"
   }
  }
 }
]
