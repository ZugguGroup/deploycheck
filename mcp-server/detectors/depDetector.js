const fs = require("fs");
const path = require("path");
const { parseJS, walkAST } = require("./astEngine.js");
const { parsePython } = require("./pythonAstEngine.js");

// Node.js standard built-in modules to ignore during scan
const NODE_BUILTINS = new Set([
  "assert",
  "async_hooks",
  "buffer",
  "child_process",
  "cluster",
  "console",
  "constants",
  "crypto",
  "dgram",
  "dns",
  "domain",
  "events",
  "fs",
  "fs/promises",
  "http",
  "http2",
  "https",
  "inspector",
  "module",
  "net",
  "os",
  "path",
  "perf_hooks",
  "process",
  "punycode",
  "querystring",
  "readline",
  "repl",
  "stream",
  "string_decoder",
  "sys",
  "timers",
  "tls",
  "trace_events",
  "tty",
  "url",
  "util",
  "v8",
  "vm",
  "worker_threads",
  "zlib"
]);

// Python standard library modules to ignore during scan
const PYTHON_STDLIB = new Set([
  "os",
  "sys",
  "json",
  "math",
  "time",
  "re",
  "subprocess",
  "hashlib",
  "collections",
  "itertools",
  "threading",
  "datetime",
  "urllib",
  "copy",
  "typing",
  "random",
  "logging",
  "argparse",
  "shutil",
  "tempfile",
  "glob",
  "ast",
  "builtins",
  "traceback",
  "io",
  "socket",
  "select",
  "struct",
  "functools",
  "operator",
  "pathlib",
  "uuid",
  "base64",
  "csv",
  "xml",
  "platform",
  "enum",
  "asyncio",
  "multiprocessing",
  "queue",
  "xmlrpc",
  "ctypes",
  "inspect",
  "unittest",
  "mock",
  "abc",
  "signal",
  "socketserver",
  "pickle",
  "hmac",
  "secrets",
  "ssl",
  "weakref",
  "gc",
  "pdb",
  "profile",
  "pydoc",
  "configparser",
  "getopt",
  "fnmatch",
  "plistlib",
  "gzip",
  "tarfile",
  "zipfile",
  "codecs",
  "locale",
  "warnings",
  "contextlib"
]);

/**
 * Extracts the core npm package name from an import path (handling scoped packages).
 */
function getPackageName(importPath) {
  if (
    importPath.startsWith(".") ||
    importPath.startsWith("/") ||
    importPath.startsWith("~") ||
    importPath.startsWith("@/")
  ) {
    return null;
  }
  const parts = importPath.split("/");
  if (importPath.startsWith("@")) {
    return parts.slice(0, 2).join("/");
  }
  return parts[0];
}

/**
 * Checks if a path is considered a test file.
 */
function isTestFile(relativePath) {
  const norm = relativePath.toLowerCase();
  return (
    norm.includes("/test/") ||
    norm.includes("/tests/") ||
    norm.includes("/__tests__/") ||
    norm.includes("/__mocks__/") ||
    norm.endsWith(".test.js") ||
    norm.endsWith(".test.ts") ||
    norm.endsWith(".test.jsx") ||
    norm.endsWith(".test.tsx") ||
    norm.endsWith(".spec.js") ||
    norm.endsWith(".spec.ts") ||
    norm.endsWith(".spec.jsx") ||
    norm.endsWith(".spec.tsx")
  );
}

/**
 * Parses Python requirements package names.
 */
function parseRequirements(content) {
  const packages = [];
  const lines = content.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    // Matches package name before version operators (==, >=, <=, >, <, ~=, @) or comments
    const match = trimmed.match(/^([a-zA-Z0-9_-]+)/);
    if (match) {
      packages.push(match[1].toLowerCase());
    }
  }
  return packages;
}

/**
 * Extracts import paths from a JavaScript/TypeScript AST.
 */
function extractJSImports(content, filename) {
  const imports = [];
  const ast = parseJS(content, filename);
  if (!ast) return imports;

  walkAST(ast, {
    ImportDeclaration(node) {
      if (node.source && typeof node.source.value === "string") {
        imports.push({
          path: node.source.value,
          line: node.loc ? node.loc.start.line : 1,
          snippet: content.split("\n")[node.loc ? node.loc.start.line - 1 : 0] || ""
        });
      }
    },
    CallExpression(node) {
      // require('package')
      if (node.callee.type === "Identifier" && node.callee.name === "require") {
        if (
          node.arguments.length > 0 &&
          node.arguments[0].type === "Literal" &&
          typeof node.arguments[0].value === "string"
        ) {
          imports.push({
            path: node.arguments[0].value,
            line: node.loc ? node.loc.start.line : 1,
            snippet: content.split("\n")[node.loc ? node.loc.start.line - 1 : 0] || ""
          });
        }
      }
      // import('package') dynamic import
      else if (node.callee.type === "Import") {
        if (
          node.arguments.length > 0 &&
          node.arguments[0].type === "Literal" &&
          typeof node.arguments[0].value === "string"
        ) {
          imports.push({
            path: node.arguments[0].value,
            line: node.loc ? node.loc.start.line : 1,
            snippet: content.split("\n")[node.loc ? node.loc.start.line - 1 : 0] || ""
          });
        }
      }
    }
  });

  return imports;
}

/**
 * Audits dependency usage, missing packages, and lockfiles.
 *
 * @param {string} rootDir - Repository root path.
 * @param {object[]} files - Array of scanned file structures.
 * @param {object} stackInfo - Tech stack information.
 * @returns {object[]} Array of Issue objects.
 */
