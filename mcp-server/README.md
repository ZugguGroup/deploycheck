# DeployCheck MCP

DeployCheck is an AI-powered SRE (Site Reliability Engineer) agent packaged as an [MCP (Model Context Protocol)](https://modelcontextprotocol.io/) server. It plugs directly into your IDE (like Cursor or Claude Desktop) and acts as an autonomous infrastructure assistant.

## Features
- **Zero-Dashboard Teleportation:** Queries live environment metrics (CPU, RAM, Logs) directly into your IDE chat.
- **"Why" Engine:** Cross-references deployment crash logs with your local git history to explain exact failures.
- **Drift Reconciliation:** Detects environment drifts and generates auto-fix patches (with strict Human-In-The-Loop safety guardrails).
- **Compliance Scans:** Audits codebase against DORA and TIBER-EU policies before deployment.

## How to Install and Run

### Via NPX
If you have Node.js installed, you can use `npx` to run it directly:

```json
{
  "mcpServers": {
    "DeployCheck": {
      "command": "npx",
      "args": [
        "-y",
        "@deploycheck/deploycheck-mcp"
      ],
      "env": {
        "DEPLOYCHECK_API_KEY": "your_optional_api_key_here"
      }
    }
  }
}
```

### Via Global Install
You can also install the CLI globally:

```bash
npm install -g @deploycheck/deploycheck-mcp
```

Then configure your IDE to use the global command:

```json
{
  "mcpServers": {
    "DeployCheck": {
      "command": "deploycheck-mcp",
      "args": [],
      "env": {
        "DEPLOYCHECK_API_KEY": "your_optional_api_key_here"
      }
    }
  }
}
```
