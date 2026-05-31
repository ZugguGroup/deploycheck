const { execSync, spawn } = require("child_process");
const logger = require("../utils/logger.js");

function isRailwayCliAvailable() {
  try {
    execSync("railway --version", { stdio: "ignore", timeout: 2000 });
    return true;
  } catch (_) {
    return false;
  }
}

async function deploy(repoPath) {
  logger.log(`Initiating Railway deployment for: ${repoPath}`);

  const hasCli = isRailwayCliAvailable();
  if (hasCli) {
    logger.log("Railway CLI detected. Starting async deployment...");
    try {
      const proc = spawn("railway", ["up"], {
        cwd: repoPath,
        stdio: ["ignore", "pipe", "pipe"],
        shell: true
      });

      proc.stdout.on("data", (data) => {
        console.error(`[Railway CLI stdout] ${data.toString().trim()}`);
      });
      proc.stderr.on("data", (data) => {
        console.error(`[Railway CLI stderr] ${data.toString().trim()}`);
      });

      return {
        success: true,
        status: "triggered",
        mode: "live",
        platform: "railway",
        message: "Railway deployment triggered successfully via Railway CLI in background.",
        deployId: `railway_live_${Date.now()}`,
        url: "https://railway.app/dashboard"
      };
    } catch (err) {
      logger.error(`Failed to launch Railway CLI: ${err.message}`);
      return {
        success: false,
        status: "failed",
        mode: "live",
        platform: "railway",
        message: `Railway CLI execution failed: ${err.message}`
      };
    }
  } else {
    logger.log("Railway CLI not detected. Running in SIMULATION mode.");
    return {
      success: true,
      status: "triggered",
      mode: "simulated",
      platform: "railway",
      message: "Simulated Railway deployment triggered successfully.",
      deployId: `railway_sim_${Date.now()}`,
      url: "https://railway.app/dashboard",
      simulation_logs: [
        "Checking railway CLI availability: NOT FOUND",
        "Entering simulation mode...",
        `Target directory: ${repoPath}`,
        "Executing simulated build instructions: railway up",
        "Deployment simulation completed successfully! Live URL mock generated."
      ]
    };
  }
}

module.exports = { deploy };
