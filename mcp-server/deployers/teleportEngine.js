const https = require("https");
const { URL } = require("url");
const { getConfig } = require("../utils/config.js");
const logger = require("../utils/logger.js");

const cache = new Map();
const CACHE_TTL_MS = 5000;

function getCached(key) {
  const cached = cache.get(key);
  if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
    return cached.data;
  }
  return null;
}

function setCache(key, data) {
  cache.set(key, { data, timestamp: Date.now() });
}

function fetchPlatformApi(apiUrl, token) {
  return new Promise((resolve, reject) => {
    try {
      const parsedUrl = new URL(apiUrl);
      const options = {
        method: "GET",
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || (parsedUrl.protocol === "https:" ? 443 : 80),
        path: parsedUrl.pathname + parsedUrl.search,
        headers: {
          "Authorization": `Bearer ${token}`,
          "Accept": "application/json"
        }
      };

      const req = https.request(options, (res) => {
        let body = "";
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(JSON.parse(body));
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

/**
 * Queries the environment status, logs, or metrics from live PaaS or fallbacks to simulations.
 *
 * @param {string} repoPath - Codebase root directory.
 * @param {string} queryType - "status" | "logs" | "metrics".
 * @param {string} [serviceName] - Service name to query.
 * @param {number} [limit] - Log lines count.
 * @returns {object} Query response payload.
 */
async function queryEnvironment(repoPath, queryType, serviceName, limit = 10) {
  const cacheKey = `${repoPath}:${queryType}:${serviceName || 'all'}:${limit}`;
  const cachedData = getCached(cacheKey);
  if (cachedData) {
    logger.log(`Returning cached environment data for ${queryType} (TTL 5s)`);
    return cachedData;
  }

  logger.log(`Performing live environment teleportation query: ${queryType} for service: ${serviceName || "all"}`);

  const config = getConfig();
  const dokployUrl = config.dokployUrl;
  const dokployToken = process.env.DEPLOYCHECK_API_KEY || config.dokployToken;

  const isLive = dokployUrl && dokployToken;

  if (isLive) {
    logger.log("Dokploy credentials found. Querying live API...");
    try {
      let endpoint = `${dokployUrl}/api/v1/project/status`;
      if (queryType === "logs") {
        endpoint = `${dokployUrl}/api/v1/project/logs?service=${serviceName || ""}&limit=${limit}`;
      } else if (queryType === "metrics") {
        endpoint = `${dokployUrl}/api/v1/project/metrics?service=${serviceName || ""}`;
      }

      const resData = await fetchPlatformApi(endpoint, dokployToken);
      const result = {
        success: true,
        mode: "live",
        platform: "dokploy",
        queryType,
        data: resData
      };
      setCache(cacheKey, result);
      return result;
    } catch (err) {
      logger.error(`Live environment query failed: ${err.message}`);
      throw err;
    }
  } else {
    logger.log("Dokploy credentials missing. Returning simulated infrastructure readouts.");
    
    let simulatedData = {};
    const targetService = serviceName || "auth-service";

    if (queryType === "status") {
      simulatedData = {
        services: [
          {
            name: "auth-service",
            replicas: "2/2",
            status: "RUNNING",
            cpu: "14%",
            memory: "156MB / 512MB"
          },
          {
            name: "gateway-service",
            replicas: "1/1",
            status: "RUNNING",
            cpu: "5%",
            memory: "88MB / 256MB"
          },
          {
            name: "payment-agent",
            replicas: "1/1",
            status: "RUNNING",
            cpu: "22%",
            memory: "280MB / 512MB"
          }
        ]
      };
    } else if (queryType === "logs") {
      simulatedData = {
        service: targetService,
        logs: [
          "2026-05-31T17:30:00Z [SYSTEM] Initializing service container...",
          `2026-05-31T17:30:02Z [CONNECT] Connecting to database: mongodb://production-db:27017/${targetService}`,
          "2026-05-31T17:30:04Z [CONNECT] MongoDB connection successful.",
          "2026-05-31T17:30:05Z [SUCCESS] Express server listening on port 3000.",
          "2026-05-31T17:31:10Z [SUCCESS] Verified auth token for user: usr_987654.",
          "2026-05-31T17:32:15Z [SUCCESS] Telemetry event pushed to analytics stream."
        ].slice(-limit)
      };
    } else if (queryType === "metrics") {
      simulatedData = {
        service: targetService,
        cpu_percentage: 14,
        memory_mb: 156,
        memory_limit_mb: 512,
        network_io: { rx: "4.5MB", tx: "2.1MB" },
        disk_io: { read: "120KB/s", write: "85KB/s" }
      };
    }

    const result = {
      success: true,
      mode: "simulated",
      platform: config.defaultPlatform || "dokploy",
      queryType,
      data: simulatedData
    };
    setCache(cacheKey, result);
    return result;
  }
}

module.exports = {
  queryEnvironment
};
