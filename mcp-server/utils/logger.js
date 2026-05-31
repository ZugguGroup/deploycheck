const chalk = require("chalk");

const prefix = "[DeployCheck]";

function log(...args) {
  console.error(chalk.blue(prefix), ...args);
}

function success(...args) {
  console.error(chalk.green(`${prefix} SUCCESS:`), ...args);
}

function warn(...args) {
  console.error(chalk.yellow(`${prefix} WARNING:`), ...args);
}

function error(...args) {
  console.error(chalk.red(`${prefix} ERROR:`), ...args);
}

function debug(...args) {
  if (process.env.DEBUG || process.env.NODE_ENV === "development") {
    console.error(chalk.gray(`${prefix} DEBUG:`), ...args);
  }
}

module.exports = {
  log,
  success,
  warn,
  error,
  debug
};
