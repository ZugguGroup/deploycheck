const fs = require("fs");
const path = require("path");
const os = require("os");

const configDir = path.join(os.homedir(), ".deploycheck");
const configPath = path.join(configDir, "config.json");

/**
 * Reads settings from ~/.deploycheck/config.json.
 * Returns empty object if file does not exist or is invalid.
 */
function getConfig() {
  try {
    if (!fs.existsSync(configPath)) {
      return {};
    }
    const rawData = fs.readFileSync(configPath, "utf8");
    return JSON.parse(rawData);
  } catch (error) {
    // Silently fallback to empty object, log warning to stderr
    console.error(`[DeployCheck] Warning: Failed to read config file at ${configPath}:`, error.message);
    return {};
  }
}

/**
 * Writes or updates settings in ~/.deploycheck/config.json.
 */
function setConfig(key, value) {
  try {
    // Ensure directory exists
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }

    const currentConfig = getConfig();
    currentConfig[key] = value;

    fs.writeFileSync(configPath, JSON.stringify(currentConfig, null, 2), "utf8");
  } catch (error) {
    console.error(`[DeployCheck] Error: Failed to write config file at ${configPath}:`, error.message);
    throw error;
  }
}

module.exports = {
  getConfig,
  setConfig
};
