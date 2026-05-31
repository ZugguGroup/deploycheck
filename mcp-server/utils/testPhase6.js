const fs = require("fs");
const path = require("path");
const logger = require("./logger.js");
const { handleAudit } = require("../tools/auditTool.js");

const mockProjectPath = path.join(__dirname, "mock_project_phase6");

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
[extensions]
\tworktreeConfig = true
`,
    "utf8"
  );

  // 2. Create package.json
  fs.writeFileSync(
    path.join(mockProjectPath, "package.json"),
    JSON.stringify(
      {
        name: "mock-phase6-project",
        version: "1.0.0",
        main: "index.js",
        dependencies: {
          express: "^4.18.2"
        }
      },
      null,
      2
    ),
    "utf8"
  );

  // 3. Create index.js with hardcoded port
  fs.writeFileSync(
    path.join(mockProjectPath, "index.js"),
    `
    const express = require('express');
    const app = express();
    app.get('/', (req, res) => res.send('ok'));
    app.listen(5000);
  `,
    "utf8"
  );

  // 4. Create active .env (un-gitignored, no .env.example)
  fs.writeFileSync(path.join(mockProjectPath, ".env"), "PORT=5000\nDATABASE_URL=mongodb://localhost\n", "utf8");

  // 5. Create an initial .gitignore
  fs.writeFileSync(path.join(mockProjectPath, ".gitignore"), "# Initial gitignore\n", "utf8");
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
  logger.log("Starting Phase 6 Validation Tests...");

  try {
    logger.log("Creating mock project...");
    createMockProject();

    logger.log("Running handleAudit() via integration tool handler...");
    const report = await handleAudit(mockProjectPath);

    logger.log("Received handleAudit Report:", {
      success: report.success,
      initialScore: report.initialScore,
      initialLabel: report.initialLabel,
      score: report.score,
      label: report.label,
      scanTime: report.scanTime,
      totalFiles: report.totalFiles,
      autoFixedCount: report.auto_fixed.length,
      remainingIssuesCount: report.issues.length
    });

    // Assert payload format
    if (!report.success) {
      throw new Error("Report success field is not true");
    }

    if (report.initialScore === undefined || report.score === undefined) {
      throw new Error("Score fields missing from report");
    }

    if (report.score < report.initialScore) {
      throw new Error(`Score did not improve. Initial: ${report.initialScore}, Final: ${report.score}`);
    }

    // Assert that auto_fixed array is present and lists expected fixes
    const fixedTypes = report.auto_fixed.map(af => af.type);
    logger.log("Fixed types identified:", fixedTypes);

    const expectedFixedTypes = [
      "ENV_NOT_GITIGNORED",
      "GITIGNORE_MISSING_NODE_MODULES",
      "ENV_NO_EXAMPLE",
      "HARDCODED_PORT",
      "MISSING_PROCFILE",
      "GIT_CONFIG_CORRUPT"
    ];

    for (const type of expectedFixedTypes) {
      if (!fixedTypes.includes(type)) {
        throw new Error(`Expected issue type '${type}' to be auto-fixed, but it was not present in the auto_fixed list.`);
      }
    }
    logger.success("All expected issues were reported as auto-fixed!");

    // Assert files were actually updated on disk
    const gitignoreContent = fs.readFileSync(path.join(mockProjectPath, ".gitignore"), "utf8");
    if (!gitignoreContent.includes(".env") || !gitignoreContent.includes("node_modules/")) {
      throw new Error(`Gitignore not properly updated. Content:\n${gitignoreContent}`);
    }
    logger.success(".gitignore files successfully verified on disk!");

    const indexContent = fs.readFileSync(path.join(mockProjectPath, "index.js"), "utf8");
    if (!indexContent.includes("process.env.PORT || 5000")) {
      throw new Error(`IndexJS port replacement not applied. Content:\n${indexContent}`);
    }
    logger.success("index.js port binding successfully verified on disk!");

    const gitConfigContent = fs.readFileSync(path.join(mockProjectPath, ".git", "config"), "utf8");
    if (!gitConfigContent.includes("repositoryformatversion = 0") || gitConfigContent.includes("[extensions]")) {
      throw new Error(`Git config repair not applied. Content:\n${gitConfigContent}`);
    }
    logger.success(".git/config repair successfully verified on disk!");

    const envExampleExists = fs.existsSync(path.join(mockProjectPath, ".env.example"));
    if (!envExampleExists) {
      throw new Error(".env.example file was not generated");
    }
    logger.success(".env.example successfully verified on disk!");

    logger.success("ALL PHASE 6 INTEGRATION VERIFICATION TESTS PASSED SUCCESSFULLY! 🚀");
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
