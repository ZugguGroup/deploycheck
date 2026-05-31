const fs = require("fs");
const path = require("path");

/**
 * Generates deployment configuration files based on the stack detected in a repository.
 *
 * @param {string} configType - The target configuration file type (e.g. 'Procfile', 'Dockerfile').
 * @param {string} rootDir - Repository root directory path.
 * @returns {object} File result: { filePath: string, content: string }
 */
function generateConfig(configType, rootDir) {
  const templatesDir = path.join(__dirname, "../templates");

  const hasPackageJson = fs.existsSync(path.join(rootDir, "package.json"));
  const hasRequirements = fs.existsSync(path.join(rootDir, "requirements.txt"));

  let templateFileName = "";
  let targetFileName = "";
  let content = "";

  switch (configType) {
    case "vercel.json":
      templateFileName = "vercel.json";
      targetFileName = "vercel.json";
      break;
    case "railway.toml":
      templateFileName = "railway.toml";
      targetFileName = "railway.toml";
      break;
    case "render.yaml":
      templateFileName = "render.yaml";
      targetFileName = "render.yaml";
      break;
    case "netlify.toml":
      templateFileName = "netlify.toml";
      targetFileName = "netlify.toml";
      break;

    case "Procfile":
      targetFileName = "Procfile";
      if (hasPackageJson) {
        let startCmd = "node index.js";
        try {
          const pkgContent = fs.readFileSync(path.join(rootDir, "package.json"), "utf8");
          const pkg = JSON.parse(pkgContent);
          if (pkg.scripts && pkg.scripts.start) {
            startCmd = "npm run start";
          } else if (pkg.main) {
            startCmd = `node ${pkg.main}`;
          }
        } catch (_) {}
        content = `web: ${startCmd}\n`;
      } else if (hasRequirements) {
        let isFastApi = false;
        try {
          const reqs = fs.readFileSync(path.join(rootDir, "requirements.txt"), "utf8").toLowerCase();
          if (reqs.includes("fastapi")) {
            isFastApi = true;
          }
        } catch (_) {}

        if (isFastApi) {
          content = "web: uvicorn main:app --host 0.0.0.0 --port $PORT\n";
        } else {
          content = "web: gunicorn app:app\n";
        }
      } else {
        content = "web: node index.js\n";
      }
      break;

    case "Dockerfile":
      targetFileName = "Dockerfile";
      if (hasPackageJson) {
        templateFileName = "Dockerfile.node";
      } else if (hasRequirements) {
        templateFileName = "Dockerfile.python";
      } else {
        templateFileName = "Dockerfile.node";
      }
      break;

    case ".dockerignore":
      targetFileName = ".dockerignore";
      content = "node_modules/\nbuild/\ndist/\n.next/\n*.log\n.git/\n.deploycheck-backup/\n";
      break;

    default:
      throw new Error(`Unknown config type to generate: ${configType}`);
  }

  // Load from template file if not generated dynamically
  if (!content && templateFileName) {
    const templatePath = path.join(templatesDir, templateFileName);
    if (fs.existsSync(templatePath)) {
      content = fs.readFileSync(templatePath, "utf8");
    } else {
      // Fallback defaults in case template is missing
      if (configType === "vercel.json") {
        content = JSON.stringify({ version: 2 }, null, 2);
      } else {
        content = "# Deployment configuration settings\n";
      }
    }
  }

  return {
    filePath: path.join(rootDir, targetFileName),
    content
  };
}

module.exports = {
  generateConfig
};
