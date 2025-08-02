#!/usr/bin/env node

import { program } from "commander";
import chalk from "chalk";
import ora from "ora";
import { MCPBridge } from "../src/bridge.js";
import { getConfig, createDefaultConfig } from "../src/config.js";

program
  .name("perplexity-web-mcp-bridge")
  .description("Bridge between Perplexity web interface and MCP servers")
  .version("1.0.0")
  .option("-p, --port <port>", "WebSocket server port", "54319")
  .option("-c, --config <path>", "Config file path", "~/.perplexity-mcp/config.json")
  .option("--dev", "Development mode with verbose logging")
  .parse();

const options = program.opts();

async function main() {
  console.log(chalk.blue.bold("🌉 Perplexity Web MCP Bridge"));
  console.log(chalk.gray("Connecting Perplexity to the MCP ecosystem\n"));

  const spinner = ora("Loading configuration...").start();

  try {
    // Load or create config
    let config;
    try {
      config = await getConfig(options.config);
      spinner.succeed("Configuration loaded");
    } catch (error) {
      spinner.warn("No config found, creating default...");
      config = await createDefaultConfig(options.config);
      spinner.succeed("Default configuration created");
    }

    // Start the bridge
    const bridge = new MCPBridge({
      port: parseInt(options.port),
      config: config,
      configPath: options.config,
      verbose: options.dev,
    });

    spinner.start("Starting MCP bridge...");
    await bridge.start();
    spinner.succeed(`Bridge started on port ${options.port}`);

    console.log(chalk.green("\n✅ Bridge is running!"));
    console.log(chalk.yellow("Next steps:"));
    console.log("1. Install the browser extension");
    console.log("2. Open Perplexity.ai in Chrome");
    console.log("3. Start using MCP tools!\n");

    // Handle graceful shutdown
    process.on("SIGINT", async () => {
      console.log(chalk.yellow("\n🔄 Shutting down..."));
      await bridge.stop();
      console.log(chalk.green("👋 Bridge stopped"));
      process.exit(0);
    });
  } catch (error) {
    spinner.fail(`Failed to start bridge: ${error.message}`);
    if (options.dev) {
      console.error(error);
    }
    process.exit(1);
  }
}

// Always run main for CLI entry
main().catch(console.error);