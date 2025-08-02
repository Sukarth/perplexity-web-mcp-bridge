import { spawn } from "child_process";
import EventEmitter from "events";
import fs from "fs";
import { getConfig } from "./config.js";

export class MCPBridge extends EventEmitter {
  constructor(options = {}) {
    super();
    this.port = options.port || 54319;
    this.config = options.config || {};
    this.configPath = options.configPath || "~/.perplexity-mcp/config.json";
    this.verbose = !!options.verbose;
    this.clients = new Set();
    this.mcpServers = new Map();
    this.wsServer = null;
    this.httpServer = null;
    this.configWatcher = null;
    this.configValidationErrors = [];
    this.serverRuntimeErrors = new Map();
  }

  log(msg, type = "info") {
    if (type === "debug" && !this.verbose) return;
    const timestamp = new Date().toISOString();
    const prefix = `[${timestamp}][MCPBridge]`;

    switch (type) {
      case "error":
        console.error(`${prefix} ❌ ${msg}`);
        break;
      case "warn":
        console.warn(`${prefix} ⚠️  ${msg}`);
        break;
      case "success":
        console.log(`${prefix} ✅ ${msg}`);
        break;
      case "debug":
        console.log(`${prefix} 🔍 ${msg}`);
        break;
      default:
        console.log(`${prefix} ℹ️  ${msg}`);
    }
  }

  async start() {
    // Validate config on startup
    const validation = this.validateConfig(this.config);
    this.configValidationErrors = validation.errors;

    if (validation.errors.length > 0) {
      this.log(`❌ Configuration validation failed with ${validation.errors.length} error(s):`, "error");
      validation.errors.forEach(error => {
        this.log(`  • ${error}`, "error");
      });
      this.log("Please fix the configuration errors and restart the bridge.", "error");
      throw new Error(`Configuration validation failed: ${validation.errors.join(', ')}`);
    }

    this.log("Configuration validation passed", "success");

    await this.startHttpServer();
    await this.startWebSocketServer();
    await this.startMcpServers();
    await this.startConfigMonitoring();
    this.log("Bridge fully initialized", "success");
  }

  async startHttpServer() {
    const express = (await import("express")).default;
    const cors = (await import("cors")).default;

    const app = express();
    app.use(cors({
      origin: ["https://www.perplexity.ai", "http://localhost:*"],
      credentials: true
    }));
    app.use(express.json());

    app.get("/health", (req, res) => {
      const serverStatus = Array.from(this.mcpServers.entries()).map(([name, server]) => ({
        name,
        type: server.type || "stdio",
        status: server.client ? "connected" : "disconnected",
        lastError: server.lastError || null,
        tools: server.tools?.length || 0
      }));

      res.json({
        status: "ok",
        timestamp: new Date().toISOString(),
        servers: serverStatus,
        connectedClients: this.clients.size,
        port: this.port
      });
    });

    app.post("/api/tools/call", async (req, res) => {
      try {
        const { server, tool, arguments: toolArgs } = req.body;
        const result = await this.callTool(server, tool, toolArgs);
        res.json({ success: true, result });
      } catch (error) {
        res.status(500).json({
          success: false,
          error: error.message,
          stack: this.verbose ? error.stack : undefined
        });
      }
    });

    app.get("/api/servers", async (req, res) => {
      try {
        const servers = await this.getAllServersWithTools();
        res.json({ success: true, servers });
      } catch (error) {
        res.status(500).json({ success: false, error: error.message });
      }
    });

    app.get("/api/config/status", async (req, res) => {
      try {
        const status = await this.getConfigStatus();
        res.json(status);
      } catch (error) {
        res.status(500).json({ success: false, error: error.message });
      }
    });

    app.post("/api/config/open", async (req, res) => {
      try {
        const result = await this.openConfigEditor();
        res.json(result);
      } catch (error) {
        res.status(500).json({ success: false, error: error.message });
      }
    });

    this.httpServer = app.listen(this.port + 1);
    this.log(`HTTP API server started on port ${this.port + 1}`, "success");
  }

