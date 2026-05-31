const { execSync } = require("child_process");
const path = require("path");
const fs = require("fs");

let cachedPythonCmd = undefined;

/**
 * Dynamically detects the available Python command on the system.
 * Caches the result to avoid running shell version checks repeatedly.
 */
function getPythonCommand() {
  if (cachedPythonCmd !== undefined) {
    return cachedPythonCmd;
  }

  // Windows uses 'python'
  if (process.platform === "win32") {
    try {
      execSync("python --version", { stdio: "ignore" });
      cachedPythonCmd = "python";
      return cachedPythonCmd;
    } catch (_) {
      cachedPythonCmd = null;
      return cachedPythonCmd;
    }
  }

  // macOS and Unix prioritize 'python3'
  try {
    execSync("python3 --version", { stdio: "ignore" });
    cachedPythonCmd = "python3";
    return cachedPythonCmd;
  } catch (_) {
    try {
      execSync("python --version", { stdio: "ignore" });
      cachedPythonCmd = "python";
      return cachedPythonCmd;
    } catch (_) {
      cachedPythonCmd = null;
      return cachedPythonCmd;
    }
  }
}

/**
 * Spawns the pyParser.py script to extract imports, string literals, and environment
 * variable accesses from a Python file. Returns parsed JSON or null if python is missing or fails.
 */
function parsePython(filePath) {
  const pythonCmd = getPythonCommand();
  if (!pythonCmd) {
    console.error("[DeployCheck] Warning: Python is not installed. Python files will not be audited.");
    return null;
  }

  const parserPath = path.join(__dirname, "pyParser.py");
  if (!fs.existsSync(filePath)) {
    console.error(`[DeployCheck] Error: Python file to parse does not exist at ${filePath}`);
    return null;
  }

  try {
    // Run Python parser subprocess
    // Wrap paths in quotes to handle directory names with spaces
    const stdout = execSync(`"${pythonCmd}" "${parserPath}" "${filePath}"`, {
      encoding: "utf8",
      maxBuffer: 5 * 1024 * 1024,
      stdio: ["pipe", "pipe", "pipe"] // pipe stderr so we can inspect errors on failure
    });

    return JSON.parse(stdout);
  } catch (err) {
    const stderrOutput = err.stderr ? err.stderr.toString() : "";
    console.error(`[DeployCheck] Error running Python parser for ${filePath}: ${err.message}`);
    if (stderrOutput) {
      console.error(`[DeployCheck] Python stderr:\n${stderrOutput}`);
    }
    return null;
  }
}

module.exports = {
  parsePython,
  getPythonCommand
};
