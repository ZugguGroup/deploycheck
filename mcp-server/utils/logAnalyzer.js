const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

// Load external signatures config
const signaturesPath = path.join(__dirname, "signatures.json");
let errorSignatures = [];
try {
  if (fs.existsSync(signaturesPath)) {
    errorSignatures = JSON.parse(fs.readFileSync(signaturesPath, "utf8"));
  }
} catch (err) {
  console.error(`[DeployCheck SRE] Failed to load signatures: ${err.message}`);
}

/**
 * Runs a git command and returns output, or null if it fails/not a git repo.
 *
 * @param {string} repoPath - Path to repo.
 * @param {number} commits - Depth of commits to inspect.
 */
function getGitDiff(repoPath, commits = 5) {
  try {
    // Check if git repository is initialized
    execSync("git rev-parse --is-inside-work-tree", { cwd: repoPath, stdio: "ignore" });
    // Retrieve the diff
    const diff = execSync(`git diff HEAD~${commits} HEAD --unified=0`, { cwd: repoPath, encoding: "utf8" });
    return diff;
  } catch (_) {
    return null;
  }
}

/**
 * Extracts imports/requires added in a git diff string.
 */
function extractAddedImports(diffText) {
  const imports = [];
  if (!diffText) return imports;

  const lines = diffText.split("\n");
  for (const line of lines) {
    if (line.startsWith("+") && !line.startsWith("+++")) {
      // Match require('pkg') or import ... from 'pkg'
      const reqMatch = line.match(/require\s*\(\s*['"]([^'"]+)['"]\s*\)/);
      const impMatch = line.match(/import\s+.*?from\s+['"]([^'"]+)['"]/);
      
      if (reqMatch) imports.push(reqMatch[1]);
      else if (impMatch) imports.push(impMatch[1]);
    }
  }
  return imports;
}

/**
 * Audits raw logs and matches error patterns with recent code changes.
 *
 * @param {string} repoPath - Absolute path to codebase.
 * @param {string} logs - Raw build or runtime logs.
 * @param {number} [maxCommits] - Default git history depth.
 * @returns {object} Diagnostic report.
 */
function analyzeLogs(repoPath, logs, maxCommits = 5) {
  if (!logs) {
    return {
      errorDetected: false,
      explanation: "No log content was provided for analysis."
    };
  }

  let errorType = "UNKNOWN";
  let explanation = "Could not identify a standard deployment failure signature in logs.";
  let suggestedFix = "Examine the container runtime logs and check platform configuration files.";

  // 1. Evaluate external signatures list
  for (const sig of errorSignatures) {
    const rx = new RegExp(sig.regex, "i");
    if (rx.test(logs)) {
      errorType = sig.type;
      explanation = sig.explanation;
      suggestedFix = sig.suggestedFix;
      break;
    }
  }

  // 2. Fallback check for missing dependency (dynamic import heuristics)
  if (errorType === "UNKNOWN") {
    const jsModuleMatch = logs.match(/Cannot find module ['"]([^'"]+)['"]/i);
    const pyModuleMatch = logs.match(/No module named ['"]([^'"]+)['"]/i) || logs.match(/ModuleNotFoundError:\s*No\s*module\s*named\s*['"]?([a-zA-Z0-9_-]+)['"]?/i);

    const missingModule = jsModuleMatch ? jsModuleMatch[1] : (pyModuleMatch ? pyModuleMatch[1] : null);

    if (missingModule) {
      errorType = "MISSING_DEPENDENCY";
      explanation = `Your application crashed because it could not resolve the dependency: '${missingModule}'.`;
      suggestedFix = `Add '${missingModule}' to your dependency manifest (package.json or requirements.txt).`;

      // Heuristic depth expansion:
      // Loop from initial maxCommits up to twice that depth (e.g. 5, then 10) to search for addition of dependency import statement
      let targetDiff = null;
      let found = false;
      const depths = [maxCommits, maxCommits * 2, maxCommits * 3];

      for (const depth of depths) {
        const diffText = getGitDiff(repoPath, depth);
        if (diffText) {
          const addedImports = extractAddedImports(diffText);
          if (addedImports.includes(missingModule) || diffText.includes(missingModule)) {
            targetDiff = diffText;
            found = true;
            break;
          }
        }
      }

      if (found && targetDiff) {
        explanation = `Your deployment failed because the new commit added a dependency ('${missingModule}') not declared in the project manifest.`;
      }
    }
  }

  return {
    errorDetected: errorType !== "UNKNOWN",
    errorType,
    explanation,
    suggestedFix
  };
}

module.exports = {
  analyzeLogs,
  extractAddedImports
};
