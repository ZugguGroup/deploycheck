/**
 * Calculates a deploy readiness score between 0 and 100 based on code scan issues.
 *
 * @param {object[]} issues - Array of Issue objects from detectors.
 * @returns {object} Score report: { score: number, label: string, breakdown: { critical: number, warnings: number, info: number } }
 */
function calculateScore(issues = []) {
  let score = 100;
  const breakdown = {
    critical: 0,
    warnings: 0,
    info: 0
  };

  // Count severities and apply deductions
  for (const issue of issues) {
    const sev = issue.severity ? issue.severity.toLowerCase() : "info";
    if (sev === "critical") {
      breakdown.critical++;
      score -= 15;
    } else if (sev === "warning") {
      breakdown.warnings++;
      score -= 5;
    } else {
      breakdown.info++;
      score -= 1;
    }
  }

  // Ensure score is bounded between 0 and 100
  if (score < 0) score = 0;
  if (score > 100) score = 100;

  // Determine user-friendly classification label
  let label = "Broken 💀";
  if (score >= 90) {
    label = "Deploy Ready 🚀";
  } else if (score >= 70) {
    label = "Needs Fixes ⚠️";
  } else if (score >= 50) {
    label = "Not Ready ❌";
  }

  return {
    score,
    label,
    breakdown
  };
}

module.exports = {
  calculateScore
};
