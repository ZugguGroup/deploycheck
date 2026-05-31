const fs = require("fs");
const path = require("path");
const logger = require("./logger.js");
const { handleCompliance } = require("../tools/complianceTool.js");

const mockProjectPath = path.join(__dirname, "mock_project_phase12");

function createMockProject() {
  if (!fs.existsSync(mockProjectPath)) {
    fs.mkdirSync(mockProjectPath);
  }

  // 1. package.json with no build command
  fs.writeFileSync(
    path.join(mockProjectPath, "package.json"),
    JSON.stringify(
      {
        name: "mock-noncompliant-project",
        version: "1.0.0",
        scripts: {
          start: "node index.js"
        }
      },
      null,
      2
    ),
    "utf8"
  );

  // 2. index.js with eval (Security blocker)
  fs.writeFileSync(
    path.join(mockProjectPath, "index.js"),
    `
    const express = require('express');
    const app = express();
    eval("console.log('dangerous')");
    app.listen(3000);
  `,
    "utf8"
  );

  // 3. Dockerfile running as root (Security blocker)
  fs.writeFileSync(
    path.join(mockProjectPath, "Dockerfile"),
    `FROM node:18-alpine
WORKDIR /app
COPY . .
CMD ["node", "index.js"]
`,
    "utf8"
  );
}

function cleanMockProject() {
  try {
    if (fs.existsSync(mockProjectPath)) {
      fs.rmSync(mockProjectPath, { recursive: true, force: true });
    }
  } catch (err) {
    logger.warn(`Could not clean up mock project folder: ${err.message}`);
  }
}

async function runTests() {
  logger.log("Starting Phase 12 Compliance Audit Validation Tests...");
  createMockProject();

  try {
    logger.log("Running handleCompliance()...");
    const scorecard = await handleCompliance(mockProjectPath);
    
    logger.log("Compliance Scorecard Report:", {
      success: scorecard.success,
      score: scorecard.score,
      rating: scorecard.rating,
      doraStatus: scorecard.profiles.dora_readiness.status,
      doraViolationsCount: scorecard.profiles.dora_readiness.violations.length,
      securityStatus: scorecard.profiles.security_policy.status,
      securityViolationsCount: scorecard.profiles.security_policy.violations.length
    });

    if (!scorecard.success) {
      throw new Error("Scorecard success is not true");
    }

    // Assert violations were flagged and score is appropriately deducted
    if (scorecard.score > 60) {
      throw new Error(`Expected score to be heavily deducted due to multiple critical blockers, but was: ${scorecard.score}`);
    }

    if (scorecard.rating !== "Non-Compliant ❌") {
      throw new Error(`Expected Non-Compliant rating, but got: ${scorecard.rating}`);
    }

    // Verify DORA violations
    const doraViolations = scorecard.profiles.dora_readiness.violations.map(v => v.issueType);
    logger.log("DORA violations identified:", doraViolations);
    if (!doraViolations.includes("NO_BUILD_SCRIPT") || !doraViolations.includes("NO_LOCKFILE")) {
      throw new Error("Failed to identify DORA build/lockfile blockers");
    }
    logger.success("DORA readiness delivery metrics successfully validated!");

    // Verify Security violations
    const securityViolations = scorecard.profiles.security_policy.violations.map(v => v.issueType);
    logger.log("Security violations identified:", securityViolations);
    if (!securityViolations.includes("EVAL_USAGE") || !securityViolations.includes("DOCKER_RUNS_AS_ROOT")) {
      throw new Error("Failed to identify critical TIBER-EU/DORA security blockers");
    }
    logger.success("TIBER-EU/DORA Security policy controls successfully validated!");

    logger.success("ALL PHASE 12 PRE-FLIGHT COMPLIANCE VERIFICATION TESTS PASSED SUCCESSFULLY! 🚀");
  } catch (err) {
    logger.error("Validation failed with error:", err.stack || err.message);
    process.exitCode = 1;
  } finally {
    logger.log("Cleaning up mock folder...");
    cleanMockProject();
  }
}

if (require.main === module) {
  runTests();
}