  async startWebSocketServer() {
    const { WebSocketServer } = await import("ws");

    this.wsServer = new WebSocketServer({
      port: this.port,
      perMessageDeflate: false
    });

    this.wsServer.on("connection", (ws, req) => {
      const clientId = `${req.socket.remoteAddress}:${req.socket.remotePort}`;
      this.clients.add(ws);
      this.log(`Browser extension connected: ${clientId}`, "success");

      ws.send(JSON.stringify({
        type: "connection_established",
        servers: this.getServerList(),
        timestamp: new Date().toISOString()
      }));

      ws.on("message", async (data) => {
        try {
          const message = JSON.parse(data);
          await this.handleWebSocketMessage(ws, message);
        } catch (error) {
          this.log(`WebSocket message error: ${error.message}`, "error");
          ws.send(JSON.stringify({
            type: "error",
            id: message?.id,
            error: {
              code: -1,
              message: error.message,
              timestamp: new Date().toISOString()
            }
          }));
        }
      });

      ws.on("close", () => {
        this.clients.delete(ws);
        this.log(`Browser extension disconnected: ${clientId}`, "warn");
      });

      ws.on("error", (error) => {
        this.log(`WebSocket error for ${clientId}: ${error.message}`, "error");
      });
    });

    this.log(`WebSocket server started on port ${this.port}`, "success");
  }

  async handleWebSocketMessage(ws, message) {
    this.log(`Received message: ${message.type}`, "debug");

    switch (message.type) {
      case "ping":
        ws.send(JSON.stringify({ type: "pong", timestamp: new Date().toISOString() }));
        break;

      case "list_servers":
        ws.send(JSON.stringify({
          type: "servers_list",
          id: message.id,
          servers: this.getServerList(),
          timestamp: new Date().toISOString()
        }));
        break;

      case "get_tools":
        await this.handleGetTools(ws, message);
        break;

      case "tools/call":
        await this.handleToolCall(ws, message);
        break;

      case "get_config_status":
        await this.handleGetConfigStatus(ws, message);
        break;

      case "open_config_editor":
        await this.handleOpenConfigEditor(ws, message);
        break;

      default:
        ws.send(JSON.stringify({
          type: "error",
          id: message.id,
          error: {
            code: -32601,
            message: `Unknown message type: ${message.type}`
          }
        }));
    }
  }

  async handleGetTools(ws, message) {
    const { server: serverId, id } = message;
    try {
      const tools = await this.getServerTools(serverId);
      ws.send(JSON.stringify({
        type: "tools_list",
        id,
        server: serverId,
        tools,
        timestamp: new Date().toISOString()
      }));
    } catch (error) {
      ws.send(JSON.stringify({
        type: "error",
        id,
        error: { message: error.message, server: serverId }
      }));
    }
  }

  async handleToolCall(ws, message) {
    const { server, tool, arguments: toolArgs, id } = message;
    try {
      const result = await this.callTool(server, tool, toolArgs);
      ws.send(JSON.stringify({
        type: "tool_result",
        id,
        server,
        tool,
        result,
        timestamp: new Date().toISOString()
      }));
    } catch (error) {
      ws.send(JSON.stringify({
        type: "error",
        id,
        error: {
          message: error.message,
          server,
          tool,
          stack: this.verbose ? error.stack : undefined
        }
      }));
    }
  }

  async handleGetConfigStatus(ws, message) {
    const { id } = message;
    try {
      const status = await this.getConfigStatus();
      ws.send(JSON.stringify({
        type: "config_status",
        id,
        ...status,
        timestamp: new Date().toISOString()
      }));
    } catch (error) {
      ws.send(JSON.stringify({
        type: "error",
        id,
        error: { message: error.message }
      }));
    }
  }

