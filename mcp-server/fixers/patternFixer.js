const fs = require("fs");
const path = require("path");
const { applyFix, makeBackup } = require("./autoPatcher.js");
const { generateConfig } = require("./configGenerator.js");

/**
 * Extracts environment keys from a .env file and generates an outline .env.example content.
 */
function generateExampleEnvContent(envPath) {
  if (!fs.existsSync(envPath)) {
    return "# Required Environment Variables\nPORT=3000\n";
  }
  try {
    const content = fs.readFileSync(envPath, "utf8");
    const lines = content.split(/\r?\n/);
    const exampleLines = [];
    
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        exampleLines.push(line);
        continue;
      }
      if (trimmed.startsWith("#")) {
        exampleLines.push(line);
        continue;
      }
      
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx !== -1) {
        const key = trimmed.slice(0, eqIdx).trim();
        exampleLines.push(`${key}=`);
      } else {
        exampleLines.push(line);
      }
    }
    return exampleLines.join("\n");
  } catch (_) {
    return "# Required Environment Variables\nPORT=3000\n";
  }
}

/**
 * Safely repairs a corrupted .git/config INI file.
 * Resets repositoryformatversion to 0 and removes the [extensions] section.
 */
function repairGitConfig(configPath) {
  if (!fs.existsSync(configPath)) return;

  makeBackup(configPath);
  
  try {
    const content = fs.readFileSync(configPath, "utf8");
    const lines = content.split(/\r?\n/);
    const newLines = [];
    let inExtensions = false;

    for (let line of lines) {
      const trimmed = line.trim();

      // Check if we enter the [extensions] section
      if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
        const sectionName = trimmed.slice(1, -1).trim();
        if (sectionName === "extensions") {
          inExtensions = true;
          continue; // skip the section header
        } else {
          inExtensions = false;
        }
      }

      // Skip config keys inside [extensions]
      if (inExtensions) {
        continue;
      }

      // Modify repositoryformatversion value to 0
      if (trimmed.startsWith("repositoryformatversion")) {
        const eqIdx = line.indexOf("=");
        if (eqIdx !== -1) {
          const prefix = line.slice(0, eqIdx + 1);
          line = `${prefix} 0`;
        }
      }

      newLines.push(line);
    }

    fs.writeFileSync(configPath, newLines.join("\n"), "utf8");
  } catch (err) {
    console.error(`[DeployCheck] Git config repair failed: ${err.message}`);
    throw err;
  }
}

/**
 * Iterates through auto-fixable issues and executes safe disk repairs.
 *
 * @param {object[]} issues - List of issues flagged during code scan.
 * @param {string} rootDir - Root directory path of the codebase to repair.
 * @returns {object} Fix report: { fixed: object[], skipped: object[] }
 */
function applyPatternFixes(issues, rootDir) {
  const fixed = [];
  const skipped = [];

  const fixableIssues = issues.filter((i) => i.autoFixable === true);

  for (const issue of fixableIssues) {
    try {
      const absoluteFilePath = issue.file ? path.join(rootDir, issue.file) : null;

      switch (issue.type) {
        case "ENV_NOT_GITIGNORED": {
          const targetGitignore = path.join(rootDir, ".gitignore");
          applyFix({
            action: "append",
            filePath: targetGitignore,
            content: "\n# Local Environment settings\n.env\n.env.local\n.env.*.local\n"
          });
          fixed.push({ issue, action: "Appended .env ignore rules to .gitignore" });
          break;
        }

        case "GITIGNORE_MISSING_NODE_MODULES": {
          const targetGitignore = path.join(rootDir, ".gitignore");
          applyFix({
            action: "append",
            filePath: targetGitignore,
            content: "\n# Dependencies\nnode_modules/\n"
          });
          fixed.push({ issue, action: "Appended node_modules/ ignore rules to .gitignore" });
          break;
        }

        case "ENV_NO_EXAMPLE": {
          const targetExample = path.join(rootDir, ".env.example");
          const targetEnv = path.join(rootDir, ".env");
          const exampleContent = generateExampleEnvContent(targetEnv);
          applyFix({
            action: "create",
            filePath: targetExample,
            content: exampleContent
          });
          fixed.push({ issue, action: "Generated .env.example file outline" });
          break;
        }

        case "NO_DOCKERIGNORE": {
          const targetDockerignore = path.join(rootDir, ".dockerignore");
          applyFix({
            action: "create",
            filePath: targetDockerignore,
            content: "node_modules/\nbuild/\ndist/\n.next/\n*.log\n.git/\n.deploycheck-backup/\n"
          });
          fixed.push({ issue, action: "Created .dockerignore file with dependencies excluded" });
          break;
        }

        case "HARDCODED_PORT": {
          if (!absoluteFilePath || !fs.existsSync(absoluteFilePath)) {
            skipped.push(issue);
            break;
          }
          
          // Extracts the port number from error message or snippet
          // SuggestedFix format: "Use process.env.PORT || XXXX"
          const match = issue.suggestedFix.match(/\|\|\s*([0-9]+)/);
          const port = match ? match[1] : null;
          
          if (port && issue.snippet) {
            const searchStr = issue.snippet.trim();
            // Replaces e.g. "app.listen(3000);" with "app.listen(process.env.PORT || 3000);"
            const replaceStr = searchStr.replace(new RegExp(`\\b${port}\\b`), `process.env.PORT || ${port}`);
            
            applyFix({
              action: "replace",
              filePath: absoluteFilePath,
              searchReplace: {
                search: searchStr,
                replace: replaceStr
              }
            });
            fixed.push({ issue, action: `Replaced hardcoded port ${port} with process.env.PORT fallback` });
          } else {
            skipped.push(issue);
          }
          break;
        }

        case "MISSING_PROCFILE":
        case "MISSING_GUNICORN_PROCFILE":
        case "MISSING_UVICORN_PROCFILE": {
          const result = generateConfig("Procfile", rootDir);
          applyFix({
            action: "create",
            filePath: result.filePath,
            content: result.content
          });
          fixed.push({ issue, action: "Created Procfile for server launch script" });
          break;
        }

        case "MISSING_VERCEL_CONFIG": {
          const result = generateConfig("vercel.json", rootDir);
          applyFix({
            action: "create",
            filePath: result.filePath,
            content: result.content
          });
          fixed.push({ issue, action: "Created vercel.json template config" });
          break;
        }

        case "MISSING_GUNICORN_DEP": {
          const targetReqs = path.join(rootDir, "requirements.txt");
          applyFix({
            action: "append",
            filePath: targetReqs,
            content: "\ngunicorn\n"
          });
          fixed.push({ issue, action: "Appended gunicorn dependency to requirements.txt" });
          break;
        }

        case "MISSING_UVICORN_DEP": {
          const targetReqs = path.join(rootDir, "requirements.txt");
          applyFix({
            action: "append",
            filePath: targetReqs,
            content: "\nuvicorn\n"
          });
          fixed.push({ issue, action: "Appended uvicorn dependency to requirements.txt" });
          break;
        }

        case "GIT_CONFIG_CORRUPT": {
          const targetConfig = path.join(rootDir, ".git", "config");
          repairGitConfig(targetConfig);
          fixed.push({ issue, action: "Repaired .git/config repository format version and extension blocks" });
          break;
        }

        default:
          skipped.push(issue);
          break;
      }
    } catch (err) {
      console.error(`[DeployCheck] Error applying auto-fix for ${issue.type}: ${err.message}`);
      skipped.push(issue);
    }
  }

  return {
    fixed,
    skipped
  };
}

module.exports = {
  applyPatternFixes
};
