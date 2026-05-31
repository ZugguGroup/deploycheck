const acorn = require("acorn");
const jsx = require("acorn-jsx");

const JSXParser = acorn.Parser.extend(jsx());

/**
 * Strips interface and type definitions from TypeScript code,
 * replacing them with whitespaces to preserve original line numbers.
 */
function stripInterfacesAndTypes(code) {
  let result = code;

  // 1. Strip interfaces (including nested braces)
  const interfaceRegex = /\binterface\s+[A-Za-z0-9_]+\s*(?:<[^>]+>)?\s*(?:extends\s+[A-Za-z0-9_.,\s<>]+)?\s*\{/g;
  let match;
  while ((match = interfaceRegex.exec(result)) !== null) {
    const startIdx = match.index;
    let braceCount = 1;
    let endIdx = interfaceRegex.lastIndex;
    while (endIdx < result.length && braceCount > 0) {
      if (result[endIdx] === "{") braceCount++;
      else if (result[endIdx] === "}") braceCount--;
      endIdx++;
    }
    if (braceCount === 0) {
      const sub = result.substring(startIdx, endIdx);
      const spaceSub = sub.replace(/[^\r\n]/g, " ");
      result = result.substring(0, startIdx) + spaceSub + result.substring(endIdx);
    }
  }

  // 2. Strip type aliases (e.g. type Foo = ...;)
  const typeRegex = /\btype\s+[A-Za-z0-9_]+\s*(?:<[^>]+>)?\s*=\s*/g;
  while ((match = typeRegex.exec(result)) !== null) {
    const startIdx = match.index;
    let endIdx = typeRegex.lastIndex;
    let braceCount = 0;
    let foundEnd = false;
    while (endIdx < result.length) {
      const char = result[endIdx];
      if (char === "{") braceCount++;
      else if (char === "}") braceCount--;
      else if (char === ";" && braceCount === 0) {
        endIdx++;
        foundEnd = true;
        break;
      } else if (char === "\n" && braceCount === 0) {
        foundEnd = true;
        break;
      }
      endIdx++;
    }
    if (foundEnd) {
      const sub = result.substring(startIdx, endIdx);
      const spaceSub = sub.replace(/[^\r\n]/g, " ");
      result = result.substring(0, startIdx) + spaceSub + result.substring(endIdx);
    }
  }

  return result;
}

/**
 * Preprocesses TypeScript code to make it parseable by acorn.
 */
function preprocessTypeScript(code) {
  let result = stripInterfacesAndTypes(code);

  // Strip "import type "
  result = result.replace(/\bimport\s+type\s+/g, "import ");

  // Strip class parameter modifiers
  result = result.replace(/\b(public|private|protected|readonly)\s+/g, " ");

  // Pattern for types starting with uppercase or primitive keywords
  const typeNamePattern = "(?:[A-Z][A-Za-z0-9_]*|string|number|boolean|any|void|unknown|never|object)";
  const genericPattern = "(?:<\\s*(?:[^<>]+|<[^<>]+>)+\\s*>)";
  const singleType = typeNamePattern + "(?:\\s*" + genericPattern + ")?(?:\\s*\\[\\])*";
  const unionType = singleType + "(?:\\s*[|&]\\s*" + singleType + ")*";
  
  // Use negative lookahead instead of \b to handle matches ending with non-word chars (> or ])
  const typeAnnotationRegex = new RegExp(":\\s*(?:" + unionType + ")(?![a-zA-Z0-9_])", "g");
  result = result.replace(typeAnnotationRegex, (match) => " ".repeat(match.length));

  // Strip type assertions like "as Promise<User>" or "as any"
  const assertionRegex = new RegExp("\\bas\\s+(?:" + unionType + ")(?![a-zA-Z0-9_])", "g");
  result = result.replace(assertionRegex, (match) => " ".repeat(match.length));

  return result;
}

/**
 * Parses JavaScript, JSX, or preprocessed TypeScript code into an AST.
 * Returns null if parsing fails.
 */
function parseJS(code, filename = "") {
  const isTS = filename.endsWith(".ts") || filename.endsWith(".tsx");
  let processedCode = code;

  if (isTS) {
    processedCode = preprocessTypeScript(code);
  }

  try {
    return JSXParser.parse(processedCode, {
      ecmaVersion: 2022,
      sourceType: "module",
      locations: true
    });
  } catch (err) {
    // Graceful fallback for TS: try parsing original code directly in case preprocessor corrupted it
    if (isTS) {
      try {
        return JSXParser.parse(code, {
          ecmaVersion: 2022,
          sourceType: "module",
          locations: true
        });
      } catch (_) {}
    }
    console.error(`[DeployCheck] AST Parse Error in ${filename}: ${err.message}`);
    return null;
  }
}

/**
 * Custom robust AST walker traversing all nodes (including JSX nodes) recursively.
 */
function walkAST(node, visitor) {
  if (!node || typeof node !== "object") return;

  const type = node.type;
  if (type && visitor[type]) {
    visitor[type](node);
  }

  for (const key in node) {
    if (Object.prototype.hasOwnProperty.call(node, key)) {
      const child = node[key];
      if (Array.isArray(child)) {
        for (const item of child) {
          walkAST(item, visitor);
        }
      } else if (child && typeof child === "object") {
        walkAST(child, visitor);
      }
    }
  }
}

/**
 * Finds call expressions of a specific function name (e.g. "fetch" or "app.listen").
 */
function findCallExpressions(ast, functionName) {
  const results = [];
  walkAST(ast, {
    CallExpression(node) {
      // Simple identifier call: fetch()
      if (node.callee.type === "Identifier" && node.callee.name === functionName) {
        results.push({
          node,
          line: node.loc ? node.loc.start.line : null,
          column: node.loc ? node.loc.start.column : null
        });
      }
      // Member expression call: app.listen()
      else if (node.callee.type === "MemberExpression" && !node.callee.computed) {
        const objectName = node.callee.object.name;
        const propertyName = node.callee.property.name;
        if (`${objectName}.${propertyName}` === functionName) {
          results.push({
            node,
            line: node.loc ? node.loc.start.line : null,
            column: node.loc ? node.loc.start.column : null
          });
        }
      }
    }
  });
  return results;
}

/**
 * Finds member expressions (e.g. process.env or process.env.PORT).
 */
function findMemberExpressions(ast, objectName, propertyName = null) {
  const results = [];
  walkAST(ast, {
    MemberExpression(node) {
      if (node.object.type === "Identifier" && node.object.name === objectName) {
        if (!propertyName || (node.property.type === "Identifier" && node.property.name === propertyName)) {
          results.push({
            node,
            line: node.loc ? node.loc.start.line : null,
            column: node.loc ? node.loc.start.column : null
          });
        }
      }
    }
  });
  return results;
}

/**
 * Finds all string literals and template literal segments.
 */
function findStringLiterals(ast) {
  const results = [];
  walkAST(ast, {
    Literal(node) {
      if (typeof node.value === "string") {
        results.push({
          value: node.value,
          node,
          line: node.loc ? node.loc.start.line : null,
          column: node.loc ? node.loc.start.column : null
        });
      }
    },
    TemplateLiteral(node) {
      for (const quasi of node.quasis) {
        if (quasi.value && typeof quasi.value.cooked === "string") {
          results.push({
            value: quasi.value.cooked,
            node: quasi,
            line: quasi.loc ? quasi.loc.start.line : null,
            column: quasi.loc ? quasi.loc.start.column : null
          });
        }
      }
    }
  });
  return results;
}

module.exports = {
  parseJS,
  walkAST,
  findCallExpressions,
  findMemberExpressions,
  findStringLiterals
};
