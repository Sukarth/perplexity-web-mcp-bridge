# Security Policy

## Supported Versions

We provide security updates for the following versions:

| Version | Supported          |
| ------- | ------------------ |
| 1.0.x   |        ✔️          |

## Reporting a Vulnerability

The security of Perplexity Web MCP Bridge is important to us. If you discover a security vulnerability, please follow these steps:

### 🚨 For Critical Security Issues

**DO NOT** create a public GitHub issue for security vulnerabilities.

Instead, please email security details directly to:
- **Email**: [Create an issue](https://github.com/sukarth/perplexity-web-mcp-bridge/issues) with "SECURITY" in the title
- **GitHub**: You can also use GitHub's private vulnerability reporting feature

### 📝 What to Include

When reporting a security vulnerability, please include:

1. **Description** of the vulnerability
2. **Steps to reproduce** the issue
3. **Potential impact** and attack scenarios
4. **Suggested fix** (if you have one)
5. **Your contact information** for follow-up

### ⏱️ Response Timeline

- **Acknowledgment**: Within 48 hours
- **Initial Assessment**: Within 1 week
- **Status Updates**: Weekly until resolved
- **Resolution**: Varies based on complexity

## 🔒 Security Considerations

### Local Network Exposure

The MCP Bridge runs a WebSocket server on your local machine (default port 54319). This server:

- **Only accepts connections from localhost** by default
- **Does not expose any authentication endpoints**
- **Should not be accessible from external networks**

### MCP Server Security

When configuring MCP servers, be aware that:

- **MCP servers have access to your local system** based on their configuration
- **API tokens and credentials** are stored in your config file
- **File system access** should be limited to necessary directories only

### Best Practices

#### Configuration Security

1. **Protect your config file**:
   ```bash
   chmod 600 ~/.perplexity-mcp/config.json
   ```

2. **Use environment variables** for sensitive data:
   ```json
   {
     "mcpServers": {
       "github": {
         "env": {
           "GITHUB_TOKEN": "${GITHUB_TOKEN}"
         }
       }
     }
   }
   ```

3. **Limit filesystem access**:
   ```json
   {
     "mcpServers": {
       "filesystem": {
         "args": ["-y", "@modelcontextprotocol/server-filesystem", "/safe/directory/only"]
       }
     }
   }
   ```

#### Network Security

1. **Firewall Configuration**: Ensure port 54319 is not exposed to external networks
2. **Proxy/VPN**: Be cautious when using the bridge over VPNs or proxies
3. **Browser Security**: Keep your browser updated for extension security

#### API Token Management

1. **Use minimal permissions** for API tokens
2. **Regularly rotate tokens**
3. **Store tokens securely** (password managers, environment variables)
4. **Never commit tokens** to version control

### Browser Extension Security

The companion browser extension:

- **Only injects code on Perplexity.ai domains**
- **Communicates only with localhost WebSocket**
- **Does not collect or transmit personal data**
- **Follows Chrome extension security guidelines**

## 🛡️ Known Security Considerations

### MCP Server Trust

- MCP servers execute with your user permissions
- Only install MCP servers from trusted sources
- Review MCP server code when possible
- Be cautious with servers that require broad system access

### Configuration File Access

- The config file may contain sensitive API tokens
- Ensure proper file permissions on multi-user systems
- Consider using environment variables for secrets

### WebSocket Communication

- Communication between extension and bridge is unencrypted (localhost only)
- Messages contain potentially sensitive data (API responses, file contents)
- WebSocket server does not implement authentication (relies on localhost isolation)

## 🔍 Security Auditing

### Self-Assessment

You can audit your installation:

1. **Check running processes**:
   ```bash
   ps aux | grep perplexity-web-mcp-bridge
   ```

2. **Verify network listeners**:
   ```bash
   netstat -tlnp | grep 54319
   ```

3. **Review config file permissions**:
   ```bash
   ls -la ~/.perplexity-mcp/config.json
   ```

### Regular Security Practices

- **Keep Node.js updated** to the latest LTS version
- **Update MCP servers** regularly
- **Monitor for unusual network activity**
- **Review browser extension permissions** periodically

## 📋 Security Checklist

Before using in production or sensitive environments:

- [ ] Config file has restricted permissions (600)
- [ ] API tokens use minimal required permissions
- [ ] Filesystem access is limited to necessary directories
- [ ] Port 54319 is not exposed to external networks
- [ ] MCP servers are from trusted sources
- [ ] Regular security updates are applied

## 🆘 Security Incident Response

If you suspect a security breach:

1. **Immediately stop** the bridge server
2. **Revoke any API tokens** used in the configuration
3. **Check system logs** for unauthorized access
4. **Report the incident** following our vulnerability reporting process
5. **Wait for guidance** before restarting services

## 📚 Additional Resources

- [Node.js Security Best Practices](https://nodejs.org/en/docs/guides/security/)
- [Chrome Extension Security](https://developer.chrome.com/docs/extensions/mv3/security/)
- [MCP Protocol Security](https://modelcontextprotocol.io/introduction)

## 🔄 Updates to This Policy

This security policy may be updated periodically. Please check back regularly for any changes.

---

**Last Updated**: July 2025

For questions about this security policy, please contact [Sukarth](https://github.com/sukarth).
