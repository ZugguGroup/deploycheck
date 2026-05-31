const fs = require("fs");
const path = require("path");
const { detectDrifts } = require("../scoring/reconciliationEngine.js");

/**
 * Handles environment/configuration drift audits.
 *
 * @param {string} repoPath - Absolute path to the repository directory.
 */
async function handleReconcile(repoPath) {
  try {
    if (!repoPath) {
      return {
        success: false,
        message: "**Error: Missing Repository Path**\n\n> Please provide the `repo_path` argument so I know which directory to scan."
      };
    }

    const absoluteRepoPath = path.resolve(repoPath);
    if (!fs.existsSync(absoluteRepoPath)) {
      return {
        success: false,
        message: `**Error: Repository Not Found**\n\n> The path \`${absoluteRepoPath}\` does not exist.\n\n**Suggested Fix:** Please verify the directory path and try again.`
      };
    }

    const drifts = detectDrifts(absoluteRepoPath);

    let message = "Drift analysis complete. No configuration drifts detected.";
    if (drifts.length > 0) {
      message = `**Drift analysis complete.** Found ${drifts.length} configuration drifts requiring reconciliation.\n\n`;
      message += `> [!IMPORTANT]\n> Please review the patches and apply manually or approve for the SRE agent to execute (Human-in-the-Loop).\n\n`;
      message += `**To apply this fix, you can run:**\n`;
      message += "```bash\n# Apply the recommended patch\ngit apply .deploycheck/fix.patch\n```\n";
    }

    return {
      success: true,
      totalDrifts: drifts.length,
      drifts: drifts,
      message: message
    };
  } catch (error) {
    return {
      success: false,
      message: `**Unexpected Error During Reconciliation**\n\n> ${error.message}\n\n**Suggested Fix:** Check the server logs or verify the configuration files are formatted correctly.`
    };
  }
}

module.exports = { handleReconcile };
