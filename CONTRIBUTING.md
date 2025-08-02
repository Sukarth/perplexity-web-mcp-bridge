# Contributing to Perplexity Web MCP Bridge

Thank you for your interest in contributing to Perplexity Web MCP Bridge! This document provides guidelines and information for contributors.

## 🚀 Getting Started

### Prerequisites

- Node.js 18 or higher
- npm or yarn
- Git
- Chrome/Chromium browser for testing

### Development Setup

1. **Fork the repository** on GitHub

2. **Clone your fork**:
   ```bash
   git clone https://github.com/YOUR_USERNAME/perplexity-web-mcp-bridge.git
   cd perplexity-web-mcp-bridge
   ```

3. **Add the upstream repository**:
   ```bash
   git remote add upstream https://github.com/sukarth/perplexity-web-mcp-bridge.git
   ```

4. **Install dependencies**:
   ```bash
   npm install
   ```

5. **Run the development server**:
   ```bash
   npm run dev
   ```

## 🎯 How to Contribute

### Types of Contributions

We welcome various types of contributions:

- 🐛 **Bug Reports**: Help us identify and fix issues
- 💡 **Feature Requests**: Suggest new functionality
- 🔧 **Code Contributions**: Bug fixes, new features, improvements
- 📚 **Documentation**: Improve README, add examples, write guides
- 🧪 **Testing**: Add test cases, improve test coverage
- 🎨 **UI/UX**: Improve user interface and experience

### Reporting Issues

Before creating a new issue, please:

1. **Search existing issues** to avoid duplicates
2. **Use the issue templates** when available
3. **Provide detailed information**:
   - Node.js version
   - Operating system
   - Browser version
   - Steps to reproduce
   - Expected vs actual behavior
   - Error messages or logs

### Suggesting Features

When suggesting new features:

1. **Check existing feature requests** first
2. **Explain the use case** and why it's valuable
3. **Provide examples** of how it would work
4. **Consider implementation complexity**
5. **Be open to discussion** and alternative solutions

## 💻 Development Guidelines

### Code Style

- Use **ES6+ JavaScript** features
- Follow **consistent indentation** (2 spaces)
- Use **meaningful variable and function names**
- Add **comments for complex logic**
- Keep **functions small and focused**

### Commit Guidelines

We follow conventional commit format:

```
type(scope): description

[optional body]

[optional footer]
```

**Types:**
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation changes
- `style`: Code style changes (formatting, etc.)
- `refactor`: Code refactoring
- `test`: Adding or updating tests
- `chore`: Maintenance tasks

**Examples:**
```bash
git commit -m "feat(bridge): add support for custom MCP server timeouts"
git commit -m "fix(config): handle missing config file gracefully"
git commit -m "docs(readme): update installation instructions"
```

### Branch Naming

Use descriptive branch names:

- `feature/add-server-timeout-support`
- `fix/config-validation-error`
- `docs/improve-setup-guide`
- `refactor/simplify-websocket-handling`

### Pull Request Process

1. **Create a new branch** from `main`:
   ```bash
   git checkout -b feature/your-feature-name
   ```

2. **Make your changes** following the guidelines above

3. **Test your changes**:
   ```bash
   npm run dev
   # Test manually with the browser extension
   ```

4. **Commit your changes** with clear messages

5. **Push to your fork**:
   ```bash
   git push origin feature/your-feature-name
   ```

6. **Create a Pull Request** with:
   - Clear title and description
   - Reference to related issues
   - Screenshots if applicable
   - Testing instructions

### Code Review Process

- All submissions require **code review**
- Maintainers will review PRs as time permits
- **Be responsive** to feedback and suggestions
- **Update your PR** based on review comments
- Once approved, maintainers will merge your PR

## 🧪 Testing

### Manual Testing

1. **Start the bridge server**:
   ```bash
   npm run dev
   ```

2. **Install the browser extension** (from companion repository)

3. **Test with Perplexity.ai**:
   - Verify WebSocket connection
   - Test MCP tool integration
   - Check error handling

### Configuration Testing

Test with various MCP server configurations in `test_files/`:

```bash
# Test with different config files
perplexity-web-mcp-bridge --config ./test_files/test-config.json
```

### Integration Testing

- Test with popular MCP servers (GitHub, filesystem, etc.)
- Verify cross-platform compatibility
- Test error scenarios and edge cases

## 📚 Documentation

### Writing Documentation

- Use **clear, concise language**
- Include **code examples** where helpful
- Add **screenshots** for UI changes
- Update **README.md** for significant changes
- Consider **beginner-friendly explanations**

### Documentation Structure

- `README.md` - Main project documentation
- `CONTRIBUTING.md` - This file
- `SECURITY.md` - Security guidelines
- `CHANGELOG.md` - Version history
- `md-files/` - Additional documentation

## 🏗️ Project Architecture

### Key Components

- **`bin/cli.js`** - CLI entry point and argument parsing
- **`src/bridge.js`** - WebSocket server and MCP management
- **`src/config.js`** - Configuration file handling

### Adding New Features

When adding features:

1. **Consider backward compatibility**
2. **Update configuration schema** if needed
3. **Add error handling** for edge cases
4. **Update documentation**
5. **Consider performance impact**

### WebSocket API

The bridge exposes a WebSocket API for the browser extension:

```javascript
// Message format
{
  "type": "mcp_request",
  "method": "tools/call",
  "params": {
    "name": "tool_name",
    "arguments": {}
  }
}
```

## 🐛 Debugging

### Debug Mode

Enable verbose logging:
```bash
npm run dev
# or
perplexity-web-mcp-bridge --dev
```

### Common Issues

- **Port conflicts**: Change port with `--port` flag
- **MCP server failures**: Check server logs and configuration
- **WebSocket errors**: Verify connection and message format

## 📋 Release Process

(For maintainers)

1. Update version in `package.json`
2. Update `CHANGELOG.md`
3. Create GitHub release
4. Publish to npm

## 🙋 Getting Help

- **GitHub Issues**: For bug reports and feature requests
- **Discussions**: For questions and community support
- **Email**: Contact [Sukarth](https://github.com/sukarth) for security issues

## 📄 License

By contributing, you agree that your contributions will be licensed under the MIT License.

---

Thank you for contributing to Perplexity Web MCP Bridge! 🎉
