const fs = require("fs");
const path = require("path");

/**
 * Scans the codebase for manifest configurations and detects drift against best practices/live limits.
 *
 * @param {string} repoPath - Absolute path to the repository.
 * @returns {object[]} List of detected drifts with patches.
 */
function detectDrifts(repoPath) {
  const drifts = [];

  // 1. Scan for docker-compose.yml memory limits drift
  const composePath = path.join(repoPath, "docker-compose.yml");
  if (fs.existsSync(composePath)) {
    try {
      const content = fs.readFileSync(composePath, "utf8");
      // Match mem_limit: 256m, mem_limit: 256mb, mem_limit: "256m", etc.
      const memLimitMatch = content.match(/mem_limit:\s*["']?([0-9]+)([a-zA-Z]+)["']?/i);
      
      if (memLimitMatch) {
        const val = parseInt(memLimitMatch[1], 10);
        const unit = memLimitMatch[2].toLowerCase();

        // If limit is <= 256m/256mb, suggest upgrade to 512m to prevent OOM crash
        if (val <= 256 && (unit === "m" || unit === "mb")) {
          const matchedText = memLimitMatch[0];
          drifts.push({
            driftDetected: true,
            component: "memoryLimit",
            file: "docker-compose.yml",
            message: "Production memory limit (256MB) is too low and prone to OOM kills. Suggest bumping to 512MB.",
            current: matchedText,
            suggested: "mem_limit: 512m",
            diff: `- ${matchedText}\n+ mem_limit: 512m`,
            patch: {
              action: "replace",
              filePath: "docker-compose.yml", // relative to repoPath
              searchReplace: {
                search: matchedText,
                replace: "mem_limit: 512m"
              }
            }
          });
        }
      }
    } catch (err) {
      console.error(`[DeployCheck SRE] Error parsing docker-compose.yml: ${err.message}`);
    }
  }

  // 2. Scan for package.json startup script drift (node entrypoint check)
  const pkgPath = path.join(repoPath, "package.json");
  if (fs.existsSync(pkgPath)) {
    try {
      const content = fs.readFileSync(pkgPath, "utf8");
      const pkg = JSON.parse(content);
      
      if (pkg.scripts && pkg.scripts.start) {
        const startScript = pkg.scripts.start;
        // If start script runs node server.js, but server.js doesn't exist and index.js does
        if (startScript.includes("server.js") && !fs.existsSync(path.join(repoPath, "server.js")) && fs.existsSync(path.join(repoPath, "index.js"))) {
          const searchString = `"start": "${startScript}"`;
          const replaceScript = startScript.replace("server.js", "index.js");
          const replaceString = `"start": "${replaceScript}"`;

          drifts.push({
            driftDetected: true,
            component: "startupScript",
            file: "package.json",
            message: "package.json startup script references server.js, which does not exist. Suggest updating to index.js.",
            current: searchString,
            suggested: replaceString,
            diff: `- ${searchString}\n+ ${replaceString}`,
            patch: {
              action: "replace",
              filePath: "package.json",
              searchReplace: {
                search: searchString,
                replace: replaceString
              }
            }
          });
        }
      }
    } catch (err) {
      console.error(`[DeployCheck SRE] Error parsing package.json: ${err.message}`);
    }
  }

  return drifts;
}

module.exports = { detectDrifts };
