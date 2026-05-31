const fs = require("fs");
const path = require("path");
const os = require("os");
const logger = require("./logger.js");
const { handleTeleport } = require("../tools/teleportTool.js");

const configDir = path.join(os.homedir(), ".deploycheck");
const configPath = path.join(configDir, "config.json");
let originalConfigContent = null;

const mockProjectPath = path.join(__dirname, "mock_project_phase11");

function backupConfig() {
  if (fs.existsSync(configPath)) {
    originalConfigContent = fs.readFileSync(configPath, "utf8");
  }
}

function restoreConfig() {
  if (originalConfigContent !== null) {
    fs.writeFileSync(configPath, originalConfigContent, "utf8");
  } else if (fs.existsSync(configPath)) {
    fs.unlinkSync(configPath);
  }
}

function writeTestConfig(configObj) {
  if (!fs.existsSync(configDir)) {
    fs.mkdirSync(configDir, { recursive: true });
  }
  fs.writeFileSync(configPath, JSON.stringify(configObj, null, 2), "utf8");
}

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
  logger.log("Starting Phase 11 Environment Teleportation Validation Tests...");
  backupConfig();
  createMockProject();

  try {
    // A. Test Simulated Status Queries
    logger.log("Testing simulated status query...");
    writeTestConfig({}); // Empty config

    const statusRes = await handleTeleport(mockProjectPath, "status");
    logger.log("Status Query Response:", statusRes);
    if (!statusRes.success || statusRes.mode !== "simulated" || !statusRes.data.services) {
      throw new Error(`Status query failed. Result: ${JSON.stringify(statusRes)}`);
    }
    logger.success("Simulated status query verified!");

    // B. Test Simulated Logs Queries
    logger.log("Testing simulated logs query...");
    const logsRes = await handleTeleport(mockProjectPath, "logs", "auth-service", 3);
    logger.log("Logs Query Response:", logsRes);
    if (!logsRes.success || logsRes.mode !== "simulated" || logsRes.data.logs.length !== 3) {
      throw new Error(`Logs query failed. Result: ${JSON.stringify(logsRes)}`);
    }
    logger.success("Simulated logs query verified!");

    // C. Test Simulated Metrics Queries
    logger.log("Testing simulated metrics query...");
    const metricsRes = await handleTeleport(mockProjectPath, "metrics", "payment-service");
    logger.log("Metrics Query Response:", metricsRes);
    if (!metricsRes.success || metricsRes.mode !== "simulated" || !metricsRes.data.cpu_percentage) {
      throw new Error(`Metrics query failed. Result: ${JSON.stringify(metricsRes)}`);
    }
    logger.success("Simulated metrics query verified!");

    // D. Test Live HTTP request boundary checks
    logger.log("Testing Live HTTP connection error handling...");
    writeTestConfig({
      dokployUrl: "https://invalid-teleport-domain-name.dev.local",
      dokployToken: "test-token"
    });

    try {
      const errorRes = await handleTeleport(mockProjectPath, "status", "live-test");
      if (errorRes.success === true) {
        throw new Error("Live status query should have failed");
      }
      logger.log("Telemetry exception handled successfully (expected error):", errorRes.message);
      if (!errorRes.message.includes("ENOTFOUND")) {
        throw new Error(`Unexpected error received: ${errorRes.message}`);
      }
    } catch (err) {
      if (err.message.includes("Live status query should have failed")) {
        throw err;
      }
      throw new Error(`Unexpected exception thrown instead of handled payload: ${err.message}`);
    }
    logger.success("Live HTTP exception boundaries verified!");
    
    logger.success("ALL PHASE 11 ENVIRONMENT TELEPORTATION VERIFICATION TESTS PASSED SUCCESSFULLY! 🚀");
  } catch (err) {
    logger.error("Validation failed with error:", err.stack || err.message);
    process.exitCode = 1;
  } finally {
    logger.log("Cleaning up mock folder and restoring config...");
    restoreConfig();
    cleanMockProject();
  }
}

if (require.main === module) {
  runTests();
}
