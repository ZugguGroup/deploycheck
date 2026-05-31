const fs = require("fs");
const path = require("path");
const logger = require("./logger.js");
const config = require("./config.js");
const { scanFiles } = require("./fileScanner.js");
const { parseJS, findMemberExpressions, findStringLiterals } = require("../detectors/astEngine.js");
const { parsePython, getPythonCommand } = require("../detectors/pythonAstEngine.js");

const mockProjectPath = path.join(__dirname, "mock_project");

/**
 * Creates a mock project on the filesystem for testing.
 */
function createMockProject() {
  if (!fs.existsSync(mockProjectPath)) {
    fs.mkdirSync(mockProjectPath);
  }

  // Create .gitignore
  fs.writeFileSync(path.join(mockProjectPath, ".gitignore"), "ignored_folder/\n*.log\nsecret_env", "utf8");

  // Create active JS file
  fs.writeFileSync(
    path.join(mockProjectPath, "app.js"),
    `
    const express = require('express');
    const app = express();
    const port = process.env.PORT || 3000;
    
    app.get('/api', (req, res) => {
      res.send({ status: 'ok' });
    });
    
    fetch('http://localhost:3000/api/users');
    app.listen(port);
  `,
    "utf8"
  );

  // Create TS file with type definitions to verify stripping
  fs.writeFileSync(
    path.join(mockProjectPath, "client.ts"),
    `
    import type { User } from './types';
    
    interface AppConfig {
      apiUrl: string;
      timeout: number;
    }
    
    type StringOrNumber = string | number;
    
    export class ApiClient {
      private config: AppConfig;
      
      constructor(config: AppConfig) {
        this.config = config;
      }
      
      async fetchUser(id: StringOrNumber): Promise<User> {
        const url = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';
        const res = await fetch(\`\${url}/users/\${id}\`);
        return res.json() as Promise<User>;
      }
    }
  `,
    "utf8"
  );

  // Create Python file
  fs.writeFileSync(
    path.join(mockProjectPath, "server.py"),
    `
import os
from flask import Flask, jsonify

app = Flask(__name__)
db_url = os.environ.get("DATABASE_URL")
api_key = os.getenv("API_KEY")

@app.route("/")
def index():
    return jsonify({"db": db_url})

if __name__ == "__main__":
    app.run(port=int(os.environ.get("PORT", 5000)))
  `,
    "utf8"
  );

  // Create ignored files/folders
  const ignoredDir = path.join(mockProjectPath, "ignored_folder");
  if (!fs.existsSync(ignoredDir)) {
    fs.mkdirSync(ignoredDir);
  }
  fs.writeFileSync(path.join(ignoredDir, "skip_me.js"), "console.log('should be ignored');", "utf8");
  fs.writeFileSync(path.join(mockProjectPath, "app.log"), "some logs...", "utf8");

  // Create binary file
  fs.writeFileSync(path.join(mockProjectPath, "image.png"), "MOCK_IMAGE_DATA", "utf8");
}

/**
 * Removes the mock project folder recursively.
 */
function cleanMockProject() {
  if (fs.existsSync(mockProjectPath)) {
    fs.rmSync(mockProjectPath, { recursive: true, force: true });
  }
}

