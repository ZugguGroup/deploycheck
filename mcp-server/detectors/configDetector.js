const fs = require("fs");
const path = require("path");

/**
 * Audits deployment configuration files and server runner dependencies.
 *
 * @param {string} rootDir - Repository root path.
 * @param {object} stackInfo - Tech stack information from stackDetector.js.
 * @returns {object[]} Array of Issue objects.
 */
function detectConfigIssues(rootDir, stackInfo) {
  const issues = [];

  const hasProcfile = fs.existsSync(path.join(rootDir, "Procfile"));
  const hasRailwayToml = fs.existsSync(path.join(rootDir, "railway.toml"));
  const hasVercelJson = fs.existsSync(path.join(rootDir, "vercel.json"));
  const hasDockerfile = fs.existsSync(path.join(rootDir, "Dockerfile"));

  // 1. Next.js Vercel Config Audit
  if (stackInfo.stacks.includes("nextjs")) {
    if (!hasVercelJson) {
      issues.push({
        type: "MISSING_VERCEL_CONFIG",
        severity: "info",
        detector: "configDetector",
        file: null,
        line: null,
        message: "Next.js project detected, but no vercel.json configuration exists.",
        snippet: null,
        autoFixable: true,
        suggestedFix: "Create a vercel.json file at the root to configure custom routes, redirects, and headers."
      });
    }
  }

  // 2. Node Server Procfile Audit
  const nodeServerStacks = ["express", "fastify", "nodejs"];
  const hasNodeServer = stackInfo.stacks.some((s) => nodeServerStacks.includes(s));
  if (hasNodeServer) {
    if (!hasProcfile && !hasRailwayToml) {
      issues.push({
        type: "MISSING_PROCFILE",
        severity: "warning",
        detector: "configDetector",
        file: null,
        line: null,
        message: "Node.js server detected, but no Procfile or railway.toml was found.",
        snippet: null,
        autoFixable: true,
        suggestedFix: "Create a 'Procfile' (e.g. 'web: node index.js') or 'railway.toml' to specify service start parameters."
      });
    }
  }

  // 3. Python Server Procfile & Server Runner Audit
  const pythonServerStacks = ["flask", "fastapi", "django"];
  const hasPythonServer = stackInfo.stacks.some((s) => pythonServerStacks.includes(s));
  if (hasPythonServer) {
    const isFastApi = stackInfo.stacks.includes("fastapi");
    
    if (!hasProcfile) {
      const recProc = isFastApi ? "web: uvicorn main:app --host 0.0.0.0 --port $PORT" : "web: gunicorn app:app";
      issues.push({
        type: isFastApi ? "MISSING_UVICORN_PROCFILE" : "MISSING_GUNICORN_PROCFILE",
        severity: "warning",
        detector: "configDetector",
        file: null,
        line: null,
        message: "Python server detected, but no Procfile exists.",
        snippet: null,
        autoFixable: true,
        suggestedFix: `Create a 'Procfile' containing '${recProc}' to tell PaaS hosts how to serve the web application.`
      });
    }

    const reqTxtPath = path.join(rootDir, "requirements.txt");
    if (fs.existsSync(reqTxtPath)) {
      try {
        const reqContent = fs.readFileSync(reqTxtPath, "utf8").toLowerCase();
        
        if (isFastApi) {
          if (!reqContent.includes("uvicorn")) {
            issues.push({
              type: "MISSING_UVICORN_DEP",
              severity: "warning",
              detector: "configDetector",
              file: "requirements.txt",
              line: 1,
              message: "FastAPI server detected, but 'uvicorn' is missing from requirements.txt.",
              snippet: null,
              autoFixable: true,
              suggestedFix: "Add 'uvicorn' to requirements.txt to host your FastAPI app behind an ASGI server."
            });
          }
        } else {
          // Flask or Django
          if (!reqContent.includes("gunicorn")) {
            issues.push({
              type: "MISSING_GUNICORN_DEP",
              severity: "warning",
              detector: "configDetector",
              file: "requirements.txt",
              line: 1,
              message: "Flask/Django server detected, but 'gunicorn' is missing from requirements.txt.",
              snippet: null,
              autoFixable: true,
              suggestedFix: "Add 'gunicorn' to requirements.txt to serve your application in production."
            });
          }
        }
      } catch (_) {}
    }
  }

  // 4. Dockerfile Recommendation
  if (!hasDockerfile) {
    issues.push({
      type: "NO_DOCKERFILE",
      severity: "info",
      detector: "configDetector",
      file: null,
      line: null,
      message: "No Dockerfile found in the repository root.",
      snippet: null,
      autoFixable: true,
      suggestedFix: "Generate a Dockerfile to configure containerized deployments for Dokploy or Render."
    });
  }

  return issues;
}

module.exports = {
  detectConfigIssues
};
