# Packages

The command line tools, the MCP server and the automation nodes that work with Slatebox, each in a folder of its own.

| Folder | What it is |
| --- | --- |
| [`slatebox`](slatebox) | `npx slatebox`: installs and runs your own Slatebox, and runs agent scripts against any Slatebox |
| [`slatebox-mcp`](slatebox-mcp) | The MCP server and command line client for agents |
| [`create-slatebox`](create-slatebox) | `npm create slatebox`: the same as `npx slatebox install` |
| [`n8n-nodes-slatebox`](n8n-nodes-slatebox) | The n8n nodes: slates, notes, board rows and presentations in a workflow |
| [`make-slatebox`](make-slatebox) | The source of the app for Make (make.com), not published yet |

The app itself is in [`web/app`](../web/app), and the canvas engine has a repository of its own: [slateboxjs](https://github.com/slatebox/slateboxjs).
