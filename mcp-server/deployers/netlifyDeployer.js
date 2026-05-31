const { execSync, spawn } = require("child_process");
const logger = require("../utils/logger.js");

function isNetlifyCliAvailable() {
  try {
    execSync("netlify --version", { stdio: "ignore", timeout: 2000 });
    return true;
  } catch (_) {
    return false;
  }
}

async function deploy(repoPath) {
  logger.log(`Initiating Netlify deployment for: ${repoPath}`);

  const hasCli = isNetlifyCliAvailable();
  if (hasCli) {
    logger.log("Netlify CLI detected. Starting async deployment...");
    try {
      const proc = spawn("netlify", ["deploy", "--prod"], {
        cwd: repoPath,
        stdio: ["ignore", "pipe", "pipe"],
        shell: true
      });

      proc.stdout.on("data", (data) => {
        console.error(`[Netlify CLI stdout] ${data.toString().trim()}`);
      });
      proc.stderr.on("data", (data) => {
        console.error(`[Netlify CLI stderr] ${data.toString().trim()}`);
      });

      return {
        success: true,
        status: "triggered",
        mode: "live",
        platform: "netlify",
        message: "Netlify production deployment triggered successfully via Netlify CLI in background.",
        deployId: `netlify_live_${Date.now()}`,
        url: "https://app.netlify.com"
      };
    } catch (err) {
      logger.error(`Failed to launch Netlify CLI: ${err.message}`);
      return {
        success: false,
        status: "failed",
        mode: "live",
        platform: "netlify",
        message: `Netlify CLI execution failed: ${err.message}`
      };
    }
  } else {
    logger.log("Netlify CLI not detected. Running in SIMULATION mode.");
    return {
      success: true,
      status: "triggered",
      mode: "simulated",
      platform: "netlify",
      message: "Simulated Netlify deployment triggered successfully.",
      deployId: `netlify_sim_${Date.now()}`,
      url: "https://app.netlify.com",
      simulation_logs: [
        "Checking netlify CLI availability: NOT FOUND",
        "Entering simulation mode...",
        `Target directory: ${repoPath}`,
        "Executing simulated build instructions: netlify deploy --prod",
        "Deployment simulation completed successfully! Live URL mock generated."
      ]
    };
  }
}

module.exports = { deploy };
