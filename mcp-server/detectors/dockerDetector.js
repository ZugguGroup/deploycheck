const fs = require("fs");
const path = require("path");

/**
 * Audits a Dockerfile for optimization and security anti-patterns.
 *
 * @param {string} rootDir - Repository root path.
 * @returns {object[]} Array of Issue objects.
 */
function detectDockerIssues(rootDir) {
  const issues = [];
  const dockerfilePath = path.join(rootDir, "Dockerfile");

  // Skip if Dockerfile does not exist
  if (!fs.existsSync(dockerfilePath)) {
    return issues;
  }

  const dockerignorePath = path.join(rootDir, ".dockerignore");
  const hasDockerignore = fs.existsSync(dockerignorePath);

  // 1. Check for NO_DOCKERIGNORE
  if (!hasDockerignore) {
    issues.push({
      type: "NO_DOCKERIGNORE",
      severity: "warning",
      detector: "dockerDetector",
      file: null,
      line: null,
      message: "Dockerfile exists but no .dockerignore file was found.",
      snippet: null,
      autoFixable: true,
      suggestedFix: "Create a '.dockerignore' file to exclude node_modules/, build/, and system logs."
    });
  }

  let dockerignoreContent = "";
  if (hasDockerignore) {
    try {
      dockerignoreContent = fs.readFileSync(dockerignorePath, "utf8");
    } catch (_) {}
  }

  const isNodeModulesDockerignored = dockerignoreContent
    .split("\n")
    .some((line) => {
      const trimmed = line.trim();
      return !trimmed.startsWith("#") && (trimmed === "node_modules" || trimmed === "node_modules/");
    });

  let hasCopyAll = false;
  let hasUserInstruction = false;
  let hasHealthcheckInstruction = false;
  let hasLatestTag = false;
  let latestTagLine = 1;
  let latestTagSnippet = "";

  try {
    const dockerfileContent = fs.readFileSync(dockerfilePath, "utf8");
    const lines = dockerfileContent.split("\n");

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith("#") || !line) continue;

      // Check for COPY . . or COPY . /app
      if (/^COPY\s+\.\s+\./i.test(line) || /^COPY\s+\.\s+\/[a-zA-Z0-9_-]+/i.test(line)) {
        hasCopyAll = true;
      }

      // Check for USER instruction
      if (/^USER\s+/i.test(line)) {
        hasUserInstruction = true;
      }

      // Check for HEALTHCHECK instruction
      if (/^HEALTHCHECK\s+/i.test(line)) {
        hasHealthcheckInstruction = true;
      }

      // Check for FROM node:latest
      if (/^FROM\s+/i.test(line) && /:latest\b/i.test(line)) {
        hasLatestTag = true;
        latestTagLine = i + 1;
        latestTagSnippet = line;
      }
    }

    // 2. Check DOCKER_COPIES_NODE_MODULES
    if (hasCopyAll && (!hasDockerignore || !isNodeModulesDockerignored)) {
      issues.push({
        type: "DOCKER_COPIES_NODE_MODULES",
        severity: "critical",
        detector: "dockerDetector",
        file: "Dockerfile",
        line: 1,
        message: "Dockerfile copies files recursively ('COPY . .') but 'node_modules/' is not excluded in .dockerignore.",
        snippet: null,
        autoFixable: false,
        suggestedFix: "Add 'node_modules/' to your .dockerignore file to avoid bundling host dependencies."
      });
    }

    // 3. Check DOCKER_RUNS_AS_ROOT
    if (!hasUserInstruction) {
      issues.push({
        type: "DOCKER_RUNS_AS_ROOT",
        severity: "warning",
        detector: "dockerDetector",
        file: "Dockerfile",
        line: 1,
        message: "No USER instruction found in Dockerfile. Container will default to root permissions.",
        snippet: null,
        autoFixable: false,
        suggestedFix: "Define a non-root user in your Dockerfile (e.g. 'USER node' for Node, or creating custom users) to run services safely."
      });
    }

    // 4. Check DOCKER_NO_HEALTHCHECK
    if (!hasHealthcheckInstruction) {
      issues.push({
        type: "DOCKER_NO_HEALTHCHECK",
        severity: "info",
        detector: "dockerDetector",
        file: "Dockerfile",
        line: 1,
        message: "No HEALTHCHECK instruction is specified in the Dockerfile.",
        snippet: null,
        autoFixable: false,
        suggestedFix: "Add a HEALTHCHECK instruction to allow container runtimes to monitor server availability."
      });
    }

    // 5. Check DOCKER_LATEST_TAG
    if (hasLatestTag) {
      issues.push({
        type: "DOCKER_LATEST_TAG",
        severity: "warning",
        detector: "dockerDetector",
        file: "Dockerfile",
        line: latestTagLine,
        message: "Base image tag is set to ':latest', which can cause compilation drifts.",
        snippet: latestTagSnippet,
        autoFixable: false,
        suggestedFix: "Pin your base image to a specific version tag (e.g. 'node:18-alpine' or 'python:3.10-slim')."
      });
    }
  } catch (err) {
    console.error(`[DeployCheck] Error parsing Dockerfile: ${err.message}`);
  }

  return issues;
}

module.exports = {
  detectDockerIssues
};
