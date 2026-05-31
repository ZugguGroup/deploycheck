const fs = require("fs");
const path = require("path");
const logger = require("./logger.js");
const { scanFiles } = require("./fileScanner.js");
const { detectStack } = require("../detectors/stackDetector.js");
const { detectEnvIssues } = require("../detectors/envDetector.js");
const { detectPortIssues } = require("../detectors/portDetector.js");
const { detectBuildIssues } = require("../detectors/buildDetector.js");

const mockProjectPath = path.join(__dirname, "mock_project_phase3");

function createMockProject() {
  if (!fs.existsSync(mockProjectPath)) {
    fs.mkdirSync(mockProjectPath);
  }

  // 1. Create package.json (Express project, TypeScript dep, missing build script, invalid main)
  fs.writeFileSync(
    path.join(mockProjectPath, "package.json"),
    JSON.stringify(
      {
        name: "mock-express-ts",
        version: "1.0.0",
        main: "non-existent-entry.js",
        scripts: {
          start: "node index.js"
          // build script is missing!
        },
        dependencies: {
          express: "^4.18.2"
        },
        devDependencies: {
          typescript: "^5.0.0"
        }
      },
      null,
      2
    ),
    "utf8"
  );

  // 2. Create requirements.txt (Flask python stack)
  fs.writeFileSync(path.join(mockProjectPath, "requirements.txt"), "Flask==2.2.3\ngunicorn==20.1.0\n", "utf8");

  // 3. Create active .env (not ignored)
  fs.writeFileSync(path.join(mockProjectPath, ".env"), "PORT=8000\nDATABASE_URL=mongodb://localhost:27017\n", "utf8");
  fs.writeFileSync(path.join(mockProjectPath, ".env.example"), "PORT=\nDATABASE_URL=\nAPI_KEY=\n", "utf8"); // API_KEY is in example but missing from .env!

  // 4. Create index.js containing env usage, hardcoded port, and localhost URL
  fs.writeFileSync(
    path.join(mockProjectPath, "index.js"),
    `
    const express = require('express');
    const app = express();
    
    // Read config
    const db = process.env.DATABASE_URL;
    
    // Localhost call
    fetch('http://localhost:8000/api/users');
    
    // Hardcoded port (listen with literal)
    app.listen(8000);
  `,
    "utf8"
  );

  // 5. Create secrets.js containing Stripe secret key and public key
  fs.writeFileSync(
    path.join(mockProjectPath, "secrets.js"),
    `
    const stripeSecret = "sk_test_51MzS2aG0Jg0KJKFSDJKKASDFJKASDJKF00123"; // Critical secret
    const stripePublic = "pk_test_51MzS2aG0Jg0KJKFSDJKKASDFJKASDJKF00555"; // Public token (should be ignored)
    const slackToken = "xoxb-1234567890-123456789012-abc123xyz"; // Critical secret
    const myPassword = "password=my_secret_vault_password_123"; // Generic secret
    const myUrl = "http://localhost/users/password"; // Should NOT be flagged as generic secret
  `,
    "utf8"
  );

  // 6. Create main.py (Flask app with hardcoded port in app.run)
  fs.writeFileSync(
    path.join(mockProjectPath, "main.py"),
    `
import os
from flask import Flask
app = Flask(__name__)

# Reads undefined env var (not in .env or .env.example)
secret_token = os.environ.get("FLASK_SECRET_TOKEN")

@app.route("/")
def hello():
    return "Hello"

if __name__ == "__main__":
    # Hardcoded port binding
    app.run(port=5000)
  `,
    "utf8"
  );
}

function cleanMockProject() {
  if (fs.existsSync(mockProjectPath)) {
    fs.rmSync(mockProjectPath, { recursive: true, force: true });
  }
}