  async handleOpenConfigEditor(ws, message) {
    const { id } = message;
    try {
      const result = await this.openConfigEditor();
      ws.send(JSON.stringify({
        type: "config_editor_result",
        id,
        ...result,
        timestamp: new Date().toISOString()
      }));
    } catch (error) {
      ws.send(JSON.stringify({
        type: "error",
        id,
        error: { message: error.message }
      }));
    }
  }

  async startMcpServers() {
    const servers = this.config.mcpServers || {};
    const startPromises = Object.entries(servers).map(async ([name, serverConfig]) => {
      await this.startMcpServer(name, serverConfig);
    });

    await Promise.allSettled(startPromises);
    this.log(`Started ${this.mcpServers.size} MCP servers`, "success");

    // Broadcast initial server list
    this.broadcastServerListUpdate();
  }

  async startMcpServer(name, config) {
    this.log(`Starting MCP server: ${name}`, "info");

    if (config.type === "sse") {
      this.log(`[${name}] SSE config: ${JSON.stringify(config)}`, "debug");
      this.mcpServers.set(name, { type: "sse", url: config.url, config });
      // Broadcast server list update for SSE servers
      this.broadcastServerListUpdate();
      return;
    }

    try {
      this.log(`[${name}] Spawning process: ${config.command} ${(config.args || []).join(' ')}`, "debug");

      // Spawn process manually like Cursor does
      const child = spawn(config.command, config.args || [], {
        env: { ...process.env, ...config.env },
        stdio: ['pipe', 'pipe', 'pipe'], // Capture stderr too
        shell: process.platform === 'win32'
      });

      // Capture stderr for error reporting
      let stderrOutput = '';
      child.stderr.on('data', (data) => {
        const errorText = data.toString();
        stderrOutput += errorText;
        if (this.verbose) {
          this.log(`[${name}] stderr: ${errorText.trim()}`, "warn");
        }
      });

      // Handle process exit early (before initialization)
      let processExited = false;
      child.on('exit', (code, signal) => {
        if (!processExited && code !== null && code !== 0) {
          processExited = true;
          const errorMsg = `Process exited with code ${code}${stderrOutput ? ': ' + stderrOutput.trim() : ''}`;
          this.handleServerStartupError(name, errorMsg);
        }
      });

      child.on('error', (error) => {
        if (!processExited) {
          processExited = true;
          this.handleServerStartupError(name, `Process error: ${error.message}`);
        }
      });

      // Wait for process to be ready with better error handling
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          if (!processExited) {
            const timeoutMsg = `Process start timeout (30s)${stderrOutput ? ': ' + stderrOutput.trim() : ''}`;
            this.handleServerStartupError(name, timeoutMsg);
            reject(new Error(timeoutMsg));
          }
        }, 30000);

        let dataReceived = false;
        const dataHandler = (data) => {
          if (!dataReceived && !processExited) {
            dataReceived = true;
            clearTimeout(timeout);
            resolve();
          }
        };

        child.stdout.once('data', dataHandler);

