const fs = require("fs");
const path = require("path");
const logger = require("./logger.js");
const { handleReconcile } = require("../tools/reconcileTool.js");
const { applyFix } = require("../fixers/autoPatcher.js");

const mockProjectPath = path.join(__dirname, "mock_project_phase9");

function createMockProject() {
  if (!fs.existsSync(mockProjectPath)) {
    fs.mkdirSync(mockProjectPath);
  }

  // 1. Create docker-compose.yml with a low memory limit
  fs.writeFileSync(
    path.join(mockProjectPath, "docker-compose.yml"),
    `version: '3.8'
services:
  web:
    image: node:18-alpine
    mem_limit: 256m
    ports:
      - "8080:8080"
`,
    "utf8"
  );

  // 2. Create package.json with mismatched start script
  fs.writeFileSync(
    path.join(mockProjectPath, "package.json"),
    JSON.stringify(
      {
        name: "mock-sre-project",
        version: "1.0.0",
        scripts: {
          start: "node server.js"
        }
      },
      null,
      2
    ),
    "utf8"
  );

  // 3. Create index.js (so server.js is missing, index.js exists)
  fs.writeFileSync(path.join(mockProjectPath, "index.js"), "console.log('running');\n", "utf8");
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
  logger.log("Starting Phase 9 SRE Reconciliation Validation Tests...");
  createMockProject();

  try {
    logger.log("Running handleReconcile()...");
    const report = await handleReconcile(mockProjectPath);
    
    logger.log("Reconciliation Report:", {
      success: report.success,
      totalDrifts: report.totalDrifts,
      message: report.message
    });

    if (!report.success) {
      throw new Error("Report success field is not true");
    }

    if (report.totalDrifts !== 2) {
      throw new Error(`Expected exactly 2 drifts, but found: ${report.totalDrifts}`);
    }

    // Verify individual drift components
    const components = report.drifts.map(d => d.component);
    logger.log("Detected drift components:", components);

    if (!components.includes("memoryLimit") || !components.includes("startupScript")) {
      throw new Error("Missing expected drift components in analysis");
    }
    logger.success("Memory limit and Startup script drifts successfully identified!");

    // Apply reconciliation patches via autoPatcher
    logger.log("Applying patches to reconcile drifts...");
    for (const drift of report.drifts) {
      // Adjust file path to be absolute for autoPatcher
      const absolutePath = path.join(mockProjectPath, drift.patch.filePath);
      const patchParams = {
        ...drift.patch,
        filePath: absolutePath
      };
      
      logger.log(`Applying patch for ${drift.component} in ${drift.patch.filePath}...`);
      applyFix(patchParams);
    }
    logger.success("All SRE reconciliation patches executed successfully!");

    // Verify changes on disk
    const composeContent = fs.readFileSync(path.join(mockProjectPath, "docker-compose.yml"), "utf8");
    if (!composeContent.includes("mem_limit: 512m")) {
      throw new Error(`Memory limit was not updated. Content:\n${composeContent}`);
    }
    logger.success("docker-compose.yml memory limit bumped to 512MB successfully!");

    const packageJsonContent = fs.readFileSync(path.join(mockProjectPath, "package.json"), "utf8");
    const parsedPkg = JSON.parse(packageJsonContent);
    if (parsedPkg.scripts.start !== "node index.js") {
      throw new Error(`Startup script not updated. Content:\n${packageJsonContent}`);
    }
    logger.success("package.json startup script updated to reference index.js successfully!");

    logger.success("ALL PHASE 9 SRE RECONCILIATION VERIFICATION TESTS PASSED SUCCESSFULLY! 🚀");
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
