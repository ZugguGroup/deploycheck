const fs = require("fs");
const path = require("path");

/**
 * Audits project build scripts, entry points, and required config files.
 *
 * @param {string} rootDir - Repository root path.
 * @param {object} stackInfo - Tech stack information from stackDetector.js.
 * @returns {object[]} Array of Issue objects.
 */
function detectBuildIssues(rootDir, stackInfo) {
  const issues = [];

  const packageJsonPath = path.join(rootDir, "package.json");
  const hasPackageJson = fs.existsSync(packageJsonPath);

  // 1. Node.js project audits
  if (hasPackageJson) {
    try {
      const packageJsonContent = fs.readFileSync(packageJsonPath, "utf8");
      const pkg = JSON.parse(packageJsonContent);
      const scripts = pkg.scripts || {};
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };

      // Check build script
      if (!scripts.build) {
        issues.push({
          type: "NO_BUILD_SCRIPT",
          severity: "critical",
          detector: "buildDetector",
          file: "package.json",
          line: 1,
          message: "Missing 'build' script in package.json.",
          snippet: `"scripts": ${JSON.stringify(scripts)}`,
          autoFixable: false,
          suggestedFix: "Add a 'build' script under 'scripts' in package.json (e.g. \"build\": \"next build\" or \"build\": \"tsc\")."
        });
      }

      // Check start script for Node backends
      const serverStacks = ["express", "fastify", "nodejs"];
      const isNodeBackend = stackInfo.stacks.some((s) => serverStacks.includes(s));
      if (isNodeBackend && !scripts.start) {
        issues.push({
          type: "NO_START_SCRIPT",
          severity: "warning",
          detector: "buildDetector",
          file: "package.json",
          line: 1,
          message: "Node server stack is detected but no 'start' script exists in package.json.",
          snippet: `"scripts": ${JSON.stringify(scripts)}`,
          autoFixable: false,
          suggestedFix: "Add a 'start' script (e.g. \"start\": \"node index.js\") to specify the production launch entry."
        });
      }

      // Check main file existence
      if (pkg.main) {
        const mainFilePath = path.join(rootDir, pkg.main);
        if (!fs.existsSync(mainFilePath)) {
          issues.push({
            type: "MAIN_FILE_MISSING",
            severity: "critical",
            detector: "buildDetector",
            file: "package.json",
            line: 1,
            message: `The 'main' field in package.json points to a non-existent file: '${pkg.main}'.`,
            snippet: `"main": "${pkg.main}"`,
            autoFixable: false,
            suggestedFix: "Update the 'main' field in package.json to point to your actual server entry file."
          });
        }
      }

      // Check tsconfig for TS projects
      const hasTypescript = deps["typescript"];
      const hasTsConfig = fs.existsSync(path.join(rootDir, "tsconfig.json"));
      if (hasTypescript && !hasTsConfig) {
        issues.push({
          type: "MISSING_TSCONFIG",
          severity: "warning",
          detector: "buildDetector",
          file: null,
          line: null,
          message: "TypeScript is listed in dependencies but no tsconfig.json file exists.",
          snippet: null,
          autoFixable: false,
          suggestedFix: "Initialize a tsconfig.json file (e.g. run 'npx tsc --init') to configure compilation settings."
        });
      }
    } catch (err) {
      console.error(`[DeployCheck] Error reading/parsing package.json in build detector: ${err.message}`);
    }
  }

  // 2. Next.js specific audits
  if (stackInfo.stacks.includes("nextjs")) {
    const nextConfigs = ["next.config.js", "next.config.mjs", "next.config.ts"];
    const hasNextConfig = nextConfigs.some((config) => fs.existsSync(path.join(rootDir, config)));
    
    if (!hasNextConfig) {
      issues.push({
        type: "MISSING_NEXT_CONFIG",
        severity: "info",
        detector: "buildDetector",
        file: null,
        line: null,
        message: "Next.js project is detected without a next.config.js file.",
        snippet: null,
        autoFixable: false,
        suggestedFix: "Consider creating a next.config.js file to optimize Next.js builds and asset routing."
      });
    }
  }

  // 3. Python specific audits
  const pythonServerStacks = ["flask", "fastapi"];
  const isPythonBackend = stackInfo.stacks.some((s) => pythonServerStacks.includes(s));
  
  if (isPythonBackend) {
    const pyEntries = ["app.py", "main.py", "wsgi.py", "server.py"];
    const hasEntryFile = pyEntries.some((entry) => fs.existsSync(path.join(rootDir, entry)));
    
    if (!hasEntryFile) {
      issues.push({
        type: "NO_PYTHON_ENTRY",
        severity: "warning",
        detector: "buildDetector",
        file: null,
        line: null,
        message: "Python backend framework detected, but no standard server entry point (app.py, main.py, wsgi.py) exists.",
        snippet: null,
        autoFixable: false,
        suggestedFix: "Create a standard app.py or main.py file to act as the web server entry point."
      });
    }
  }

  return issues;
}

module.exports = {
  detectBuildIssues
};