        // Also resolve if process starts successfully (some servers don't send immediate data)
        setTimeout(() => {
          if (!child.killed && child.pid && !processExited && !dataReceived) {
            clearTimeout(timeout);
            resolve();
          }
        }, 5000);
      });

      this.log(`[${name}] Process started, creating JSON-RPC client`, "debug");

      // Create a simple JSON-RPC client with longer timeouts
      const mcpClient = new SimpleJSONRPCClient(child.stdin, child.stdout, name, this.verbose);

      // Initialize the connection with longer timeout
      await mcpClient.request('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: `bridge-${name}`, version: '1.0.0' }
      }, 60000); // 60 second timeout for initialization

      this.log(`[${name}] Initialized, getting tools list`, "debug");

      // Get tools using raw JSON-RPC with longer timeout
      const toolsResponse = await mcpClient.request('tools/list', {}, 30000); // 30 second timeout for tools list
      const tools = toolsResponse.tools || [];

      this.log(`[READY] MCP server ${name} responded with ${tools.length} tools`, "success");

      // Log tool names for debugging
      if (tools.length > 0) {
        const toolNames = tools.map(t => t.name).join(', ');
        this.log(`[${name}] Available tools: ${toolNames}`, "debug");
      }

      this.mcpServers.set(name, {
        type: "stdio",
        client: mcpClient,
        process: child,
        config,
        tools
      });

      // Clear any previous runtime errors for this server
      if (this.serverRuntimeErrors.has(name)) {
        this.serverRuntimeErrors.delete(name);
        // Broadcast updated status to clear the error in UI
        this.broadcastConfigStatus();
      }

      // Broadcast server list update when a server is successfully started
      this.broadcastServerListUpdate();

    } catch (error) {
      const errorMessage = `Failed to start MCP server: ${error.message}`;
      this.log(`[${name}] ${errorMessage}`, "error");
      if (this.verbose) {
        console.error(error.stack);
      }

      // Use the error handler to broadcast to clients
      this.handleServerStartupError(name, errorMessage);
      // Don't throw - let the config update process continue
    }

    this.log(`MCP server ${name} started successfully`, "success");
  }

  async getServerTools(serverId) {
    const server = this.mcpServers.get(serverId);
    if (!server?.client) {
      throw new Error(`Server not found or not connected: ${serverId}`);
    }

    try {
      const toolsResponse = await server.client.request('tools/list', {}, 30000); // 30 second timeout
      return toolsResponse.tools || [];
    } catch (error) {
      this.log(`[${serverId}] Failed to get tools: ${error.message}`, "error");
      return server.tools || []; // Return cached tools if available
    }
  }

  async callTool(serverId, toolName, toolArgs) {
    const server = this.mcpServers.get(serverId);
    if (!server?.client) {
      throw new Error(`Server not found or not connected: ${serverId}`);
    }

    this.log(`Calling tool ${toolName} on server ${serverId}`, "debug");

    try {
      const result = await server.client.callTool(toolName, toolArgs);
      return result;
    } catch (error) {
      this.log(`Tool call failed: ${error.message}`, "error");
      throw error;
    }
  }

  async getAllServersWithTools() {
    const servers = [];

    for (const [name, server] of this.mcpServers) {
      try {
        const tools = await this.getServerTools(name);

        servers.push({
          id: name,
          name,
          type: server.type,
          status: server.client ? "connected" : "disconnected",
          tools,
          capabilities: {
            tools: tools.length > 0
          }
        });
      } catch (error) {
        servers.push({
          id: name,
          name,
          type: server.type,
          status: "error",
          error: error.message,
          tools: server.tools || []
        });
      }
    }

    return servers;
  }

  getServerList() {
    return Array.from(this.mcpServers.entries()).map(([name, server]) => ({
      id: name,
      name,
      type: server.type,
      status: server.client ? "connected" : "disconnected",
      tools: server.tools?.length || 0
    }));
  }

  async getConfigStatus() {
    try {
      const { getConfig, resolvePath } = await import("./config.js");
      const configPath = resolvePath("~/.perplexity-mcp/config.json");

      // Check if config file exists and is valid
      const fs = await import("fs/promises");

      try {
        await fs.access(configPath);
        // Try to parse the config to check for errors
        const config = await getConfig("~/.perplexity-mcp/config.json");

        const errors = [];

        // Basic validation
        if (!config.mcpServers || typeof config.mcpServers !== 'object') {
          errors.push("Missing or invalid 'mcpServers' configuration");
        }

        // Validate each server configuration
        if (config.mcpServers) {
          for (const [serverName, serverConfig] of Object.entries(config.mcpServers)) {
            if (!serverConfig.command && serverConfig.type !== 'sse') {
              errors.push(`Server '${serverName}': Missing 'command' property`);
            }
            if (serverConfig.type === 'sse' && !serverConfig.url) {
              errors.push(`Server '${serverName}': SSE type requires 'url' property`);
            }
          }
        }

        return {
          success: true,
          path: configPath,
          valid: errors.length === 0,
          errors: errors
        };

      } catch (parseError) {
        return {
          success: true,
          path: configPath,
          valid: false,
          errors: [`Config file parse error: ${parseError.message}`]
        };
      }

    } catch (error) {
      return {
        success: false,
        error: `Config file not found or inaccessible: ${error.message}`,
        errors: [`Config file not found: ${error.message}`]
      };
    }
  }

  async openConfigEditor() {
    try {
      const { resolvePath } = await import("./config.js");
      const configPath = resolvePath("~/.perplexity-mcp/config.json");

      // Check if config file exists, create if it doesn't
      const fs = await import("fs/promises");
      const path = await import("path");

      try {
        await fs.access(configPath);
      } catch (error) {
        // File doesn't exist, create default config
        const { createDefaultConfig } = await import("./config.js");
        await createDefaultConfig("~/.perplexity-mcp/config.json");
        this.log("Created default config file", "info");
      }

      // Open the config file in the default editor
      const { spawn } = await import("child_process");
      const os = await import("os");

      let command, args;

      if (process.platform === 'win32') {
        // Windows: use notepad or default editor
        command = 'notepad';
        args = [configPath];
      } else if (process.platform === 'darwin') {
        // macOS: use default editor
        command = 'open';
        args = ['-e', configPath];
      } else {
        // Linux: try common editors
        const editors = ['code', 'gedit', 'nano', 'vim'];
        command = editors[0]; // Default to VS Code
        args = [configPath];

        // Try to find an available editor
        for (const editor of editors) {
          try {
            const { execSync } = await import("child_process");
            execSync(`which ${editor}`, { stdio: 'ignore' });
            command = editor;
            break;
          } catch (e) {
            // Editor not found, try next
          }
        }
      }

      const child = spawn(command, args, {
        detached: true,
        stdio: 'ignore'
      });

      child.unref(); // Allow parent process to exit

      this.log(`Opened config file in editor: ${configPath}`, "success");

      return {
        success: true,
        message: `Config file opened in ${command}`,
        path: configPath
      };

    } catch (error) {
      this.log(`Failed to open config editor: ${error.message}`, "error");
      return {
        success: false,
        error: error.message
      };
    }
  }

  // Config file monitoring and validation
  async startConfigMonitoring() {
    if (!this.configPath) {
      this.log("No config path provided, skipping config monitoring", "warn");
      return;
    }

    try {
      const configModule = await import("./config.js");
      const resolvedPath = configModule.resolvePath(this.configPath);

      this.log(`Starting config file monitoring: ${resolvedPath}`, "info");

      this.configWatcher = fs.watchFile(resolvedPath, { interval: 1000 }, (curr, prev) => {
        if (curr.mtime > prev.mtime) {
          this.log("Config file changed, reloading...", "info");
          this.handleConfigChange();
        }
      });
    } catch (error) {
      this.log(`Failed to start config monitoring: ${error.message}`, "error");
    }
  }

  async handleConfigChange() {
    try {
      // Reload config
      const configModule = await import("./config.js");
      const newConfig = await configModule.getConfig(this.configPath);

      // Validate config
      const validation = this.validateConfig(newConfig);
      this.configValidationErrors = validation.errors;

      if (validation.errors.length > 0) {
        this.log(`Config validation failed: ${validation.errors.length} errors found`, "error");
        validation.errors.forEach(error => {
          this.log(`  - ${error}`, "error");
        });
      } else {
        this.log("Config validation passed", "success");
      }

      // Update config and restart servers if validation passed
      if (validation.errors.length === 0) {
        const oldConfig = this.config;
        this.config = newConfig;

        // Check if server configuration changed
        const serverChanges = this.getServerConfigChanges(oldConfig, newConfig);

        if (serverChanges.hasChanges) {
          this.log("Server configuration changed, updating MCP servers...", "info");
          this.log(`Servers to add: [${serverChanges.toAdd.join(', ')}]`, "info");
          this.log(`Servers to remove: [${serverChanges.toRemove.join(', ')}]`, "info");
          this.log(`Servers to restart: [${serverChanges.toRestart.join(', ')}]`, "info");
          await this.updateMcpServers(serverChanges);
        } else {
          this.log("Server configuration unchanged", "info");
        }
      }

      // Broadcast config status to all connected clients
      this.broadcastConfigStatus();

    } catch (error) {
      this.log(`Error handling config change: ${error.message}`, "error");
      this.configValidationErrors = [`Failed to load config: ${error.message}`];
      this.broadcastConfigStatus();
    }
  }

  validateConfig(config) {
    const errors = [];

    if (!config) {
      errors.push("Config is null or undefined");
      return { errors };
    }

    if (!config.mcpServers || typeof config.mcpServers !== 'object') {
      errors.push("Missing or invalid 'mcpServers' section");
      return { errors };
    }

    // Validate each server configuration
    for (const [serverName, serverConfig] of Object.entries(config.mcpServers)) {
      if (!serverConfig) {
        errors.push(`Server '${serverName}': Configuration is null`);
        continue;
      }

      if (serverConfig.type === 'sse') {
        if (!serverConfig.url) {
          errors.push(`Server '${serverName}': SSE servers must have a 'url' property`);
        } else if (!serverConfig.url.startsWith('http://') && !serverConfig.url.startsWith('https://')) {
          errors.push(`Server '${serverName}': SSE URL must start with http:// or https://`);
        }
      } else {
        // Standard stdio server
        if (!serverConfig.command) {
          errors.push(`Server '${serverName}': Missing 'command' property`);
        }

        if (serverConfig.args && !Array.isArray(serverConfig.args)) {
          errors.push(`Server '${serverName}': 'args' must be an array`);
        }

        if (serverConfig.env && typeof serverConfig.env !== 'object') {
          errors.push(`Server '${serverName}': 'env' must be an object`);
        }
      }
    }

    // Validate bridge configuration
    if (config.bridge) {
      if (config.bridge.port && (typeof config.bridge.port !== 'number' || config.bridge.port < 1 || config.bridge.port > 65535)) {
        errors.push("Bridge port must be a number between 1 and 65535");
      }

      if (config.bridge.autoConnect && typeof config.bridge.autoConnect !== 'boolean') {
        errors.push("Bridge autoConnect must be a boolean");
      }
    }

    return { errors };
  }

  getServerConfigChanges(oldConfig, newConfig) {
    const oldServers = oldConfig.mcpServers || {};
    const newServers = newConfig.mcpServers || {};

    const oldServerNames = new Set(Object.keys(oldServers));
    const newServerNames = new Set(Object.keys(newServers));

    const toAdd = [];
    const toRemove = [];
    const toRestart = [];

    // Find servers to add (in new but not in old)
    for (const serverName of newServerNames) {
      if (!oldServerNames.has(serverName)) {
        toAdd.push(serverName);
      }
    }

    // Find servers to remove (in old but not in new)
    for (const serverName of oldServerNames) {
      if (!newServerNames.has(serverName)) {
        toRemove.push(serverName);
      }
    }

    // Find servers to restart (config changed)
    for (const serverName of newServerNames) {
      if (oldServerNames.has(serverName)) {
        const oldServerConfig = JSON.stringify(oldServers[serverName]);
        const newServerConfig = JSON.stringify(newServers[serverName]);
        if (oldServerConfig !== newServerConfig) {
          toRestart.push(serverName);
        }
      }
    }

    return {
      hasChanges: toAdd.length > 0 || toRemove.length > 0 || toRestart.length > 0,
      toAdd,
      toRemove,
      toRestart
    };
  }

  async updateMcpServers(changes) {
    // Remove servers that are no longer in config
    for (const serverName of changes.toRemove) {
      if (this.mcpServers.has(serverName)) {
        const server = this.mcpServers.get(serverName);
        this.log(`Removing MCP server: ${serverName}`, "warn");
        if (server.process && !server.process.killed) {
          server.process.kill("SIGTERM");
        }
        this.mcpServers.delete(serverName);
      }
    }

    // Broadcast update after server removals
    if (changes.toRemove.length > 0) {
      this.broadcastServerListUpdate();
    }

    // Restart servers with changed config
    for (const serverName of changes.toRestart) {
      if (this.mcpServers.has(serverName)) {
        const server = this.mcpServers.get(serverName);
        this.log(`Restarting MCP server: ${serverName}`, "warn");
        if (server.process && !server.process.killed) {
          this.log(`[${serverName}] Killing existing process (PID: ${server.process.pid})`, "info");
          server.process.kill("SIGTERM");
        }
        this.mcpServers.delete(serverName);
        this.log(`[${serverName}] Removed from servers map`, "info");

        // Wait a bit for cleanup
        this.log(`[${serverName}] Waiting for cleanup...`, "info");
        await new Promise(resolve => setTimeout(resolve, 1000));
      } else {
        this.log(`[${serverName}] Server not in map (possibly failed previously), will attempt to start`, "info");
      }

      // Always attempt to start the server (whether it was running or not)
      this.log(`[${serverName}] Starting with new configuration...`, "info");
      try {
        await this.startMcpServer(serverName, this.config.mcpServers[serverName]);
        this.log(`[${serverName}] Successfully restarted`, "success");
      } catch (error) {
        this.log(`Failed to restart server ${serverName}: ${error.message}`, "error");
      }
    }

    // Add new servers
    for (const serverName of changes.toAdd) {
      this.log(`Adding new MCP server: ${serverName}`, "info");
      try {
        await this.startMcpServer(serverName, this.config.mcpServers[serverName]);
      } catch (error) {
        this.log(`Failed to start new server ${serverName}: ${error.message}`, "error");
      }
    }

    this.log(`MCP servers updated: +${changes.toAdd.length} -${changes.toRemove.length} ~${changes.toRestart.length}`, "success");

    // Broadcast final server list update after all changes
    this.broadcastServerListUpdate();
  }

  async restartMcpServers() {
    // Stop all current servers
    for (const [name, server] of this.mcpServers) {
      this.log(`Stopping MCP server: ${name}`, "warn");
      if (server.process && !server.process.killed) {
        server.process.kill("SIGTERM");
      }
    }

    // Clear the servers map
    this.mcpServers.clear();

    // Wait a bit for cleanup
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Start new servers with new config
    await this.startMcpServers();

    this.log("MCP servers restarted with new configuration", "success");

    // Broadcast server list update after restart
    this.broadcastServerListUpdate();
  }

  handleServerStartupError(serverName, errorMessage) {
    this.log(`❌ Server startup failed [${serverName}]: ${errorMessage}`, "error");

    // Add to server runtime errors (separate from config validation errors)
    if (!this.serverRuntimeErrors) {
      this.serverRuntimeErrors = new Map();
    }
    this.serverRuntimeErrors.set(serverName, {
      error: errorMessage,
      timestamp: new Date().toISOString()
    });

    // Immediately broadcast the error status
    this.broadcastConfigStatus();
  }

  broadcastConfigStatus() {
    // Combine config validation errors and server runtime errors
    const allErrors = [...this.configValidationErrors];

    // Add server runtime errors
    for (const [serverName, errorInfo] of this.serverRuntimeErrors) {
      allErrors.push(`Server '${serverName}': ${errorInfo.error}`);
    }

    const status = {
      type: "config_status_update",
      hasErrors: allErrors.length > 0,
      errors: allErrors,
      configValidationErrors: this.configValidationErrors,
      serverRuntimeErrors: Object.fromEntries(this.serverRuntimeErrors),
      timestamp: new Date().toISOString()
    };

    // Send to all connected WebSocket clients
    for (const ws of this.clients) {
      try {
        ws.send(JSON.stringify(status));
      } catch (error) {
        this.log(`Failed to send config status to client: ${error.message}`, "error");
      }
    }
  }

  broadcastServerListUpdate() {
    const serverList = this.getServerList();
    const message = {
      type: "servers_list",
      servers: serverList,
      timestamp: new Date().toISOString()
    };

    this.log(`Broadcasting server list update: ${serverList.length} servers`, "debug");

    // Send to all connected WebSocket clients
    for (const ws of this.clients) {
      try {
        ws.send(JSON.stringify(message));
      } catch (error) {
        this.log(`Failed to send server list to client: ${error.message}`, "error");
      }
    }
  }

  stopConfigMonitoring() {
    if (this.configWatcher) {
      fs.unwatchFile(this.configWatcher);
      this.configWatcher = null;
      this.log("Config file monitoring stopped", "info");
    }
  }

  async stop() {
    this.log("Shutting down bridge...", "warn");

    // Stop config monitoring
    this.stopConfigMonitoring();

    // Close all WebSocket connections
    for (const ws of this.clients) {
      ws.close();
    }

    // Stop all MCP servers
    for (const [name, server] of this.mcpServers) {
      this.log(`Stopping MCP server: ${name}`, "warn");
      if (server.process && !server.process.killed) {
        server.process.kill("SIGTERM");
      }
    }

    // Close servers
    if (this.wsServer) {
      this.wsServer.close();
    }
    if (this.httpServer) {
      this.httpServer.close();
    }

    this.log("Bridge shutdown complete", "success");
  }
}

