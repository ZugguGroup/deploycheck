const https = require("https");
const { URL } = require("url");
const { getConfig } = require("../utils/config.js");
const logger = require("../utils/logger.js");

function triggerDokployApi(apiUrl, token) {
  return new Promise((resolve, reject) => {
    try {
      const parsedUrl = new URL(apiUrl);
      const options = {
        method: "POST",
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || (parsedUrl.protocol === "https:" ? 443 : 80),
        path: parsedUrl.pathname + parsedUrl.search,
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        }
      };

      const req = https.request(options, (res) => {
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
      req.write(JSON.stringify({}));
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

async function deploy(repoPath) {
  logger.log(`Initiating Dokploy deployment for: ${repoPath}`);

  const config = getConfig();
  const dokployUrl = config.dokployUrl;
  const dokployToken = config.dokployToken;

  if (dokployUrl && dokployToken) {
    logger.log("Dokploy credentials detected in configuration. Triggering live deployment API...");
    try {
      await triggerDokployApi(dokployUrl, dokployToken);
      return {
        success: true,
        status: "triggered",
        mode: "live",
        platform: "dokploy",
        message: "Dokploy container deployment triggered successfully via API.",
        deployId: `dokploy_live_${Date.now()}`,
        url: dokployUrl
      };
    } catch (err) {
      logger.error(`Dokploy API request failed: ${err.message}`);
      return {
        success: false,
        status: "failed",
        mode: "live",
        platform: "dokploy",
        message: `Dokploy API request failed: ${err.message}`
      };
    }
  } else {
    logger.log("Dokploy credentials missing in config. Running in SIMULATION mode.");
    return {
      success: true,
      status: "triggered",
      mode: "simulated",
      platform: "dokploy",
      message: "Simulated Dokploy deployment triggered successfully.",
      deployId: `dokploy_sim_${Date.now()}`,
      url: "http://localhost:3000",
      simulation_logs: [
        "Checking Dokploy URL and Token: NOT CONFIGURED",
        "Entering Dokploy simulation mode...",
        "Simulating Dokploy build step-by-step: Railpack packaging...",
        "Dokploy deployment simulation completed successfully!"
      ]
    };
  }
}

module.exports = { deploy };
