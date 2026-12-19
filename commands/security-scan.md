---
description: Run security scan on the project
agent: Security
---

Run the DevCore security scanner on the project or a specific path. Detects hardcoded secrets, injection vulnerabilities, XSS sinks, weak crypto, path traversal, and unsafe deserialization.

Usage:
```
/security-scan [path]
```

Options:
- `path` — directory or file to scan (default: project root)

The scanner checks for:
- **Secrets**: API keys, tokens, passwords, private keys, AWS/GitHub tokens
- **Injection**: SQLi, command injection, eval usage
- **XSS**: innerHTML, dangerouslySetInnerHTML
- **Weak Crypto**: MD5, SHA1, Math.random()
- **Path Traversal**: `../` patterns
- **Deserialization**: unsafe JSON/YAML/eval on user input

Output: findings with rule, level (critical/high/medium/low/info), file, line, CWE, OWASP category.