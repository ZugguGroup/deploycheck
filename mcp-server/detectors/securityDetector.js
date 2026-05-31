const fs = require("fs");
const path = require("path");
const { parseJS, walkAST } = require("./astEngine.js");
const { parsePython } = require("./pythonAstEngine.js");

// SQL injection keywords to scan inside dynamic string queries
const SQL_KEYWORDS = /\b(select|insert|update|delete|drop|union|alter|from|where)\b/i;

/**
 * Checks if a string contains SQL injection keywords.
 */
function hasSqlKeywords(str) {
  return SQL_KEYWORDS.test(str);
}

/**
 * Searches for SQL injection vulnerabilities in a JS/TS AST.
 */
function checkJSSqlInjection(node, content, filename, issues) {
  // Call name list: query, execute, run
  let isQueryCall = false;
  
  if (node.callee.type === "Identifier" && ["query", "execute", "run"].includes(node.callee.name)) {
    isQueryCall = true;
  } else if (node.callee.type === "MemberExpression" && !node.callee.computed) {
    if (["query", "execute", "run"].includes(node.callee.property.name)) {
      isQueryCall = true;
    }
  }

  if (isQueryCall && node.arguments.length > 0) {
    const firstArg = node.arguments[0];
    let isVulnerable = false;
    let snippetText = "";

    // A. Concatenation using '+' operator
    if (firstArg.type === "BinaryExpression" && firstArg.operator === "+") {
      // Traverse binary expression to see if any literal part contains SQL
      const checkBinary = (binNode) => {
        if (binNode.type === "BinaryExpression" && binNode.operator === "+") {
          return checkBinary(binNode.left) || checkBinary(binNode.right);
        }
        if (binNode.type === "Literal" && typeof binNode.value === "string") {
          return hasSqlKeywords(binNode.value);
        }
        return false;
      };

      if (checkBinary(firstArg)) {
        isVulnerable = true;
      }
    }
    // B. Interpolation using template literals: `SELECT * FROM x WHERE id = ${id}`
    else if (firstArg.type === "TemplateLiteral" && firstArg.expressions.length > 0) {
      const hasSql = firstArg.quasis.some(q => q.value && hasSqlKeywords(q.value.cooked));
      if (hasSql) {
        isVulnerable = true;
      }
    }

    if (isVulnerable) {
      const lineNo = node.loc ? node.loc.start.line : 1;
      snippetText = content.split("\n")[lineNo - 1] || "";
      
      issues.push({
        type: "SQL_INJECTION_RISK",
        severity: "critical",
        detector: "securityDetector",
        file: filename,
        line: lineNo,
        message: "Potential SQL injection vulnerability: String concatenation or interpolation in SQL query.",
        snippet: snippetText.trim(),
        autoFixable: false,
        suggestedFix: "Use parameterized queries / prepared statements instead of directly concatenating user input into SQL strings."
      });
    }
  }
}

/**
 * Audits repository safety settings and code vulnerabilities.
 *
 * @param {string} rootDir - Repository root path.
 * @param {object[]} files - Array of scanned file structures.
 * @param {object} stackInfo - Tech stack information.
 * @returns {object[]} Array of Issue objects.
 */
