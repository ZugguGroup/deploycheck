const fs = require("fs");
const path = require("path");

/**
 * Creates a safety backup (.deploycheck-backup) of a file before modifying it.
 * Preserves the original file state before any DeployCheck patches are applied.
 */
function makeBackup(filePath) {
  if (fs.existsSync(filePath)) {
    const backupPath = filePath + ".deploycheck-backup";
    // Only copy if backup doesn't already exist (preserves original codebase state)
    if (!fs.existsSync(backupPath)) {
      try {
        fs.copyFileSync(filePath, backupPath);
      } catch (err) {
        console.error(`[DeployCheck] Backup failed for file ${filePath}: ${err.message}`);
      }
    }
  }
}

/**
 * Safely applies modifications to files on disk, ensuring directories are created and backups are captured.
 *
 * @param {object} params - Fix parameters.
 * @param {string} params.action - The fix action: 'create' | 'append' | 'replace'.
 * @param {string} params.filePath - Absolute path of target file.
 * @param {string} [params.content] - Text content for 'create' or 'append' actions.
 * @param {object} [params.searchReplace] - Search and replacement target for 'replace' action.
 * @param {string} params.searchReplace.search - String to be replaced in the file.
 * @param {string} params.searchReplace.replace - New string value to insert.
 */
function applyFix({ action, filePath, content, searchReplace }) {
  const dirPath = path.dirname(filePath);

  if (action === "create") {
    // Avoid overwriting developer configuration files if already present
    if (fs.existsSync(filePath)) {
      return;
    }
    
    // Ensure parent directories exist
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
    fs.writeFileSync(filePath, content || "", "utf8");
  } 
  
  else if (action === "append") {
    // If file doesn't exist, create it instead
    if (!fs.existsSync(filePath)) {
      if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
      }
      fs.writeFileSync(filePath, content || "", "utf8");
      return;
    }

    // Capture backup before appending
    makeBackup(filePath);
    fs.appendFileSync(filePath, content || "", "utf8");
  } 
  
  else if (action === "replace") {
    if (!fs.existsSync(filePath)) {
      throw new Error(`File to patch does not exist: ${filePath}`);
    }

    // Capture backup before modifying
    makeBackup(filePath);
    
    let fileContent = fs.readFileSync(filePath, "utf8");
    if (searchReplace && typeof searchReplace.search === "string") {
      if (!fileContent.includes(searchReplace.search)) {
        throw new Error(`Target content not found in file: "${searchReplace.search}"`);
      }
      
      fileContent = fileContent.replace(searchReplace.search, searchReplace.replace);
      fs.writeFileSync(filePath, fileContent, "utf8");
    }
  }
}

module.exports = {
  applyFix,
  makeBackup
};
