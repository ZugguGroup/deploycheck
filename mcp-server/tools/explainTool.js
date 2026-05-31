const fs = require("fs");
const path = require("path");
const { analyzeLogs } = require("../utils/logAnalyzer.js");

/**
 * Explains deployment failures by correlates error logs with code changes.
 *
 * @param {string} repoPath - Absolute path to the repository directory.
 * @param {string} logs - Raw build or runtime logs.
 */
async function handleExplain(repoPath, logs) {
  try {
    if (!repoPath) {
      return { success: false, message: "**Error: Missing Repository Path**\n\n> Please provide the `repo_path` argument." };
    }
    if (!logs) {
      return { success: false, message: "**Error: Missing Logs**\n\n> Please provide the `logs` argument." };
    }

    const absoluteRepoPath = path.resolve(repoPath);
    if (!fs.existsSync(absoluteRepoPath)) {
      return { success: false, message: `**Error: Repository Not Found**\n\n> The path \`${absoluteRepoPath}\` does not exist.\n\n**Suggested Fix:** Please verify the directory path and try again.` };
    }

    const analysis = analyzeLogs(absoluteRepoPath, logs);

    const deploycheckDir = path.join(absoluteRepoPath, ".deploycheck");
    if (!fs.existsSync(deploycheckDir)) {
      fs.mkdirSync(deploycheckDir, { recursive: true });
    }
    
    const historyFilePath = path.join(deploycheckDir, "last_analysis.json");
    const historyData = {
      timestamp: new Date().toISOString(),
      analysis: analysis,
      logsSnippet: logs.substring(0, 1000)
    };
    fs.writeFileSync(historyFilePath, JSON.stringify(historyData, null, 2), "utf8");

    let message = "**Failure analysis completed.**\n\n";
    if (analysis.errorDetected) {
      message += `> [!WARNING]\n> **Detected Error:** ${analysis.errorType}\n>\n> ${analysis.explanation}\n\n`;
      message += `**Suggested Fix:**\n${analysis.suggestedFix}`;
    } else {
      message += "> No recognizable failure signatures were detected in the provided logs.";
    }

    return {
      success: true,
      errorDetected: analysis.errorDetected,
      errorType: analysis.errorType,
      explanation: analysis.explanation,
      suggestedFix: analysis.suggestedFix,
      message: message
    };
  } catch (error) {
    return {
      success: false,
      message: `**Unexpected Error During Log Analysis**\n\n> ${error.message}\n\n**Suggested Fix:** Check the server logs or verify the input parameters.`
    };
  }
}

module.exports = { handleExplain };