function detectSecurityIssues(rootDir, files, stackInfo) {
  const issues = [];

  // 1. Git Exclusions Audits
  const gitignorePath = path.join(rootDir, ".gitignore");
  const hasGitignore = fs.existsSync(gitignorePath);

  if (!hasGitignore) {
    issues.push({
      type: "NO_GITIGNORE",
      severity: "critical",
      detector: "securityDetector",
      file: null,
      line: null,
      message: "No .gitignore file found in repository.",
      snippet: null,
      autoFixable: false,
      suggestedFix: "Create a '.gitignore' file at the repository root."
    });
  } else {
    try {
      const gitignoreContent = fs.readFileSync(gitignorePath, "utf8");
      // Match node_modules or node_modules/ ignoring comments
      const hasNodeModulesExclude = gitignoreContent
        .split("\n")
        .some((line) => {
          const trimmed = line.trim();
          return !trimmed.startsWith("#") && (trimmed === "node_modules" || trimmed === "node_modules/");
        });

      if (!hasNodeModulesExclude) {
        issues.push({
          type: "GITIGNORE_MISSING_NODE_MODULES",
          severity: "critical",
          detector: "securityDetector",
          file: ".gitignore",
          line: 1,
          message: "node_modules is not excluded in your .gitignore file.",
          snippet: null,
          autoFixable: true,
          suggestedFix: "Add 'node_modules/' to your .gitignore file to prevent checking dependencies into source control."
        });
      }
    } catch (err) {
      console.error(`[DeployCheck] Error reading .gitignore: ${err.message}`);
    }
  }

  // 2. Helmet Middleware Audit (Express)
  if (stackInfo.stacks.includes("express")) {
    const packageJsonPath = path.join(rootDir, "package.json");
    if (fs.existsSync(packageJsonPath)) {
      try {
        const packageJsonContent = fs.readFileSync(packageJsonPath, "utf8");
        const pkg = JSON.parse(packageJsonContent);
        const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
        
        if (!deps["helmet"]) {
          issues.push({
            type: "NO_HELMET",
            severity: "warning",
            detector: "securityDetector",
            file: "package.json",
            line: 1,
            message: "Helmet security middleware is not installed in your Express app.",
            snippet: null,
            autoFixable: false,
            suggestedFix: "Install helmet ('npm install helmet') and load it in your app config ('app.use(helmet())') to protect headers."
          });
        }
      } catch (_) {}
    }
  }

  // 3. Scan Files for code security vulnerabilities (JS/TS and Python ASTs)
  for (const file of files) {
    const ext = file.extension;

    if (ext === ".js" || ext === ".jsx" || ext === ".ts" || ext === ".tsx") {
      const ast = parseJS(file.content, file.relativePath);
      if (ast) {
        walkAST(ast, {
          CallExpression(node) {
            // A. Check for eval() usage
            if (node.callee.type === "Identifier" && node.callee.name === "eval") {
              const lineNo = node.loc ? node.loc.start.line : 1;
              issues.push({
                type: "EVAL_USAGE",
                severity: "critical",
                detector: "securityDetector",
                file: file.relativePath,
                line: lineNo,
                message: "Use of dangerous 'eval()' function found in code.",
                snippet: file.content.split("\n")[lineNo - 1]?.trim() || "eval(...)",
                autoFixable: false,
                suggestedFix: "Remove eval() usage. Use JSON.parse() or local logic alternatives to avoid remote code executions."
              });
            }

            // B. Check for SQL Injection in JS/TS
            checkJSSqlInjection(node, file.content, file.relativePath, issues);

            // C. Check for Wildcard CORS: app.use(cors()) or cors({ origin: '*' })
            let isCors = false;
            if (node.callee.type === "Identifier" && node.callee.name === "cors") {
              isCors = true;
            }

            if (isCors) {
              let isWildcard = false;
              if (node.arguments.length === 0) {
                // cors() defaults to wildcard in Express
                isWildcard = true;
              } else if (node.arguments[0].type === "ObjectExpression") {
                const props = node.arguments[0].properties;
                for (const p of props) {
                  if (
                    p.key &&
                    p.key.type === "Identifier" &&
                    p.key.name === "origin" &&
                    p.value.type === "Literal" &&
                    p.value.value === "*"
                  ) {
                    isWildcard = true;
                  }
                }
              }

              if (isWildcard) {
                const lineNo = node.loc ? node.loc.start.line : 1;
                issues.push({
                  type: "CORS_WILDCARD",
                  severity: "warning",
                  detector: "securityDetector",
                  file: file.relativePath,
                  line: lineNo,
                  message: "Wildcard CORS origin '*' found in server settings.",
                  snippet: file.content.split("\n")[lineNo - 1]?.trim() || "cors()",
                  autoFixable: false,
                  suggestedFix: "Restrict CORS origins to trusted domains only. Avoid using wildcard '*' on production services."
                });
              }
            }
          },

          // D. Check dangerouslySetInnerHTML in JSX
          JSXAttribute(node) {
            if (node.name && node.name.name === "dangerouslySetInnerHTML") {
              const lineNo = node.loc ? node.loc.start.line : 1;
              issues.push({
                type: "XSS_RISK",
                severity: "warning",
                detector: "securityDetector",
                file: file.relativePath,
                line: lineNo,
                message: "Usage of dangerouslySetInnerHTML found in React JSX component.",
                snippet: file.content.split("\n")[lineNo - 1]?.trim() || "dangerouslySetInnerHTML",
                autoFixable: false,
                suggestedFix: "Avoid setting raw inner HTML. Sanitize values before rendering, or use standard elements."
              });
            }
          }
        });
      }
    } else if (ext === ".py") {
      const pyResult = parsePython(file.absolutePath);
      if (pyResult) {
        const lines = file.content.split("\n");

        // A. Check for eval/exec calls in Python
        if (pyResult.functionCalls) {
          for (const fc of pyResult.functionCalls) {
            if (["eval", "exec"].includes(fc.name)) {
              issues.push({
                type: "EVAL_USAGE",
                severity: "critical",
                detector: "securityDetector",
                file: file.relativePath,
                line: fc.line,
                message: `Dangerous Python call '${fc.name}()' found in code.`,
                snippet: lines[fc.line - 1]?.trim() || `${fc.name}(...)`,
                autoFixable: false,
                suggestedFix: `Avoid using '${fc.name}()' on unverified strings to prevent remote code execution vulnerabilities.`
              });
            }
          }
        }

        // B. Check SQL Injection in Python via code line checks
        for (let idx = 0; idx < lines.length; idx++) {
          const lineText = lines[idx];
          // Look for database execution statements with formatting/concatenation and SQL keywords
          // E.g. execute("SELECT ... " + var) or execute(f"SELECT ... {var}") or execute("SELECT ... %s" % var)
          if (
            (lineText.includes(".execute(") || lineText.includes(".query(")) &&
            (lineText.includes("+") || lineText.includes("f\"") || lineText.includes("f'") || lineText.includes("%") || lineText.includes(".format(")) &&
            hasSqlKeywords(lineText)
          ) {
            issues.push({
              type: "SQL_INJECTION_RISK",
              severity: "critical",
              detector: "securityDetector",
              file: file.relativePath,
              line: idx + 1,
              message: "Potential SQL injection vulnerability: String concatenation/formatting inside python database query.",
              snippet: lineText.trim(),
              autoFixable: false,
              suggestedFix: "Use parameterized queries (e.g. cursor.execute('SELECT * FROM users WHERE id = %s', (id,))) instead of string formatting."
            });
          }
        }
      }
    }
  }

  return issues;
}

module.exports = {
  detectSecurityIssues
};
