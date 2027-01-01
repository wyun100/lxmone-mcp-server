# Security Policy

## Supported Versions

The following versions of the `lxmone-multimodal` agent skill (bundled with `lxmone-mcp-server`) currently receive security updates:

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

1. A description of the issue and affected file (for example `SKILL.md` or `scripts/lxmone_cli.mjs`).
2. Steps to reproduce or a minimal proof of concept.
3. Your Node.js version and client environment.

## Response Timeline

- **Acknowledgment:** within 48 hours of receipt.
- **Triage & assessment:** within 5 business days.
- **Remediation & disclosure:** coordinated privately with the reporter until a patched release is published.

## Credential Handling

- Supply API credentials exclusively via the `LXMONE_API_KEY` environment variable rather than hardcoding them in prompts, scripts, or configuration files.
- Rotate any accidentally exposed key immediately in your `lxmone.xyz` account dashboard.
