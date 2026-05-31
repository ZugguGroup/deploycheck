const fs = require("fs");
const path = require("path");
const ignore = require("ignore");

/**
 * Recursively scans files in a directory, respecting .gitignore, default ignores, and file size limits.
 *
 * @param {string} rootDir - The root directory to scan.
 * @param {object} options - Optional scan settings.
 * @param {string[]} options.extensions - Array of file extensions to include (e.g. ['.js', '.py']).
 * @param {number} options.maxFileSize - Max size of files in bytes (default 1MB).
 * @returns {Array} Scanned file objects: { relativePath, absolutePath, content, extension, sizeBytes }
 */
function scanFiles(rootDir, options = {}) {
  const maxFileSize = options.maxFileSize || 1024 * 1024; // Default 1MB
  const targetExtensions = options.extensions || null;

  const ig = ignore();

  // Common directories to skip regardless of .gitignore
  const defaultSkipDirs = new Set([
    "node_modules",
    ".git",
    "dist",
    "build",
    ".next",
    "__pycache__",
    ".venv",
    "venv",
    "env",
    "out",
    "target",
    "bin",
    "obj"
  ]);

  // Common binary and static asset extensions to skip
  const binaryExtensions = new Set([
    ".png",
    ".jpg",
    ".jpeg",
    ".gif",
    ".webp",
    ".ico",
    ".pdf",
    ".zip",
    ".gz",
    ".tar",
    ".rar",
    ".7z",
    ".mp4",
    ".mp3",
    ".wav",
    ".db",
    ".sqlite",
    ".sqlite3",
    ".exe",
    ".dll",
    ".so",
    ".dylib",
    ".ttf",
    ".woff",
    ".woff2",
    ".eot",
    ".svg"
  ]);

  // Load root .gitignore
  const gitignorePath = path.join(rootDir, ".gitignore");
  if (fs.existsSync(gitignorePath)) {
    try {
      const gitignoreContent = fs.readFileSync(gitignorePath, "utf8");
      ig.add(gitignoreContent);
    } catch (err) {
      console.error(`[DeployCheck] Error reading .gitignore: ${err.message}`);
    }
  }

  const results = [];

  function traverse(currentDir) {
    let entries;
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch (err) {
      console.error(`[DeployCheck] Error reading directory ${currentDir}: ${err.message}`);
      return;
    }

    for (const entry of entries) {
      const entryAbsolutePath = path.join(currentDir, entry.name);
      const entryRelativePath = path.relative(rootDir, entryAbsolutePath).replace(/\\/g, "/");

      if (entry.isDirectory()) {
        // Skip default ignored directories
        if (defaultSkipDirs.has(entry.name)) {
          continue;
        }

        // Skip ignored directories in gitignore (trailing slash matches directory rules in ignore package)
        const checkDir = entryRelativePath + "/";
        if (ig.ignores(checkDir)) {
          continue;
        }

        traverse(entryAbsolutePath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();

        // Skip binary files
        if (binaryExtensions.has(ext)) {
          continue;
        }

        // Skip if ignored by gitignore
        if (ig.ignores(entryRelativePath)) {
          continue;
        }

        // Skip if not in target extensions
        if (targetExtensions && !targetExtensions.includes(ext)) {
          continue;
        }

        try {
          const stats = fs.statSync(entryAbsolutePath);

          // Skip files exceeding max file size
          if (stats.size > maxFileSize) {
            continue;
          }

          const content = fs.readFileSync(entryAbsolutePath, "utf8");
          results.push({
            relativePath: entryRelativePath,
            absolutePath: entryAbsolutePath,
            content,
            extension: ext,
            sizeBytes: stats.size
          });
        } catch (err) {
          console.error(`[DeployCheck] Error reading file ${entryRelativePath}: ${err.message}`);
        }
      }
    }
  }

  if (fs.existsSync(rootDir)) {
    traverse(rootDir);
  }

  return results;
}

module.exports = {
  scanFiles
};
