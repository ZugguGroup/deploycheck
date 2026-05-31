const fs = require("fs");
const path = require("path");
const logger = require("./logger.js");
const { runAllDetectors } = require("../detectors/index.js");
const { calculateScore } = require("../scoring/scoreEngine.js");
const { applyPatternFixes } = require("../fixers/patternFixer.js");

const mockProjectPath = path.join(__dirname, "mock_project_phase5");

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

  // 2. Create package.json (Express project, npm manager)
  fs.writeFileSync(
    path.join(mockProjectPath, "package.json"),
    JSON.stringify(
      {
        name: "mock-fixable-project",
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

  // 3. Create index.js containing a hardcoded port listen call
  fs.writeFileSync(
    path.join(mockProjectPath, "index.js"),
    `
    const express = require('express');
    const app = express();
    app.get('/', (req, res) => res.send('ok'));
    
    // Hardcoded port (line 6)
    app.listen(8000);
  `,
    "utf8"
  );

  // 4. Create active .env file (not ignored, no .env.example exists)
  fs.writeFileSync(path.join(mockProjectPath, ".env"), "PORT=8000\nDATABASE_URL=mongodb://localhost\n", "utf8");

  // 5. Create requirements.txt missing gunicorn
  fs.writeFileSync(path.join(mockProjectPath, "requirements.txt"), "Flask==2.0.0\n", "utf8");

  // 6. Create an empty .gitignore to trigger both GITIGNORE_MISSING_NODE_MODULES and ENV_NOT_GITIGNORED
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

function runTests() {
  logger.log("Starting Phase 5 Validation Tests...");

  try {
    // A. Verify Score Engine Deductions & Labels
    logger.log("Testing scoreEngine.js...");
    const sampleIssues = [
      { severity: "critical" },
      { severity: "warning" },
      { severity: "warning" },
      { severity: "info" },
      { severity: "info" },
      { severity: "info" }
    ];
    // Expected score = 100 - (15*1) - (5*2) - (1*3) = 72 => label: "Needs Fixes ⚠️"
    const scoreReport = calculateScore(sampleIssues);
    logger.log("Score Report:", scoreReport);
    if (scoreReport.score === 72 && scoreReport.label === "Needs Fixes ⚠️" && scoreReport.breakdown.critical === 1) {
      logger.success("scoreEngine.js calculations and labels verify successfully!");
    } else {
      throw new Error(`Score Engine failed verification. Output: ${JSON.stringify(scoreReport)}`);
    }

    // B. Setup mock project
    logger.log("Creating mock project...");
    createMockProject();

    // C. Perform initial audit scan
    logger.log("Running initial audit scan...");
    const initialReport = runAllDetectors(mockProjectPath);
    logger.log(`Initial scan score: ${initialReport.issues.length} issues, Score: ${calculateScore(initialReport.issues).score}`);

    // D. Apply auto-fixes
    logger.log("Running applyPatternFixes()...");
    const fixResult = applyPatternFixes(initialReport.issues, mockProjectPath);
    logger.log(`Fixed ${fixResult.fixed.length} issues, skipped ${fixResult.skipped.length}`);

    // E. Assert all expected fixes applied successfully
    // 1. Check file backups (.deploycheck-backup)
    const backupFiles = [
      path.join(mockProjectPath, "index.js.deploycheck-backup"),
      path.join(mockProjectPath, "requirements.txt.deploycheck-backup"),
      path.join(mockProjectPath, ".git", "config.deploycheck-backup")
    ];
    for (const b of backupFiles) {
      if (!fs.existsSync(b)) {
        throw new Error(`Backup file missing: ${b}`);
      }
    }
    logger.success("autoPatcher.js safely generated backups before file modifications!");

    // 2. Assert Git Config is repaired
    const configContent = fs.readFileSync(path.join(mockProjectPath, ".git", "config"), "utf8");
    if (configContent.includes("repositoryformatversion = 0") && !configContent.includes("[extensions]")) {
      logger.success(".git/config formats successfully reset to defaults!");
    } else {
      throw new Error(`Git config repair failed. Content:\n${configContent}`);
    }

    // 3. Assert Port replacement
    const indexContent = fs.readFileSync(path.join(mockProjectPath, "index.js"), "utf8");
    if (indexContent.includes("app.listen(process.env.PORT || 8000);")) {
      logger.success("JS port listen literal successfully replaced in-place!");
    } else {
      throw new Error(`Port replacement failed. Content:\n${indexContent}`);
    }

    // 4. Assert .gitignore creations and appends
    const gitignoreContent = fs.readFileSync(path.join(mockProjectPath, ".gitignore"), "utf8");
    if (gitignoreContent.includes(".env") && gitignoreContent.includes("node_modules/")) {
      logger.success(".gitignore successfully created and updated with environment & dependency rules!");
    } else {
      throw new Error(`Gitignore check failed. Content:\n${gitignoreContent}`);
    }

    // 5. Assert .env.example generation
    const exampleContent = fs.readFileSync(path.join(mockProjectPath, ".env.example"), "utf8");
    if (exampleContent.includes("PORT=") && exampleContent.includes("DATABASE_URL=")) {
      logger.success(".env.example successfully generated outlining .env keys!");
    } else {
      throw new Error(`Env example creation failed. Content:\n${exampleContent}`);
    }

    // 6. Assert Procfile creation
    const procfileContent = fs.readFileSync(path.join(mockProjectPath, "Procfile"), "utf8");
    if (procfileContent.includes("web: npm run start") || procfileContent.includes("web: node index.js")) {
      logger.success("Procfile launcher successfully created matching stack!");
    } else {
      throw new Error(`Procfile generation failed. Content:\n${procfileContent}`);
    }

    // 7. Assert requirements.txt append
    const reqContent = fs.readFileSync(path.join(mockProjectPath, "requirements.txt"), "utf8");
    if (reqContent.includes("gunicorn")) {
      logger.success("requirements.txt successfully appended with gunicorn!");
    } else {
      throw new Error(`Requirements update failed. Content:\n${reqContent}`);
    }

    // F. Re-run audit scan to verify score improvement
    logger.log("Re-running audit scan after fixes...");
    const postFixReport = runAllDetectors(mockProjectPath);
    const postFixScore = calculateScore(postFixReport.issues);
    logger.log(`Post-fix scan score: ${postFixReport.issues.length} remaining issues, Score: ${postFixScore.score} (${postFixScore.label})`);

    const initialScoreVal = calculateScore(initialReport.issues).score;
    if (postFixScore.score > initialScoreVal) {
      logger.success(`Deploy readiness score successfully improved from ${initialScoreVal} to ${postFixScore.score}!`);
    } else {
      throw new Error(`Score did not improve. Pre-fix: ${initialScoreVal}, Post-fix: ${postFixScore.score}`);
    }

    logger.success("ALL PHASE 5 SCORING & PATTERN FIXER VERIFICATION TESTS PASSED SUCCESSFULLY! 🚀");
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
