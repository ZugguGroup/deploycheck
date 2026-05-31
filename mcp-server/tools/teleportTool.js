const fs = require("fs");
const path = require("path");
const { queryEnvironment } = require("../deployers/teleportEngine.js");

/**
 * Handles environment/infrastructure query requests.
 *
 * @param {string} repoPath - Absolute path to the repository directory.
 * @param {string} queryType - The query type ("status" | "logs" | "metrics").
 * @param {string} [serviceName] - Target microservice name.
 * @param {number} [limit] - Log lines count limit.
 */
async function handleTeleport(repoPath, queryType, serviceName, limit) {
  try {
    if (!repoPath) {
      return { success: false, message: "**Error: Missing Repository Path**\n\n> Please provide the `repo_path` argument." };
    }
    if (!queryType) {
      return { success: false, message: "**Error: Missing Query Type**\n\n> Please provide the `query_type` argument." };
    }

    const absoluteRepoPath = path.resolve(repoPath);
    if (!fs.existsSync(absoluteRepoPath)) {
      return { success: false, message: `**Error: Repository Not Found**\n\n> The path \`${absoluteRepoPath}\` does not exist.\n\n**Suggested Fix:** Please verify the directory path and try again.` };
    }

    const result = await queryEnvironment(absoluteRepoPath, queryType, serviceName, limit);
    return result;
  } catch (error) {
    return {
      success: false,
      message: `**Teleportation Failed**\n\n> Could not fetch live data: ${error.message}\n\n**Suggested Fix:** Verify your cloud provider API keys and network connection.`
    };
  }
}

module.exports = { handleTeleport };