// Simple JSON-RPC client implementation with configurable timeouts
class SimpleJSONRPCClient {
  constructor(stdin, stdout, serverName = 'unknown', verbose = false) {
    this.stdin = stdin;
    this.stdout = stdout;
    this.serverName = serverName;
    this.verbose = verbose;
    this.pendingRequests = new Map();
    this.messageId = 1;

    this.stdout.on('data', (data) => {
      const lines = data.toString().split('\n').filter(line => line.trim());
      for (const line of lines) {
        try {
          const message = JSON.parse(line);
          if (this.verbose) {
            console.log(`[${this.serverName}] Received:`, JSON.stringify(message));
          }

          if (message.id && this.pendingRequests.has(message.id)) {
            const { resolve, reject } = this.pendingRequests.get(message.id);
            this.pendingRequests.delete(message.id);

            if (message.error) {
              reject(new Error(message.error.message || 'RPC Error'));
            } else {
              resolve(message.result);
            }
          }
        } catch (err) {
          // Ignore non-JSON lines (like console.log from server)
          if (this.verbose && line.trim()) {
            console.log(`[${this.serverName}] Non-JSON output:`, line);
          }
        }
      }
    });
  }

  async request(method, params = {}, timeoutMs = 60000) { // Default 60 second timeout
    const id = this.messageId++;
    const message = {
      jsonrpc: '2.0',
      id,
      method,
      params
    };

    if (this.verbose) {
      console.log(`[${this.serverName}] Sending:`, JSON.stringify(message));
    }

    return new Promise((resolve, reject) => {
      this.pendingRequests.set(id, { resolve, reject });

      // Set configurable timeout
      const timeout = setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          reject(new Error(`Request timeout for ${method} (${timeoutMs}ms)`));
        }
      }, timeoutMs);

      // Clear timeout when request completes
      const originalResolve = resolve;
      const originalReject = reject;

      resolve = (value) => {
        clearTimeout(timeout);
        originalResolve(value);
      };

      reject = (error) => {
        clearTimeout(timeout);
        originalReject(error);
      };

      this.pendingRequests.set(id, { resolve, reject });

      this.stdin.write(JSON.stringify(message) + '\n');
    });
  }

  async callTool(name, args) {
    return this.request('tools/call', { name, arguments: args }, 120000); // 2 minute timeout for tool calls
  }
}

export default MCPBridge;
