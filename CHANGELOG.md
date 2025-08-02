# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2025-07-30

### Added
- Initial release of Perplexity Web MCP Bridge
- WebSocket server for MCP protocol communication
- Configuration system for MCP server management
- CLI tool with npx support
- Support for popular MCP servers (GitHub, filesystem, database, etc.)
- Real-time bridge between Perplexity web interface and MCP ecosystem
- Health check endpoint for monitoring
- Verbose logging and debug mode
- Configuration file validation and error handling
- Hot reloading of configuration changes
- Cross-platform support (Windows, macOS, Linux)
- Comprehensive documentation for open source release
- Security policy and guidelines
- Contributing guidelines

### Features
- **WebSocket Server**: Runs on port 54319 by default
- **MCP Server Management**: Automatic spawning and management of MCP server processes
- **Configuration System**: JSON-based configuration with environment variable support
- **Error Handling**: Comprehensive error reporting for server failures
- **Development Mode**: Verbose logging for debugging
- **Process Management**: Graceful shutdown and cleanup of MCP servers

### Technical Details
- Built with Node.js 18+
- Uses WebSocket for real-time communication
- Supports JSON-RPC protocol for MCP communication
- Express.js for health check endpoints
- Cross-platform process management
- File system watching for configuration updates

## Pre-release Development
- Multiple iterations of WebSocket communication protocol
- Browser extension integration development
- MCP server compatibility testing
- Configuration system refinement
- Error handling improvements
