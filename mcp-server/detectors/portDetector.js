const { parseJS, walkAST, findStringLiterals } = require("./astEngine.js");
const { parsePython } = require("./pythonAstEngine.js");

/**
 * Extracts hardcoded port numbers passed directly to Node.js server listen calls.
 */
function extractJSHardcodedPorts(content, filename) {
  const ports = [];
  const ast = parseJS(content, filename);
  if (!ast) return ports;

  walkAST(ast, {
    CallExpression(node) {
      if (node.callee.type === "MemberExpression" && !node.callee.computed) {
        if (node.callee.property.type === "Identifier" && node.callee.property.name === "listen") {
          if (node.arguments.length > 0) {
            const firstArg = node.arguments[0];
            // If port is a raw literal number
            if (firstArg.type === "Literal" && typeof firstArg.value === "number") {
              ports.push({
                port: firstArg.value,
                line: node.loc ? node.loc.start.line : 1,
                snippet: content.split("\n")[node.loc ? node.loc.start.line - 1 : 0] || ""
              });
            }
          }
        }
      }
    }
  });

  return ports;
}

/**
 * Extracts environment variables used in JavaScript or TypeScript files.
 */
function walkASTAndGetEnvVars(ast) {
  const vars = [];
  walkAST(ast, {
    MemberExpression(node) {
      const obj = node.object;
      if (obj.type === "MemberExpression" && !obj.computed) {
        if (obj.object.type === "Identifier" && obj.object.name === "process") {
          if (obj.property.type === "Identifier" && obj.property.name === "env") {
            if (!node.computed && node.property.type === "Identifier") {
              vars.push(node.property.name);
            } else if (node.computed && node.property.type === "Literal" && typeof node.property.value === "string") {
              vars.push(node.property.value);
            }
          }
        }
      }
    }
  });
  return vars;
}

/**
 * Audits network bind settings and localhost URLs.
 *
 * @param {string} rootDir - Repository root path.
 * @param {object[]} files - Array of scanned file structures.
 * @param {object} stackInfo - Tech stack information.
 * @returns {object[]} Array of Issue objects.
 */
function detectPortIssues(rootDir, files, stackInfo) {
  const issues = [];
  let hasPortEnv = false;

  // 1. Check for HARDCODED_LOCALHOST URLs and extract hardcoded ports
  for (const file of files) {
    const ext = file.extension;

    if (ext === ".js" || ext === ".jsx" || ext === ".ts" || ext === ".tsx") {
      const ast = parseJS(file.content, file.relativePath);
      if (ast) {
        // String literal check
        const strings = findStringLiterals(ast);
        for (const s of strings) {
          const val = s.value;
          if (val.includes("localhost") || val.includes("127.0.0.1")) {
            // Confirm it represents a web URL/protocol format
            if (
              val.startsWith("http://") ||
              val.startsWith("https://") ||
              val.startsWith("ws://") ||
              val.startsWith("wss://") ||
              /^[a-zA-Z0-9_-]+:\/\//.test(val)
            ) {
              issues.push({
                type: "HARDCODED_LOCALHOST",
                severity: "critical",
                detector: "portDetector",
                file: file.relativePath,
                line: s.line,
                message: `Hardcoded localhost URL found: '${val}'.`,
                snippet: file.content.split("\n")[s.line - 1]?.trim() || val,
                autoFixable: false,
                suggestedFix: "Use an environment variable (e.g. process.env.NEXT_PUBLIC_API_URL) instead of localhost."
              });
            }
          }
        }

        // Env vars check
        const envVars = walkASTAndGetEnvVars(ast);
        if (envVars.includes("PORT")) {
          hasPortEnv = true;
        }
      }

      // Hardcoded port check in Node
      const hardcodedPorts = extractJSHardcodedPorts(file.content, file.relativePath);
      for (const hp of hardcodedPorts) {
        issues.push({
          type: "HARDCODED_PORT",
          severity: "warning",
          detector: "portDetector",
          file: file.relativePath,
          line: hp.line,
          message: `Hardcoded server port ${hp.port} found in listen().`,
          snippet: hp.snippet.trim(),
          autoFixable: true,
          suggestedFix: `Replace with process.env.PORT || ${hp.port} to allow dynamic port binding in production.`
        });
      }
    } else if (ext === ".py") {
      const pyResult = parsePython(file.absolutePath);
      if (pyResult) {
        // String literal check in Python
        if (pyResult.stringLiterals) {
          const lines = file.content.split("\n");
          for (const s of pyResult.stringLiterals) {
            const val = s.value;
            if (val.includes("localhost") || val.includes("127.0.0.1")) {
              if (
                val.startsWith("http://") ||
                val.startsWith("https://") ||
                val.startsWith("ws://") ||
                val.startsWith("wss://")
              ) {
                issues.push({
                  type: "HARDCODED_LOCALHOST",
                  severity: "critical",
                  detector: "portDetector",
                  file: file.relativePath,
                  line: s.line,
                  message: `Hardcoded localhost URL found: '${val}'.`,
                  snippet: lines[s.line - 1]?.trim() || val,
                  autoFixable: false,
                  suggestedFix: "Use an environment variable (e.g. os.environ.get('API_URL')) instead of localhost."
                });
              }
            }
          }
        }

        // Hardcoded port check in Python
        if (pyResult.hardcodedPorts) {
          const lines = file.content.split("\n");
          for (const hp of pyResult.hardcodedPorts) {
            issues.push({
              type: "HARDCODED_PORT",
              severity: "warning",
              detector: "portDetector",
              file: file.relativePath,
              line: hp.line,
              message: `Hardcoded server port ${hp.port} found in python server run parameters.`,
              snippet: lines[hp.line - 1]?.trim() || "",
              autoFixable: false,
              suggestedFix: `Load the port from environment variables (e.g. int(os.environ.get('PORT', ${hp.port}))) instead.`
            });
          }
        }

        if (pyResult.envVarAccess && pyResult.envVarAccess.some((e) => e.key === "PORT")) {
          hasPortEnv = true;
        }
      }
    }
  }

  // 2. Check for NO_PORT_ENV in web server stacks
  const serverStacks = ["express", "fastify", "flask", "fastapi", "django"];
  const hasServerStack = stackInfo.stacks.some((s) => serverStacks.includes(s));

  if (hasServerStack && !hasPortEnv) {
    issues.push({
      type: "NO_PORT_ENV",
      severity: "warning",
      detector: "portDetector",
      file: null,
      line: null,
      message: "Server stack is detected but no environment variable read for 'PORT' is found.",
      snippet: null,
      autoFixable: false,
      suggestedFix: "Configure your server entry script to bind to process.env.PORT or os.environ.get('PORT')."
    });
  }

  return issues;
}

module.exports = {
  detectPortIssues
};
