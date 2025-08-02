import fs from "fs/promises";
import path from "path";
import os from "os";

export async function getConfig(configPath) {
  const resolvedPath = resolvePath(configPath);
  const data = await fs.readFile(resolvedPath, "utf8");
  return JSON.parse(data);
}

export async function createDefaultConfig(configPath) {
  const resolvedPath = resolvePath(configPath);

  // Ensure directory exists
  await fs.mkdir(path.dirname(resolvedPath), { recursive: true });

  const defaultConfig = {
    mcpServers: {
      "example-github": {
        command: "npx",
        args: ["-y", "@modelcontextprotocol/server-github"],
        env: {
          GITHUB_TOKEN: "your-github-token-here",
        },
      },
      "example-database": {
        type: "sse",
        url: "http://localhost:3001/sse",
      },
    },
    bridge: {
      port: 54319,
      autoConnect: true,
    },
  };

  await fs.writeFile(resolvedPath, JSON.stringify(defaultConfig, null, 2));
  return defaultConfig;
}

export function resolvePath(configPath) {
  if (configPath.startsWith("~")) {
    return path.join(os.homedir(), configPath.slice(1));
  }
  return path.resolve(configPath);
}