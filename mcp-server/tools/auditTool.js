const fs = require("fs");
const path = require("path");
const { runAllDetectors } = require("../detectors/index.js");
const { calculateScore } = require("../scoring/scoreEngine.js");
const { applyPatternFixes } = require("../fixers/patternFixer.js");

/**
 * Executes a complete codebase audit, applies auto-fixes, and returns the final report.
 *
 * @param {string} repoPath - Absolute path to the repository directory.
 */
async function handleAudit(repoPath) {
  const startTime = Date.now();

  if (!repoPath) {
    throw new Error("Missing 'repo_path' argument");
  }

  const absoluteRepoPath = path.resolve(repoPath);
  if (!fs.existsSync(absoluteRepoPath)) {
    throw new Error(`Repository path does not exist: ${repoPath}`);
  }

  // 1. Initial scan
  const initialScan = runAllDetectors(absoluteRepoPath);
  const initialScoreReport = calculateScore(initialScan.issues);

  // 2. Identify and execute auto-fixes if any
  const fixableIssues = initialScan.issues.filter(i => i.autoFixable === true);
  let autoFixed = [];

  if (fixableIssues.length > 0) {
    const fixResult = applyPatternFixes(initialScan.issues, absoluteRepoPath);
    autoFixed = fixResult.fixed;
  }

  // 3. Re-run scan to get final state
  const finalScan = runAllDetectors(absoluteRepoPath);
  const finalScoreReport = calculateScore(finalScan.issues);

  const endTime = Date.now();
  const scanTimeMs = endTime - startTime;

  // 4. Build output report
  return {
    success: true,
    initialScore: initialScoreReport.score,
    initialLabel: initialScoreReport.label,
    score: finalScoreReport.score,
    label: finalScoreReport.label,
    scanTime: scanTimeMs,
    totalFiles: finalScan.totalFiles,
    stack: finalScan.stack,
    issues: finalScan.issues,
    auto_fixed: autoFixed.map(af => ({
      type: af.issue.type,
      file: af.issue.file,
      action: af.action
    })),
    message: `Audit completed successfully in ${scanTimeMs}ms. ${autoFixed.length} issues auto-fixed. ${finalScan.issues.length} issues remaining.`
  };
}

module.exports = { handleAudit };
