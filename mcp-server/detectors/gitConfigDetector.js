const fs = require("fs");
const path = require("path");

/**
 * Parses a standard git config file (INI format).
 */
function parseGitConfig(content) {
  const config = {};
  let currentSection = null;
  const lines = content.split(/\r?\n/);
  
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith(";")) continue;
    
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      currentSection = trimmed.slice(1, -1).trim();
      config[currentSection] = config[currentSection] || {};
    } else if (currentSection) {
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx !== -1) {
        const key = trimmed.slice(0, eqIdx).trim();
        const value = trimmed.slice(eqIdx + 1).trim();
        config[currentSection][key] = value;
      }
    }
  }
  return config;
}

/**
 * Scans .git/config for corruption and conflicting multi-agent extensions.
 *
 * @param {string} rootDir - Repository root path.
 * @returns {object[]} Array of Issue objects.
 */
function detectGitConfigIssues(rootDir) {
  const issues = [];
  const gitDirPath = path.join(rootDir, ".git");

  // 1. Check if git repo is initialized
  if (!fs.existsSync(gitDirPath)) {
    issues.push({
      type: "NO_GIT_REPO",
      severity: "info",
      detector: "gitConfigDetector",
      file: null,
      line: null,
      message: "Project is not initialized as a Git repository (no .git folder found).",
      snippet: null,
      autoFixable: false,
      suggestedFix: "Run 'git init' to track project changes and configure version controls."
    });
    return issues;
  }

  const configPath = path.join(gitDirPath, "config");
  if (!fs.existsSync(configPath)) {
    return issues;
  }

  try {
    const content = fs.readFileSync(configPath, "utf8");
    const parsed = parseGitConfig(content);

    const core = parsed["core"] || {};
    const extensions = parsed["extensions"] || {};

    const formatVersion = core["repositoryformatversion"];
    const hasExtensions = Object.keys(extensions).length > 0;

    // 2. Check for GIT_CONFIG_CORRUPT
    // Clashing assistants like Claude Code and Antigravity can write conflicting repositoryformatversion = 1 with extensions
    if (formatVersion === "1" && hasExtensions) {
      issues.push({
        type: "GIT_CONFIG_CORRUPT",
        severity: "critical",
        detector: "gitConfigDetector",
        file: ".git/config",
        line: 1,
        message: "Git configuration corruption: 'repositoryformatversion' is set to 1 with active extensions.",
        snippet: `[core]\nrepositoryformatversion = 1\n[extensions]`,
        autoFixable: true,
        suggestedFix: "Set 'repositoryformatversion = 0' and remove the '[extensions]' block to reset config to git defaults."
      });
    }

    // 3. Check for GIT_CONFIG_WORKTREE
    if (extensions["worktreeConfig"] === "true") {
      issues.push({
        type: "GIT_CONFIG_WORKTREE",
        severity: "warning",
        detector: "gitConfigDetector",
        file: ".git/config",
        line: 1,
        message: "Git configuration has 'extensions.worktreeConfig' enabled, which can disrupt tool syncs.",
        snippet: "worktreeConfig = true",
        autoFixable: false,
        suggestedFix: "Remove 'worktreeConfig = true' from your .git/config if multiple agents are modifying files."
      });
    }
  } catch (err) {
    console.error(`[DeployCheck] Error parsing .git/config: ${err.message}`);
  }

  return issues;
}

module.exports = {
  detectGitConfigIssues
};
