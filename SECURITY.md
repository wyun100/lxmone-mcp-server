# Security Policy

## Supported Versions

The following versions of `lxmone-mcp-server` currently receive security updates:

| Version | Supported |
| ------- | --------- |
| 0.3.x   | Yes       |
| < 0.3.0 | No        |

## Reporting a Vulnerability

Please do **not** report security vulnerabilities through public GitHub issues.

To report a security issue privately, contact the maintainers via either of the following channels:

- **Email:** `support@lxmone.xyz`
- **GitHub Security Advisories:** https://github.com/wyun100/lxmone-mcp-server/security/advisories/new

When reporting a vulnerability, please include:

1. A clear description of the issue and affected component (`stdio` MCP server, remote HTTP transport, SSRF guard, or `skills/lxmone-multimodal` CLI).
2. Steps to reproduce or a minimal proof of concept.
3. The package version and Node.js runtime version.

## Response Timeline

- **Acknowledgment:** within 48 hours of receipt.
- **Triage & assessment:** within 5 business days.
- **Remediation & disclosure:** coordinated privately with the reporter until a patched release is published.

## Scope & Credential Handling

- Never commit or include live `lxmone.xyz` API keys in bug reports, issues, or pull requests.
- Rotate any exposed API key immediately in your `lxmone.xyz` account dashboard.
