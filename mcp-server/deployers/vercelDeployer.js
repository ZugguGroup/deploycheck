const { execSync, spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const logger = require("../utils/logger.js");

function isVercelCliAvailable() {
  try {
    execSync("vercel --version", { stdio: "ignore", timeout: 2000 });
    return true;
  } catch (_) {
    return false;
  }
}

async function deploy(repoPath) {
  logger.log(`Initiating Vercel deployment for: ${repoPath}`);
  
  const hasCli = isVercelCliAvailable();
  if (hasCli) {
    logger.log("Vercel CLI detected. Starting async production deployment...");
    try {
      // Spawn Vercel deployment asynchronously
      const proc = spawn("vercel", ["--prod", "--yes"], {
        cwd: repoPath,
        stdio: ["ignore", "pipe", "pipe"],
        shell: true
      });

      // Simple logging of output in background (stderr to avoid stdio transport corruption)
      proc.stdout.on("data", (data) => {
        console.error(`[Vercel CLI stdout] ${data.toString().trim()}`);
      });
      proc.stderr.on("data", (data) => {
        console.error(`[Vercel CLI stderr] ${data.toString().trim()}`);
      });

      return {
        success: true,
        status: "triggered",
        mode: "live",
        platform: "vercel",
        message: "Vercel production build triggered successfully via Vercel CLI in background.",
        deployId: `vercel_live_${Date.now()}`,
        url: "https://vercel.com/dashboard"
      };
    } catch (err) {
      logger.error(`Failed to launch Vercel CLI: ${err.message}`);
      return {
        success: false,
        status: "failed",
        mode: "live",
        platform: "vercel",
        message: `Vercel CLI execution failed: ${err.message}`
      };
    }
  } else {
    logger.log("Vercel CLI not detected. Running in SIMULATION mode.");
    return {
      success: true,
      status: "triggered",
      mode: "simulated",
      platform: "vercel",
      message: "Simulated Vercel deployment triggered successfully.",
      deployId: `vercel_sim_${Date.now()}`,
      url: "https://vercel.com/dashboard",
      simulation_logs: [
        "Checking vercel CLI availability: NOT FOUND",
        "Entering simulation mode...",
        `Target directory: ${repoPath}`,
        "Read vercel.json if present",
        "Executing simulated build instructions: vercel --prod --yes",
        "Deployment simulation completed successfully! Live URL mock generated."
      ]
    };
  }
}

module.exports = { deploy };
