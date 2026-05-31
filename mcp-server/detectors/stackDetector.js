const fs = require("fs");
const path = require("path");

/**
 * Detects the technologies, frameworks, lockfiles, and configuration files of a repository.
 *
 * @param {string} rootDir - The root directory of the repository to scan.
 * @returns {object} Tech stack information: { stacks: string[], hasDocker: boolean, hasDeployConfig: boolean, packageManager: string }
 */
function detectStack(rootDir) {
  const result = {
    stacks: [],
    hasDocker: false,
    hasDeployConfig: false,
    packageManager: "none"
  };

  try {
    if (!fs.existsSync(rootDir)) {
      return result;
    }

    // 1. Dockerfile detection
    const dockerfilePath = path.join(rootDir, "Dockerfile");
    if (fs.existsSync(dockerfilePath)) {
      result.hasDocker = true;
    }

    // 2. Deployment configuration files detection
    const deployConfigs = ["vercel.json", "railway.toml", "render.yaml", "netlify.toml", "fly.toml"];
    for (const config of deployConfigs) {
      if (fs.existsSync(path.join(rootDir, config))) {
        result.hasDeployConfig = true;
        break;
      }
    }

    // 3. Node.js stack detection via package.json
    const packageJsonPath = path.join(rootDir, "package.json");
    if (fs.existsSync(packageJsonPath)) {
      try {
        const packageJsonData = fs.readFileSync(packageJsonPath, "utf8");
        const pkg = JSON.parse(packageJsonData);
        const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };

        // Framework checks
        if (deps["next"]) {
          result.stacks.push("nextjs");
        } else if (deps["react"]) {
          result.stacks.push("react");
        }

        if (deps["vite"]) {
          result.stacks.push("vite");
        }

        if (deps["express"]) {
          result.stacks.push("express");
        } else if (deps["fastify"]) {
          result.stacks.push("fastify");
        }

        if (deps["nuxt"]) {
          result.stacks.push("nuxt");
        }

        if (deps["svelte"] || deps["@sveltejs/kit"]) {
          result.stacks.push("svelte");
        }

        // Catch-all nodejs stack label if no specific framework is found
        if (result.stacks.length === 0) {
          result.stacks.push("nodejs");
        }
      } catch (err) {
        console.error(`[DeployCheck] Error parsing package.json in stack detector: ${err.message}`);
        result.stacks.push("nodejs"); // fallback
      }

      // PackageManager detection
      if (fs.existsSync(path.join(rootDir, "package-lock.json"))) {
        result.packageManager = "npm";
      } else if (fs.existsSync(path.join(rootDir, "yarn.lock"))) {
        result.packageManager = "yarn";
      } else if (fs.existsSync(path.join(rootDir, "pnpm-lock.yaml"))) {
        result.packageManager = "pnpm";
      } else if (fs.existsSync(path.join(rootDir, "bun.lockb"))) {
        result.packageManager = "bun";
      } else {
        result.packageManager = "npm"; // Default fallback for Node
      }
    }

    // 4. Python stack detection via requirements.txt or pyproject.toml
    const reqTxtPath = path.join(rootDir, "requirements.txt");
    const pyprojectPath = path.join(rootDir, "pyproject.toml");
    let isPython = false;

    if (fs.existsSync(reqTxtPath)) {
      isPython = true;
      try {
        const reqs = fs.readFileSync(reqTxtPath, "utf8").toLowerCase();
        if (reqs.includes("flask")) result.stacks.push("flask");
        if (reqs.includes("fastapi")) result.stacks.push("fastapi");
        if (reqs.includes("django")) result.stacks.push("django");
      } catch (err) {
        console.error(`[DeployCheck] Error reading requirements.txt: ${err.message}`);
      }
      if (result.packageManager === "none") {
        result.packageManager = "pip";
      }
    }

    if (fs.existsSync(pyprojectPath)) {
      isPython = true;
      try {
        const content = fs.readFileSync(pyprojectPath, "utf8").toLowerCase();
        if (content.includes("flask")) result.stacks.push("flask");
        if (content.includes("fastapi")) result.stacks.push("fastapi");
        if (content.includes("django")) result.stacks.push("django");
        
        if (content.includes("poetry")) {
          if (result.packageManager === "none" || result.packageManager === "pip") {
            result.packageManager = "poetry";
          }
        } else if (content.includes("pipenv")) {
          if (result.packageManager === "none" || result.packageManager === "pip") {
            result.packageManager = "pipenv";
          }
        }
      } catch (err) {
        console.error(`[DeployCheck] Error reading pyproject.toml: ${err.message}`);
      }
    }

    // If python files exist but no package files, scan file list later or tag general python
    if (isPython && result.stacks.length === 0) {
      result.stacks.push("python");
    }

    // 5. Other languages
    if (fs.existsSync(path.join(rootDir, "go.mod"))) {
      result.stacks.push("go");
      result.packageManager = "go-modules";
    }

    if (fs.existsSync(path.join(rootDir, "Cargo.toml"))) {
      result.stacks.push("rust");
      result.packageManager = "cargo";
    }

    if (fs.existsSync(path.join(rootDir, "pubspec.yaml"))) {
      result.stacks.push("flutter");
      result.packageManager = "pub";
    }
  } catch (err) {
    console.error(`[DeployCheck] General error in detectStack: ${err.message}`);
  }

  // Deduplicate stacks just in case
  result.stacks = [...new Set(result.stacks)];

  return result;
}

module.exports = {
  detectStack
};
