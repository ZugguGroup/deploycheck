const fs = require("fs");
const path = require("path");
const logger = require("./logger.js");
const { handleExplain } = require("../tools/explainTool.js");
const { extractAddedImports } = require("./logAnalyzer.js");

const mockProjectPath = path.join(__dirname, "mock_project_phase10");

function createMockProject() {
  if (!fs.existsSync(mockProjectPath)) {
    fs.mkdirSync(mockProjectPath);
  }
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
  logger.log("Starting Phase 10 Failure Analyzer Validation Tests...");
  createMockProject();

  try {
    // 1. Test Port Conflict Signature
    logger.log("Testing Port Conflict signature...");
    const portLogs = "Error: listen EADDRINUSE: address already in use :::3000\n    at Server.setupListenHandle";
    const portRes = await handleExplain(mockProjectPath, portLogs);
    logger.log("Port Conflict Response:", portRes);
    
    if (!portRes.success || portRes.errorType !== "PORT_CONFLICT") {
      throw new Error(`Port conflict validation failed. Result: ${JSON.stringify(portRes)}`);
    }
    logger.success("Port Conflict signature successfully verified!");

    // 2. Test Out of Memory (OOM) Signature
    logger.log("Testing OOM signature...");
    const oomLogs = "FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory\nProcess exited with code 137";
    const oomRes = await handleExplain(mockProjectPath, oomLogs);
    logger.log("OOM Response:", oomRes);

    if (!oomRes.success || oomRes.errorType !== "OUT_OF_MEMORY") {
      throw new Error(`OOM validation failed. Result: ${JSON.stringify(oomRes)}`);
    }
    logger.success("OOM signature successfully verified!");

    // 3. Test Missing Dependency Signature
    logger.log("Testing Missing Dependency signature...");
    const depLogs = "internal/modules/cjs/loader.js:1080\n  throw err;\n  ^\n\nError: Cannot find module 'lodash'\nRequire stack:\n- /app/index.js";
    const depRes = await handleExplain(mockProjectPath, depLogs);
    logger.log("Dependency Response:", depRes);

    if (!depRes.success || depRes.errorType !== "MISSING_DEPENDENCY" || !depRes.explanation.includes("lodash")) {
      throw new Error(`Dependency validation failed. Result: ${JSON.stringify(depRes)}`);
    }
    logger.success("Missing Dependency signature successfully verified!");

    // 4. Test Git Diff Import Extraction logic unit test
    logger.log("Testing Git Diff import extraction logic...");
    const mockDiff = `
diff --git a/index.js b/index.js
index 82346..92348 100644
--- a/index.js
+++ b/index.js
@@ -5,1 +5,3 @@
-console.log("hello");
+const lodash = require("lodash");
+import express from 'express';
+let bogus = 123;
`;
    
    const addedImports = extractAddedImports(mockDiff);
    logger.log("Extracted imports from mock diff:", addedImports);

    if (!addedImports.includes("lodash") || !addedImports.includes("express")) {
      throw new Error(`Failed to extract imports from diff. Extracted: ${JSON.stringify(addedImports)}`);
    }
    logger.success("Git Diff import extraction logic successfully verified!");
    
    logger.success("ALL PHASE 10 FAILURE ANALYZER VERIFICATION TESTS PASSED SUCCESSFULLY! 🚀");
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
