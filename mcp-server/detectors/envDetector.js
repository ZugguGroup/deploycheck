const fs = require("fs");
const path = require("path");
const { parseJS, walkAST } = require("./astEngine.js");
const { parsePython } = require("./pythonAstEngine.js");

// Standard environment variables that are usually provided by host platform environments
const SYSTEM_ENV_VARS = new Set([
  "PORT",
  "NODE_ENV",
  "PATH",
  "HOME",
  "USER",
  "PWD",
  "SHELL",
  "LANG",
  "TZ",
  "VERCEL",
  "VERCEL_ENV",
  "VERCEL_URL",
  "RAILWAY_STATIC_URL",
  "RENDER_EXTERNAL_URL"
]);

// Secret detection regular expression patterns
const SECRET_PATTERNS = [
  { name: "AWS Access Key", pattern: /AKIA[0-9A-Z]{16}/ },
  { name: "Stripe Secret Key", pattern: /sk_(live|test)_[a-zA-Z0-9]{24,}/ },
  { name: "GitHub Personal Access Token", pattern: /ghp_[a-zA-Z0-9]{36}/ },
  { name: "Slack Bot Token", pattern: /xoxb-[0-9]{11,13}-[0-9]{11,13}-[a-zA-Z0-9]+/ },
  { name: "Google API Key", pattern: /AIza[0-9A-Za-z_-]{35}/ },
  { name: "Supabase Service Role Key", pattern: /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[a-zA-Z0-9_-]+/ },
  { name: "Generic Private Key", pattern: /-----BEGIN PRIVATE KEY-----/i },
  { name: "Generic Hardcoded Secret", pattern: /(?:password|secret|api_key|apikey)\s*[:=]\s*['"]([a-zA-Z0-9_-]{16,})['"]/i }
];

/**
 * Parses key names from a .env file format.
 */
function parseEnvKeys(content) {
  const keys = [];
  const lines = content.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^([^=]+)=/);
    if (match) {
      keys.push(match[1].trim());
    }
  }
  return keys;
}

/**
 * Parses key-value pairs from a .env file format.
 */
function parseEnvKeyValue(content) {
  const envObj = {};
  const lines = content.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^([^=]+)=(.*)$/);
    if (match) {
      envObj[match[1].trim()] = match[2].trim();
    }
  }
  return envObj;
}

/**
 * Validates whether a generic matched value is a secret and filters false positives.
 */
function isPrivateSecret(secretType, matchStr) {
  if (secretType !== "Generic Hardcoded Secret") {
    return true;
  }

  const val = matchStr.toLowerCase();
  
  // Ignore public tokens/keys
  const publicKeywords = ["pk_test", "pk_live", "public", "anon", "client", "browser", "testkey", "placeholder"];
  if (publicKeywords.some((kw) => val.includes(kw))) {
    return false;
  }

  // Ignore paths, urls, and standard generic words
  if (val.includes("/") || val.includes("\\") || val.includes(":") || val.includes("YOUR_") || val.includes("MY_")) {
    return false;
  }

  return true;
}

/**
 * Extracts environment variables used in JavaScript or TypeScript files.
 */
function extractJSEnvVars(content, filename) {
  const vars = [];
  const ast = parseJS(content, filename);
  if (!ast) return vars;

  walkAST(ast, {
    MemberExpression(node) {
      const obj = node.object;
      if (obj.type === "MemberExpression" && !obj.computed) {
        if (obj.object.type === "Identifier" && obj.object.name === "process") {
          if (obj.property.type === "Identifier" && obj.property.name === "env") {
            let varName = null;
            if (!node.computed && node.property.type === "Identifier") {
              varName = node.property.name;
            } else if (node.computed && node.property.type === "Literal" && typeof node.property.value === "string") {
              varName = node.property.value;
            }
            
            if (varName) {
              vars.push({
                name: varName,
                line: node.loc ? node.loc.start.line : 1,
                snippet: content.split("\n")[node.loc ? node.loc.start.line - 1 : 0] || ""
              });
            }
          }
        }
      }
    }
  });

  return vars;
}

/**
 * Scans files for un-gitignored .env files, missing environment variables, and hardcoded secrets.
 *
 * @param {string} rootDir - Repository root path.
 * @param {object[]} files - Array of scanned file structures.
 * @param {object} stackInfo - Tech stack information.
 * @returns {object[]} Array of Issue objects.
 */
