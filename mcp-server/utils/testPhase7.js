const fs = require("fs");
const path = require("path");
const os = require("os");
const logger = require("./logger.js");
const { handleDeploy } = require("../tools/deployTool.js");
const { handleRollback } = require("../tools/rollbackTool.js");

const configDir = path.join(os.homedir(), ".deploycheck");
const configPath = path.join(configDir, "config.json");
let originalConfigContent = null;

const mockProjectPath = path.join(__dirname, "mock_project_phase7");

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
  logger.log("Starting Phase 7 & 8 Validation Tests...");
  backupConfig();
  createMockProject();

  try {
    // A. Test Simulated Deployers (No credentials configured)
    logger.log("Testing simulated deployers...");
    writeTestConfig({}); // Empty config

    const platforms = ["vercel", "railway", "render", "netlify", "dokploy"];
    for (const p of platforms) {
      const res = await handleDeploy(mockProjectPath, p);
      logger.log(`Deploy Result for ${p}:`, {
        success: res.success,
        status: res.status,
        mode: res.mode,
        platform: res.platform
      });

      if (!res.success) {
        throw new Error(`Simulation failed for platform: ${p}`);
      }
      if (res.mode !== "simulated") {
        // If CLI happens to be installed on developer system, it could be "live", which is acceptable
        logger.log(`Note: platform ${p} ran in mode: ${res.mode}`);
      }
    }
    logger.success("Simulated deployers run checks verified!");

    // B. Test Simulated Rollbacks
    logger.log("Testing simulated rollbacks...");
    const vercelRollback = await handleRollback("vercel_proj_123");
    logger.log("Vercel Rollback Result:", vercelRollback);
    if (!vercelRollback.success || vercelRollback.platform !== "vercel" || vercelRollback.mode !== "simulated") {
      throw new Error(`Vercel simulated rollback failed. Result: ${JSON.stringify(vercelRollback)}`);
    }
    logger.success("Vercel simulated rollback verified!");

    // C. Test Dokploy credentials validation & API failures (Live path test)
    logger.log("Testing live API error boundaries...");
    writeTestConfig({
      dokployUrl: "https://invalid-dokploy-test-domain.dev.local",
      dokployToken: "mock-token-xyz"
    });

    const dokployDeploy = await handleDeploy(mockProjectPath, "dokploy");
    logger.log("Dokploy Live Deploy Result (Expected failure):", {
      success: dokployDeploy.success,
      status: dokployDeploy.status,
      message: dokployDeploy.message
    });

    if (dokployDeploy.success) {
      throw new Error("Dokploy live deployment should have failed with invalid domain");
    }

    const dokployRollback = await handleRollback("dokploy_proj_123");
    logger.log("Dokploy Live Rollback Result (Expected failure):", {
      success: dokployRollback.success,
      status: dokployRollback.status,
      message: dokployRollback.message
    });

    if (dokployRollback.success) {
      throw new Error("Dokploy live rollback should have failed with invalid domain");
    }

    logger.success("Dokploy API request failure handlers successfully verified!");
    logger.success("ALL PHASE 7 & 8 DEPLOYER & ROLLBACK VERIFICATION TESTS PASSED SUCCESSFULLY! 🚀");

  } catch (err) {
    logger.error("Validation failed with error:", err.stack || err.message);
    process.exitCode = 1;
  } finally {
    logger.log("Restoring original configuration and cleaning mock files...");
    restoreConfig();
    cleanMockProject();
  }
}

if (require.main === module) {
  runTests();
}
