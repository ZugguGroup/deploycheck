const { runAllDetectors } = require("../detectors/index.js");

/**
 * Executes a full compliance audit against DORA delivery standards and security profiles.
 *
 * @param {string} repoPath - Root directory of the codebase.
 * @returns {object} Scorecard details.
 */
function runComplianceAudit(repoPath) {
  const scanResult = runAllDetectors(repoPath);
  const issues = scanResult.issues || [];

  let score = 100;
  const doraViolations = [];
  const secViolations = [];

  for (const issue of issues) {
    switch (issue.type) {
      // DORA metrics readiness blockers
      case "NO_BUILD_SCRIPT":
        score -= 10;
        doraViolations.push({
          issueType: issue.type,
          severity: "warning",
          message: "Missing 'build' command in package.json. Negatively impacts CI/CD automation and deployment frequency."
        });
        break;
      case "NO_LOCKFILE":
        score -= 10;
        doraViolations.push({
          issueType: issue.type,
          severity: "warning",
          message: "Missing lockfile (package-lock.json or yarn.lock). Leads to unstable dependency builds."
        });
        break;
      case "DOCKER_NO_HEALTHCHECK":
        score -= 10;
        doraViolations.push({
          issueType: issue.type,
          severity: "info",
          message: "No healthcheck configured in Dockerfile. Inhibits MTTR (Mean Time to Restore) monitoring."
        });
        break;
      case "HARDCODED_PORT":
      case "NO_PORT_ENV":
        score -= 10;
        doraViolations.push({
          issueType: issue.type,
          severity: "warning",
          message: "Hardcoded listener port. Prevents dynamic platform scaling."
        });
        break;

      // Security policy blockers (TIBER-EU/DORA Financial compliance)
      case "DOCKER_RUNS_AS_ROOT":
        score -= 20;
        secViolations.push({
          issueType: issue.type,
          severity: "critical",
          message: "Container runs as root user. Violates least-privilege security policies."
        });
        break;
      case "SQL_INJECTION_RISK":
        score -= 20;
        secViolations.push({
          issueType: issue.type,
          severity: "critical",
          message: "SQL Injection vulnerability: concatenating queries exposes backend databases to intrusion."
        });
        break;
      case "EVAL_USAGE":
        score -= 20;
        secViolations.push({
          issueType: issue.type,
          severity: "critical",
          message: "Dangerous usage of 'eval()' allows remote code execution."
        });
        break;
      case "SECRET_IN_CODE":
        score -= 20;
        secViolations.push({
          issueType: issue.type,
          severity: "critical",
          message: "Hardcoded API secret found in codebase. Credential leak risk."
        });
        break;
      case "ENV_NOT_GITIGNORED":
        score -= 20;
        secViolations.push({
          issueType: issue.type,
          severity: "critical",
          message: ".env configuration file is not excluded in git versioning."
        });
        break;
      case "NO_HELMET":
        score -= 10;
        secViolations.push({
          issueType: issue.type,
          severity: "warning",
          message: "Missing Helmet middleware. Server headers remain unprotected."
        });
        break;

      default:
        break;
    }
  }

  // Ensure score is bounded between 0 and 100
  score = Math.max(0, score);

  let rating = "Non-Compliant ❌";
  if (score >= 90) rating = "Compliant ✅";
  else if (score >= 70) rating = "Warning ⚠️";

  return {
    success: true,
    score,
    rating,
    profiles: {
      dora_readiness: {
        status: doraViolations.length === 0 ? "PASSED" : "FAILED",
        violations: doraViolations
      },
      security_policy: {
        status: secViolations.length === 0 ? "PASSED" : "FAILED",
        violations: secViolations
      }
    }
  };
}

module.exports = {
  runComplianceAudit
};