function detectEnvIssues(rootDir, files, stackInfo) {
  const issues = [];
  const envFilePath = path.join(rootDir, ".env");
  const exampleFilePath = path.join(rootDir, ".env.example");

  const envExists = fs.existsSync(envFilePath);
  const exampleExists = fs.existsSync(exampleFilePath);

  // 1. Check ENV_NOT_GITIGNORED
  // If .env is in scanned files, it means fileScanner was allowed to read it (hence not ignored)
  const envFileScanned = files.find((f) => f.relativePath === ".env");
  if (envExists && envFileScanned) {
    issues.push({
      type: "ENV_NOT_GITIGNORED",
      severity: "critical",
      detector: "envDetector",
      file: ".env",
      line: 1,
      message: ".env file is not ignored in .gitignore.",
      snippet: null,
      autoFixable: true,
      suggestedFix: "Add '.env' and '.env.local' to your .gitignore file to prevent leaking credentials."
    });
  }

  // 2. Check ENV_NO_EXAMPLE
  if (envExists && !exampleExists) {
    issues.push({
      type: "ENV_NO_EXAMPLE",
      severity: "warning",
      detector: "envDetector",
      file: null,
      line: null,
      message: "No .env.example file found in repository.",
      snippet: null,
      autoFixable: true,
      suggestedFix: "Create a .env.example file listing keys of all required environment variables with empty values."
    });
  }

  let envKeys = [];
  let envObj = {};
  if (envExists) {
    try {
      const envContent = fs.readFileSync(envFilePath, "utf8");
      envKeys = parseEnvKeys(envContent);
      envObj = parseEnvKeyValue(envContent);
    } catch (err) {
      console.error(`[DeployCheck] Error reading .env file: ${err.message}`);
    }
  }

  let exampleKeys = [];
  if (exampleExists) {
    try {
      const exampleContent = fs.readFileSync(exampleFilePath, "utf8");
      exampleKeys = parseEnvKeys(exampleContent);
    } catch (err) {
      console.error(`[DeployCheck] Error reading .env.example file: ${err.message}`);
    }
  }

  // 3. Check ENV_MISSING_VAR
  if (envExists && exampleExists) {
    for (const key of exampleKeys) {
      if (!envKeys.includes(key)) {
        issues.push({
          type: "ENV_MISSING_VAR",
          severity: "critical",
          detector: "envDetector",
          file: ".env",
          line: 1,
          message: `Environment variable '${key}' defined in .env.example is missing from your active .env file.`,
          snippet: null,
          autoFixable: false,
          suggestedFix: `Add '${key}=your_value' to your .env file.`
        });
      }
    }
  }

  // 4. Check ENV_EMPTY_VALUE
  for (const [key, value] of Object.entries(envObj)) {
    const cleanValue = value.replace(/^['"]|['"]$/g, "").trim();
    if (cleanValue === "") {
      issues.push({
        type: "ENV_EMPTY_VALUE",
        severity: "warning",
        detector: "envDetector",
        file: ".env",
        line: 1,
        message: `Environment variable '${key}' is defined but has an empty value in .env.`,
        snippet: `${key}=`,
        autoFixable: false,
        suggestedFix: `Assign a value to '${key}' in your .env file.`
      });
    }
  }

  // 5. Check ENV_VAR_NOT_DEFINED by extracting env variables used in source code
  const usedEnvVars = [];
  const allKnownKeys = new Set([...envKeys, ...exampleKeys]);

  for (const file of files) {
    const ext = file.extension;
    if (ext === ".js" || ext === ".jsx" || ext === ".ts" || ext === ".tsx") {
      const jsVars = extractJSEnvVars(file.content, file.relativePath);
      for (const v of jsVars) {
        usedEnvVars.push({
          name: v.name,
          line: v.line,
          file: file.relativePath,
          snippet: v.snippet
        });
      }
    } else if (ext === ".py") {
      const pyResult = parsePython(file.absolutePath);
      if (pyResult && pyResult.envVarAccess) {
        const lines = file.content.split("\n");
        for (const ev of pyResult.envVarAccess) {
          usedEnvVars.push({
            name: ev.key,
            line: ev.line,
            file: file.relativePath,
            snippet: lines[ev.line - 1] || ""
          });
        }
      }
    }
  }

  for (const uv of usedEnvVars) {
    if (SYSTEM_ENV_VARS.has(uv.name)) {
      continue;
    }
    if (!allKnownKeys.has(uv.name)) {
      issues.push({
        type: "ENV_VAR_NOT_DEFINED",
        severity: "warning",
        detector: "envDetector",
        file: uv.file,
        line: uv.line,
        message: `Environment variable '${uv.name}' is used in code but not defined in .env or .env.example.`,
        snippet: uv.snippet.trim(),
        autoFixable: false,
        suggestedFix: `Add '${uv.name}' to .env.example with a placeholder and define it in your active .env file.`
      });
    }
  }

  // 6. Check SECRET_IN_CODE by scanning all file contents (excluding env files)
  for (const file of files) {
    if (file.relativePath === ".env" || file.relativePath === ".env.example") {
      continue;
    }

    const lines = file.content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const lineText = lines[i];
      for (const patternObj of SECRET_PATTERNS) {
        const match = lineText.match(patternObj.pattern);
        if (match) {
          let matchedStr = match[0];
          if (patternObj.name === "Generic Hardcoded Secret") {
            matchedStr = match[1];
          }

          if (isPrivateSecret(patternObj.name, matchedStr)) {
            issues.push({
              type: "SECRET_IN_CODE",
              severity: "critical",
              detector: "envDetector",
              file: file.relativePath,
              line: i + 1,
              message: `Potential hardcoded secret found: ${patternObj.name}.`,
              snippet: lineText.trim(),
              autoFixable: false,
              suggestedFix: `Remove the hardcoded secret '${patternObj.name}' and load it from environment variables instead.`
            });
          }
        }
      }
    }
  }

  return issues;
}

module.exports = {
  detectEnvIssues
};
