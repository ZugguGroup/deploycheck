# DeployCheck MCP

DeployCheck is an AI-powered SRE (Site Reliability Engineer) agent packaged as an [MCP (Model Context Protocol)](https://modelcontextprotocol.io/) server. It plugs directly into your IDE (like Cursor or Claude Desktop) and acts as an autonomous infrastructure assistant.

## Features
- **Zero-Dashboard Teleportation:** Queries live environment metrics (CPU, RAM, Logs) directly into your IDE chat.
- **"Why" Engine:** Cross-references deployment crash logs with your local git history to explain exact failures.
- **Drift Reconciliation:** Detects environment drifts and generates auto-fix patches (with strict Human-In-The-Loop safety guardrails).
- **Compliance Scans:** Audits codebase against DORA and TIBER-EU policies before deployment.

## How to Install and Run

### Option 1: Via Docker (Recommended)
You can run this instantly using Docker. Add the following configuration to your IDE's MCP settings (e.g., `claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "DeployCheck": {
      "command": "docker",
      "args": [
        "run",
        "-i",
        "--rm",
        "-e",
        "DEPLOYCHECK_API_KEY=your_optional_api_key_here",
        "-v",
        "${workspaceFolder}:/project",
        "deployaai/deploycheck"
      ]
    }
  }
}
```

### Option 2: Via NPX
If you have Node.js installed, you can use `npx` to run it directly:

```json
{
  "mcpServers": {
    "DeployCheck": {
      "command": "npx",
      "args": [
        "-y",
        "deploycheck-mcp"
      ],
      "env": {
        "DEPLOYCHECK_API_KEY": "your_optional_api_key_here"
      }
    }
  }
}
```

## Developer Notes

### Publishing to NPM
1. Login to NPM: `npm login`
2. Navigate to the `mcp-server` directory: `cd mcp-server`
3. Publish: `npm publish --access public`

### Publishing to Docker Hub
1. Login to Docker: `docker login`
2. Build the image: `docker build -t yourusername/deploycheck-mcp .`
3. Push to Docker Hub: `docker push yourusername/deploycheck-mcp`