function runTests() {
  logger.log("Starting Phase 3 Detector Validation Tests...");

  try {
    createMockProject();

    // 1. Scan files
    const files = scanFiles(mockProjectPath);
    
    // 2. Run stackDetector
    logger.log("Testing stackDetector.js...");
    const stackInfo = detectStack(mockProjectPath);
    logger.log("Detected stacks:", stackInfo.stacks);
    logger.log("Detected Package Manager:", stackInfo.packageManager);

    if (
      stackInfo.stacks.includes("express") &&
      stackInfo.stacks.includes("flask") &&
      stackInfo.packageManager === "npm"
    ) {
      logger.success("stackDetector.js successfully recognized Express, Flask, and NPM package manager!");
    } else {
      throw new Error(`Stack detector failed. Output: ${JSON.stringify(stackInfo)}`);
    }

    // 3. Run envDetector
    logger.log("Testing envDetector.js...");
    const envIssues = detectEnvIssues(mockProjectPath, files, stackInfo);
    logger.log(`Found ${envIssues.length} ENV issues:`, envIssues.map(i => i.type));

    const issueTypes = envIssues.map(i => i.type);
    
    // Assertions
    const expectedEnvTypes = ["ENV_NOT_GITIGNORED", "ENV_MISSING_VAR", "SECRET_IN_CODE", "ENV_VAR_NOT_DEFINED"];
    for (const type of expectedEnvTypes) {
      if (!issueTypes.includes(type)) {
        throw new Error(`envDetector.js failed to detect issue: ${type}`);
      }
    }

    // Check that SECRET_IN_CODE matched the secret keys but NOT the public stripe key
    const secretsFound = envIssues.filter(i => i.type === "SECRET_IN_CODE");
    logger.log("Secrets found snippets:", secretsFound.map(s => s.snippet));
    
    const containsSecret = secretsFound.some(s => s.snippet.includes("stripeSecret") || s.snippet.includes("slackToken") || s.snippet.includes("myPassword"));
    const containsPublic = secretsFound.some(s => s.snippet.includes("stripePublic") || s.snippet.includes("myUrl"));
    
    if (containsSecret && !containsPublic) {
      logger.success("envDetector.js successfully flagged private keys while ignoring public keys and URLs!");
    } else {
      throw new Error("Secrets scanning precision check failed. Flagged public keys or missed actual secrets.");
    }

    // 4. Run portDetector
    logger.log("Testing portDetector.js...");
    const portIssues = detectPortIssues(mockProjectPath, files, stackInfo);
    logger.log(`Found ${portIssues.length} Port issues:`, portIssues.map(i => i.type));
    
    const portIssueTypes = portIssues.map(i => i.type);
    if (portIssueTypes.includes("HARDCODED_LOCALHOST") && portIssueTypes.includes("HARDCODED_PORT")) {
      // Find hardcoded ports lines
      const hpExpress = portIssues.find(i => i.file === "index.js" && i.type === "HARDCODED_PORT");
      const hpFlask = portIssues.find(i => i.file === "main.py" && i.type === "HARDCODED_PORT");
      
      if (hpExpress && hpFlask) {
        logger.success("portDetector.js successfully mapped JS and Python hardcoded port bindings!");
      } else {
        throw new Error("Port detector missed one of the port binding lines.");
      }
    } else {
      throw new Error(`Port detector failed. Found issues: ${portIssueTypes.join(", ")}`);
    }

    // 5. Run buildDetector
    logger.log("Testing buildDetector.js...");
    const buildIssues = detectBuildIssues(mockProjectPath, stackInfo);
    logger.log(`Found ${buildIssues.length} Build issues:`, buildIssues.map(i => i.type));
    
    const buildIssueTypes = buildIssues.map(i => i.type);
    const expectedBuildTypes = ["NO_BUILD_SCRIPT", "MAIN_FILE_MISSING", "MISSING_TSCONFIG"];
    for (const type of expectedBuildTypes) {
      if (!buildIssueTypes.includes(type)) {
        throw new Error(`buildDetector.js failed to detect build issue: ${type}`);
      }
    }
    logger.success("buildDetector.js successfully caught missing build script, invalid entry file, and missing tsconfig!");

    logger.success("ALL PHASE 3 DETECTOR VERIFICATION TESTS PASSED SUCCESSFULLY! 🚀");
  } catch (err) {
    logger.error("Validation failed with error:", err.stack || err.message);
    process.exitCode = 1;
  } finally {
    logger.log("Cleaning up mock project...");
    cleanMockProject();
  }
}

if (require.main === module) {
  runTests();
}
