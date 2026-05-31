const https = require("https");
const { getConfig } = require("../utils/config.js");
const logger = require("../utils/logger.js");

function triggerWebhook(url) {
  return new Promise((resolve, reject) => {
    try {
      const req = https.request(url, { method: "POST" }, (res) => {
        let body = "";
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(body);
          } else {
            reject(new Error(`HTTP Status ${res.statusCode}: ${body}`));
          }
        });
      });
      req.on("error", (err) => reject(err));
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

async function deploy(repoPath) {
  logger.log(`Initiating Render deployment for: ${repoPath}`);
  
  const config = getConfig();
  const webhookUrl = config.renderWebhookUrl;

  if (webhookUrl) {
    logger.log("Render Deploy Webhook URL detected. Triggering webhook...");
    try {
      await triggerWebhook(webhookUrl);
      return {
        success: true,
        status: "triggered",
        mode: "live",
        platform: "render",
        message: "Render deployment triggered successfully via deploy webhook.",
        deployId: `render_live_${Date.now()}`,
        url: "https://dashboard.render.com"
      };
    } catch (err) {
      logger.error(`Render webhook trigger failed: ${err.message}`);
      return {
        success: false,
        status: "failed",
        mode: "live",
        platform: "render",
        message: `Render Webhook deployment failed: ${err.message}`
      };
    }
  } else {
    logger.log("Render Webhook URL not configured. Running in SIMULATION mode.");
    return {
      success: true,
      status: "triggered",
      mode: "simulated",
      platform: "render",
      message: "Simulated Render deployment triggered successfully.",
      deployId: `render_sim_${Date.now()}`,
      url: "https://dashboard.render.com",
      simulation_logs: [
        "Checking Render Webhook URL: NOT CONFIGURED",
        "Entering Render simulation mode...",
        "Simulating HTTP POST to Render deployment hook URL",
        "Deployment simulation completed successfully!"
      ]
    };
  }
}

module.exports = { deploy };
