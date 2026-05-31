const fs = require("fs");
const path = require("path");
const { runComplianceAudit } = require("../scoring/complianceEngine.js");

/**
 * Handles pre-flight compliance audits for DORA and Security policy verification.
 *
 * @param {string} repoPath - Absolute path to the repository directory.
 */
async function handleCompliance(repoPath) {
  if (!repoPath) {
    throw new Error("Missing 'repo_path' argument");
  }

  const absoluteRepoPath = path.resolve(repoPath);
  if (!fs.existsSync(absoluteRepoPath)) {
    throw new Error(`Repository path does not exist: ${repoPath}`);
  }

  const result = runComplianceAudit(absoluteRepoPath);
  return result;
}

module.exports = { handleCompliance };