async function runTests() {
  logger.log("Starting Phase 2 Validation Tests...");

  try {
    // 1. Test Config Utility
    logger.log("Testing config.js...");
    const originalVal = config.getConfig().testKey;
    config.setConfig("testKey", "validation_success");
    const updatedVal = config.getConfig().testKey;
    if (updatedVal === "validation_success") {
      logger.success("config.js read/write works successfully!");
    } else {
      throw new Error(`Config write failed. Expected "validation_success", got: ${updatedVal}`);
    }
    // Cleanup config key
    config.setConfig("testKey", originalVal);

    // 2. Setup mock project
    logger.log("Creating mock project...");
    createMockProject();

    // 3. Test File Scanner
    logger.log("Testing fileScanner.js...");
    const files = scanFiles(mockProjectPath);

    const relativePaths = files.map((f) => f.relativePath);
    logger.log("Scanned files:", relativePaths);

    // Assert file scanning correctness
    const expectedFiles = ["app.js", "client.ts", "server.py", ".gitignore"];
    const containsAllExpected = expectedFiles.every((f) => relativePaths.includes(f));
    const containsIgnored = relativePaths.some(
      (f) => f.includes("ignored_folder") || f.endsWith(".log") || f.endsWith(".png")
    );

    if (containsAllExpected && !containsIgnored) {
      logger.success("fileScanner.js successfully respected .gitignore and skipped binaries!");
    } else {
      throw new Error(`File scanner verification failed. Relative paths: ${relativePaths.join(", ")}`);
    }

    // 4. Test JS/TS AST Engine
    logger.log("Testing astEngine.js...");
    const appJsFile = files.find((f) => f.relativePath === "app.js");
    const clientTsFile = files.find((f) => f.relativePath === "client.ts");

    // Parse JS
    logger.log("Parsing app.js AST...");
    const appJsAst = parseJS(appJsFile.content, appJsFile.relativePath);
    if (!appJsAst) {
      throw new Error("Failed to parse app.js AST");
    }

    // Find JS env vars
    const jsEnvVars = findMemberExpressions(appJsAst, "process", "env");
    logger.log("JS process.env matches found:", jsEnvVars.length);

    // Find JS localhost strings
    const jsStrings = findStringLiterals(appJsAst);
    const jsLocalhosts = jsStrings.filter((s) => s.value.includes("localhost"));
    logger.log("JS localhost strings found:", jsLocalhosts.map((s) => s.value));

    // Parse TS (checks preprocessor)
    logger.log("Parsing client.ts AST (verifying TS preprocessor/stripper)...");
    const clientTsAst = parseJS(clientTsFile.content, clientTsFile.relativePath);
    if (!clientTsAst) {
      throw new Error("Failed to parse client.ts AST. TypeScript preprocessing might be broken.");
    }
    logger.success("client.ts successfully preprocessed and parsed by acorn!");

    // Find TS env vars
    const tsEnvVars = findMemberExpressions(clientTsAst, "process", "env");
    logger.log("TS process.env matches found:", tsEnvVars.length);

    // Find TS localhost strings
    const tsStrings = findStringLiterals(clientTsAst);
    const tsLocalhosts = tsStrings.filter((s) => s.value.includes("localhost"));
    logger.log("TS localhost strings found:", tsLocalhosts.map((s) => s.value));

    // 5. Test Python AST Engine
    logger.log("Testing pythonAstEngine.js...");
    const pythonCmd = getPythonCommand();
    if (!pythonCmd) {
      logger.warn("Python command not found on system. Skipping pythonAstEngine.js verification.");
    } else {
      logger.log(`Found Python command: "${pythonCmd}". Running Python parser test...`);
      const pyServerFile = files.find((f) => f.relativePath === "server.py");
      const pyResult = parsePython(pyServerFile.absolutePath);

      if (!pyResult) {
        throw new Error("Failed to parse server.py via pythonAstEngine");
      }

      logger.log("Python parsed output:", pyResult);
      if (
        pyResult.imports.includes("os") &&
        pyResult.envVarAccess.some((e) => e.key === "DATABASE_URL")
      ) {
        logger.success("pythonAstEngine.js parsed Python files and extracted env vars and imports successfully!");
      } else {
        throw new Error("Python parser returned invalid analysis structure");
      }
    }

    logger.success("ALL PHASE 2 UTILITY VERIFICATION TESTS PASSED SUCCESSFULLY! 🚀");
  } catch (err) {
    logger.error("Validation failed with error:", err.stack || err.message);
    process.exitCode = 1;
  } finally {
    logger.log("Cleaning up mock project...");
    cleanMockProject();
  }
}

// If run directly
if (require.main === module) {
  runTests();
}
