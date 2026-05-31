const fs = require("fs");
const path = require("path");

const vercelDeployer = require("../deployers/vercelDeployer.js");
const railwayDeployer = require("../deployers/railwayDeployer.js");
const renderDeployer = require("../deployers/renderDeployer.js");
const netlifyDeployer = require("../deployers/netlifyDeployer.js");
const dokployDeployer = require("../deployers/dokployDeployer.js");

/**
 * Triggers codebase deployment on the chosen host platform.
 *
 * @param {string} repoPath - Absolute path to the repository directory.
 * @param {string} platform - The target host platform name.
 */
async function handleDeploy(repoPath, platform) {
  if (!repoPath) {
    throw new Error("Missing 'repo_path' argument");
  }
  if (!platform) {
    throw new Error("Missing 'platform' argument");
  }

  const absoluteRepoPath = path.resolve(repoPath);
  if (!fs.existsSync(absoluteRepoPath)) {
    throw new Error(`Repository path does not exist: ${repoPath}`);
  }

  const cleanPlatform = platform.toLowerCase();

  switch (cleanPlatform) {
    case "vercel":
      return await vercelDeployer.deploy(absoluteRepoPath);
    case "railway":
      return await railwayDeployer.deploy(absoluteRepoPath);
    case "render":
      return await renderDeployer.deploy(absoluteRepoPath);
    case "netlify":
      return await netlifyDeployer.deploy(absoluteRepoPath);
    case "dokploy":
      return await dokployDeployer.deploy(absoluteRepoPath);
    default:
      throw new Error(`Unsupported deployment platform: ${platform}`);
  }
}

module.exports = { handleDeploy };