function detectDepIssues(rootDir, files, stackInfo) {
  const issues = [];

  const packageJsonPath = path.join(rootDir, "package.json");
  const hasPackageJson = fs.existsSync(packageJsonPath);

  // 1. JS/TS Lockfile and Dependency Checks
  if (hasPackageJson) {
    // check lockfile
    const lockfiles = ["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb"];
    const hasLockfile = lockfiles.some((lock) => fs.existsSync(path.join(rootDir, lock)));

    if (!hasLockfile) {
      issues.push({
        type: "NO_LOCKFILE",
        severity: "critical",
        detector: "depDetector",
        file: null,
        line: null,
        message: "No lockfile found in repository.",
        snippet: null,
        autoFixable: false,
        suggestedFix: "Run 'npm install', 'yarn install', or 'pnpm install' to generate a lockfile and commit it to git."
      });
    }

    try {
      const packageJsonContent = fs.readFileSync(packageJsonPath, "utf8");
      const pkg = JSON.parse(packageJsonContent);
      const dependencies = new Set(Object.keys(pkg.dependencies || {}));
      const devDependencies = new Set(Object.keys(pkg.devDependencies || {}));
      const allDeclaredDeps = new Set([...dependencies, ...devDependencies]);

      // Scan JS files for imports
      for (const file of files) {
        const ext = file.extension;
        if (ext === ".js" || ext === ".jsx" || ext === ".ts" || ext === ".tsx") {
          const imports = extractJSImports(file.content, file.relativePath);
          const isTest = isTestFile(file.relativePath);

          for (const imp of imports) {
            const pkgName = getPackageName(imp.path);
            if (!pkgName || NODE_BUILTINS.has(pkgName)) {
              continue;
            }

            // A. Check for HALLUCINATED_PACKAGE
            if (!allDeclaredDeps.has(pkgName)) {
              issues.push({
                type: "HALLUCINATED_PACKAGE",
                severity: "critical",
                detector: "depDetector",
                file: file.relativePath,
                line: imp.line,
                message: `Imported package '${pkgName}' is not defined in package.json dependencies or devDependencies.`,
                snippet: imp.snippet.trim(),
                autoFixable: false,
                suggestedFix: `Run 'npm install ${pkgName}' or add it to package.json dependencies.`
              });
            }
            // B. Check for DEV_DEP_IN_PROD
            else if (!isTest && devDependencies.has(pkgName) && !dependencies.has(pkgName)) {
              issues.push({
                type: "DEV_DEP_IN_PROD",
                severity: "warning",
                detector: "depDetector",
                file: file.relativePath,
                line: imp.line,
                message: `Package '${pkgName}' is imported in production file but listed under devDependencies in package.json.`,
                snippet: imp.snippet.trim(),
                autoFixable: false,
                suggestedFix: `Move '${pkgName}' from devDependencies to dependencies in package.json.`
              });
            }
          }
        }
      }
    } catch (err) {
      console.error(`[DeployCheck] Error parsing package.json in dep detector: ${err.message}`);
    }
  }

  // 2. Python Dependency Checks
  const hasPythonFiles = files.some((f) => f.extension === ".py");
  if (hasPythonFiles) {
    const reqTxtPath = path.join(rootDir, "requirements.txt");
    const pyprojectPath = path.join(rootDir, "pyproject.toml");

    const hasRequirements = fs.existsSync(reqTxtPath);
    const hasPyproject = fs.existsSync(pyprojectPath);

    if (!hasRequirements && !hasPyproject) {
      issues.push({
        type: "NO_REQUIREMENTS_TXT",
        severity: "critical",
        detector: "depDetector",
        file: null,
        line: null,
        message: "Python source files exist but no requirements.txt or pyproject.toml is found.",
        snippet: null,
        autoFixable: false,
        suggestedFix: "Create a requirements.txt file listing all required Python modules."
      });
    }

    if (hasRequirements) {
      try {
        const reqContent = fs.readFileSync(reqTxtPath, "utf8");
        const reqPackages = new Set(parseRequirements(reqContent));

        for (const file of files) {
          if (file.extension === ".py") {
            const pyResult = parsePython(file.absolutePath);
            if (pyResult && pyResult.imports) {
              const lines = file.content.split("\n");
              
              for (const imp of pyResult.imports) {
                // Get the root package name: e.g. "flask" from "flask.Flask"
                const rootPkg = imp.split(".")[0].toLowerCase();
                
                if (PYTHON_STDLIB.has(rootPkg) || rootPkg === "") {
                  continue;
                }

                // Check if package is in requirements
                if (!reqPackages.has(rootPkg)) {
                  // Find the line where the import statement is located
                  let lineNo = 1;
                  let snippetText = "";
                  for (let idx = 0; idx < lines.length; idx++) {
                    if (lines[idx].includes(imp) || lines[idx].includes(rootPkg)) {
                      lineNo = idx + 1;
                      snippetText = lines[idx];
                      break;
                    }
                  }

                  issues.push({
                    type: "MISSING_PYTHON_DEP",
                    severity: "warning",
                    detector: "depDetector",
                    file: file.relativePath,
                    line: lineNo,
                    message: `Python module '${rootPkg}' is imported but not listed in requirements.txt.`,
                    snippet: snippetText.trim(),
                    autoFixable: false,
                    suggestedFix: `Add '${rootPkg}' to requirements.txt.`
                  });
                }
              }
            }
          }
        }
      } catch (err) {
        console.error(`[DeployCheck] Error reading requirements.txt in dep detector: ${err.message}`);
      }
    }
  }

  return issues;
}

module.exports = {
  detectDepIssues
};
