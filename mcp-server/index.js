#!/usr/bin/env node
const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { ListToolsRequestSchema, CallToolRequestSchema } = require("@modelcontextprotocol/sdk/types.js");

const { handleAudit } = require("./tools/auditTool.js");
const { handleDeploy } = require("./tools/deployTool.js");
const { handleRollback } = require("./tools/rollbackTool.js");
const { handleReconcile } = require("./tools/reconcileTool.js");
const { handleExplain } = require("./tools/explainTool.js");
const { handleTeleport } = require("./tools/teleportTool.js");
const { handleCompliance } = require("./tools/complianceTool.js");

// Initialize server instance
const server = new Server(
  {
    name: "deploycheck-mcp",
    version: "0.1.0"
  },
  {
    capabilities: {
      tools: {}
    }
  }
);

// Define available tools
const tools = [
  {
    name: "audit_and_fix_codebase",
    description: "Scans repository using AST analysis and returns a structured issue report with potential auto-fixes.",
    inputSchema: {
      type: "object",
      properties: {
        repo_path: {
          type: "string",
          description: "Absolute path to the repository directory to be audited."
        }
      },
      required: ["repo_path"]
    }
  },
  {
    name: "trigger_deploy",
    description: "Triggers a deployment for the repository on the specified platform.",
    inputSchema: {
      type: "object",
      properties: {
        repo_path: {
          type: "string",
          description: "Absolute path to the repository directory."
        },
        platform: {
          type: "string",
          enum: ["vercel", "railway", "render", "netlify", "dokploy"],
          description: "Target deployment platform."
        }
      },
      required: ["repo_path", "platform"]
    }
  },
  {
    name: "rollback_to_stable",
    description: "Rolls back the deployment of a project to its last known stable state.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: {
          type: "string",
          description: "Unique identifier for the project."
        }
      },
      required: ["project_id"]
    }
  },
  {
    name: "reconcile_environment_drift",
    description: "Audits configuration drifts (like container memory limits) and returns auto-reconciliation diffs and patches.",
    inputSchema: {
      type: "object",
      properties: {
        repo_path: {
          type: "string",
          description: "Absolute path to the repository directory to audit configuration drifts."
        }
      },
      required: ["repo_path"]
    }
  },
  {
    name: "explain_deploy_failure",
    description: "Ingests raw container crash/build logs, correlates them with git code history, and generates plain-English explanations.",
    inputSchema: {
      type: "object",
      properties: {
        repo_path: {
          type: "string",
          description: "Absolute path to the repository directory."
        },
        logs: {
          type: "string",
          description: "Raw string content of the deployment build or runtime error logs."
        }
      },
      required: ["repo_path", "logs"]
    }
  },
  {
    name: "query_live_environment",
    description: "Queries the status, logs, or metrics of the active running infrastructure services.",
    inputSchema: {
      type: "object",
      properties: {
        repo_path: {
          type: "string",
          description: "Absolute path to the repository directory."
        },
        query_type: {
          type: "string",
          enum: ["status", "logs", "metrics"],
          description: "The type of infrastructure query to execute."
        },
        service_name: {
          type: "string",
          description: "Optional microservice name target."
        },
        limit: {
          type: "number",
          description: "Optional log line limit (default: 10)."
        }
      },
      required: ["repo_path", "query_type"]
    }
  },
  {
    name: "preflight_compliance_audit",
    description: "Audits codebase changes against DORA release quality and TIBER-EU/DORA security compliance policies.",
    inputSchema: {
      type: "object",
      properties: {
        repo_path: {
          type: "string",
          description: "Absolute path to the repository directory to be audited."
        }
      },
      required: ["repo_path"]
    }
  }
];

// Register list tools handler
server.setRequestHandler(ListToolsRequestSchema, async () => {
  console.error("[DeployCheck MCP] Listing tools requested");
  return {
    tools: tools
  };
});

// Register call tool handler
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  console.error(`[DeployCheck MCP] Calling tool: ${name} with args:`, args);

  try {
    switch (name) {
      case "audit_and_fix_codebase": {
        const result = await handleAudit(args.repo_path);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2)
            }
          ]
        };
      }
      case "trigger_deploy": {
        const result = await handleDeploy(args.repo_path, args.platform);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2)
            }
          ]
        };
      }
      case "rollback_to_stable": {
        const result = await handleRollback(args.project_id);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2)
            }
          ]
        };
      }
      case "reconcile_environment_drift": {
        const result = await handleReconcile(args.repo_path);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2)
            }
          ]
        };
      }
      case "explain_deploy_failure": {
        const result = await handleExplain(args.repo_path, args.logs);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2)
            }
          ]
        };
      }
      case "query_live_environment": {
        const result = await handleTeleport(args.repo_path, args.query_type, args.service_name, args.limit);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2)
            }
          ]
        };
      }
      case "preflight_compliance_audit": {
        const result = await handleCompliance(args.repo_path);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2)
            }
          ]
        };
      }
      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    console.error(`[DeployCheck MCP] Error executing tool ${name}:`, error);
    return {
      content: [
        {
          type: "text",
          text: `Error: ${error.message}`
        }
      ],
      isError: true
    };
  }
});

// Start server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[DeployCheck MCP] Server running on stdio transport");
}

main().catch((err) => {
  console.error("[DeployCheck MCP] Fatal error in main:", err);
  process.exit(1);
});
