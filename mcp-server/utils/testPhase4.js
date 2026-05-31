const fs = require("fs");
const path = require("path");
const logger = require("./logger.js");
const { runAllDetectors } = require("../detectors/index.js");

const mockProjectPath = path.join(__dirname, "mock_project_phase4");

function createMockProject() {
  if (!fs.existsSync(mockProjectPath)) {
    fs.mkdirSync(mockProjectPath);
  }

  // 1. Create corrupted .git/config
  const gitDir = path.join(mockProjectPath, ".git");
  if (!fs.existsSync(gitDir)) {
    fs.mkdirSync(gitDir);
  }
  fs.writeFileSync(
    path.join(gitDir, "config"),
    `[core]
\trepositoryformatversion = 1
\tfilemode = false
\tbare = false
\tlogallrefupdates = true
\tsymlinks = false
\tignorecase = true
[extensions]
\tworktreeConfig = true
`,
    "utf8"
  );

  // 2. Create Dockerfile running as root, with latest tag, missing healthcheck, and COPY . .
  fs.writeFileSync(
    path.join(mockProjectPath, "Dockerfile"),
    `FROM node:latest
WORKDIR /app
COPY . .
RUN npm install
CMD ["node", "index.js"]
`,
    "utf8"
  );

  // 3. Create package.json (no lockfile will be created)
  fs.writeFileSync(
    path.join(mockProjectPath, "package.json"),
    JSON.stringify(
      {
        name: "mock-unsafe-project",
        version: "1.0.0",
        scripts: {
          start: "node index.js"
        },
        dependencies: {
          express: "^4.18.2"
        }
      },
      null,
      2
    ),
    "utf8"
  );

  // 4. Create index.js containing hallucinated packages, eval, CORS wildcard, and SQL injection
  fs.writeFileSync(
    path.join(mockProjectPath, "index.js"),
    `
    const express = require('express');
    const cors = require('cors');
    // Hallucinated package (not in package.json)
    const hallucinated = require('hallucinated-package-xyz');
    
    const app = express();
    
    // Wildcard CORS
    app.use(cors());
    
    // Eval usage
    eval("console.log('dangerous')");
    
    // SQL Injection risk
    app.get('/user', (req, res) => {
      const name = req.query.name;
      db.query("SELECT * FROM users WHERE name = '" + name + "'", (err, result) => {
        res.send(result);
      });
    });
    
    app.listen(3000);
  `,
    "utf8"
  );

  // 5. Create app.py (Python file with no requirements.txt or pyproject.toml)
  fs.writeFileSync(
    path.join(mockProjectPath, "app.py"),
    `
import requests
# Dangerous Python eval
eval("print('hello')")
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

function runTests() {
  logger.log("Starting Phase 4 Orchestrator Validation Tests...");

  try {
    createMockProject();

    // Run Orchestrator
    const report = runAllDetectors(mockProjectPath);

    logger.log("Scan complete.");
    logger.log(`Total files scanned: ${report.totalFiles}`);
    logger.log(`Scan duration: ${report.scanTime}ms`);
    logger.log("Detected stacks:", report.stack.stacks);
    logger.log("Detected package manager:", report.stack.packageManager);
    logger.log(`Found ${report.issues.length} total issues.`);

    // 1. Verify Issues exist
    if (report.issues.length === 0) {
      throw new Error("Orchestrator returned 0 issues, but mock project is highly misconfigured.");
    }

    const issueTypes = report.issues.map((i) => i.type);
    logger.log("All reported issue types:", issueTypes);

    // 2. Verify all expected issue signatures are caught
    const expectedIssues = [
      "GIT_CONFIG_CORRUPT",
      "GIT_CONFIG_WORKTREE",
      "NO_GITIGNORE",
      "NO_DOCKERIGNORE",
      "DOCKER_COPIES_NODE_MODULES",
      "DOCKER_RUNS_AS_ROOT",
      "DOCKER_NO_HEALTHCHECK",
      "DOCKER_LATEST_TAG",
      "NO_LOCKFILE",
      "HALLUCINATED_PACKAGE",
      "CORS_WILDCARD",
      "EVAL_USAGE",
      "SQL_INJECTION_RISK",
      "NO_REQUIREMENTS_TXT"
    ];

    for (const type of expectedIssues) {
      if (!issueTypes.includes(type)) {
        throw new Error(`Orchestrator failed to report expected issue type: ${type}`);
      }
    }
    logger.success("Orchestrator successfully captured all expected dependency, security, Docker, config, and Git config issues!");

    // 3. Verify Severity Sorting
    let lastOrder = 0;
    const severityValues = { critical: 1, warning: 2, info: 3 };
    
    for (const issue of report.issues) {
      const currentOrder = severityValues[issue.severity] || 99;
      if (currentOrder < lastOrder) {
        throw new Error("Orchestrator sorting failed: Found a more severe issue placed after a less severe one.");
      }
      lastOrder = currentOrder;
    }
    logger.success("Orchestrator successfully sorted all issues by severity (Critical -> Warning -> Info)!");

    // 4. Verify Git Config corruption is marked auto-fixable
    const corruptGitIssue = report.issues.find((i) => i.type === "GIT_CONFIG_CORRUPT");
    if (!corruptGitIssue.autoFixable) {
      throw new Error("GIT_CONFIG_CORRUPT issue should be flagged as auto-fixable.");
    }
    logger.success("GIT_CONFIG_CORRUPT successfully flagged as auto-fixable!");

    logger.success("ALL PHASE 4 ORCHESTRATOR VERIFICATION TESTS PASSED SUCCESSFULLY! 🚀");
  } catch (err) {
    logger.error("Validation failed with error:", err.stack || err.message);
    process.exitCode = 1;
  } finally {
    logger.log("Cleaning up mock project...");
    cleanMockProject();
  }
}

if (require.main === module) {
  runTests();
}
