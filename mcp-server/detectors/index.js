const { scanFiles } = require("../utils/fileScanner.js");
const { detectStack } = require("./stackDetector.js");
const { detectEnvIssues } = require("./envDetector.js");
const { detectPortIssues } = require("./portDetector.js");
const { detectBuildIssues } = require("./buildDetector.js");
const { detectDepIssues } = require("./depDetector.js");
const { detectSecurityIssues } = require("./securityDetector.js");
const { detectDockerIssues } = require("./dockerDetector.js");
const { detectConfigIssues } = require("./configDetector.js");
const { detectGitConfigIssues } = require("./gitConfigDetector.js");

// Severity priority for sorting issues (critical first, followed by warnings and info)
const SEVERITY_ORDER = {
  critical: 1,
  warning: 2,
  info: 3
};

/**
 * Deduplicates issues based on type, file, line, and message.
 */
function deduplicateIssues(issues) {
  const seen = new Set();
  return issues.filter((issue) => {
    const key = `${issue.type}:${issue.file || "null"}:${issue.line || 0}:${issue.message}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

/**
 * Sorts issues based on severity levels.
 */
function sortIssues(issues) {
  return [...issues].sort((a, b) => {
    const orderA = SEVERITY_ORDER[a.severity] || 99;
    const orderB = SEVERITY_ORDER[b.severity] || 99;
    return orderA - orderB;
  });
}

/**
 * Orchestrates all 9 detectors to execute a complete code audit scan.
 *
 * @param {string} rootDir - Root directory path of the repository to scan.
 * @returns {object} Scan report: { issues: Issue[], stack: StackInfo, totalFiles: number, scanTime: number }
 */
function runAllDetectors(rootDir) {
  const startTime = Date.now();

  // 1. Run stack detector (needed by other detectors)
  const stackInfo = detectStack(rootDir);

  // 2. Scan all project files (respected by .gitignore)
  const files = scanFiles(rootDir);

  // 3. Trigger all other 8 detectors in sequence
  const envIssues = detectEnvIssues(rootDir, files, stackInfo);
  const portIssues = detectPortIssues(rootDir, files, stackInfo);
  const buildIssues = detectBuildIssues(rootDir, stackInfo);
  const depIssues = detectDepIssues(rootDir, files, stackInfo);
  const securityIssues = detectSecurityIssues(rootDir, files, stackInfo);
  const dockerIssues = detectDockerIssues(rootDir);
  const configIssues = detectConfigIssues(rootDir, stackInfo);
  const gitConfigIssues = detectGitConfigIssues(rootDir);

  // 4. Aggregate all findings
  let allIssues = [
    ...envIssues,
    ...portIssues,
    ...buildIssues,
    ...depIssues,
    ...securityIssues,
    ...dockerIssues,
    ...configIssues,
    ...gitConfigIssues
  ];

  // 5. Clean up findings (deduplicate and sort by severity)
  allIssues = deduplicateIssues(allIssues);
  allIssues = sortIssues(allIssues);

  const scanTime = Date.now() - startTime;

  return {
    issues: allIssues,
    stack: stackInfo,
    totalFiles: files.length,
    scanTime
  };
}

module.exports = {
  runAllDetectors
};
