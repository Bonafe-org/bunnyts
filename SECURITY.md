# Security Policy

BunnyTS is designed to be **secure by default**, with production security headers, strict JSON nesting depth and body limits, prototype-pollution guards, symlink-sandboxed static serving, and automated checks via `bunny security --check`.

## Supported Versions

Security fixes are released on the latest minor version of BunnyTS and published to the component registry (`bunny update`) and npm (`@bunnyts/cli`).

| Version | Supported |
| ------- | --------- |
| 1.5.x   | Yes       |
| < 1.5   | No        |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues.

Instead, report them privately through GitHub Private Vulnerability Reporting: [open a security advisory](https://github.com/Bonafe-org/bunnyts/security/advisories/new).

If the issue is in code BunnyTS shares with upstream [Hyper](https://github.com/pontusab/hyper), say so in the report so the fix can be coordinated with that project.

Include as much detail as possible to help reproduce and assess the issue:

- Affected component or package (e.g. `@bunnyts/core`, `@bunnyts/auth-jwt`, `@bunnyts/static`)
- BunnyTS and Bun versions
- Minimal reproduction steps or proof-of-concept
- Potential impact and any suggested mitigation

### Response Timeline

- **Acknowledgement:** within 48 hours
- **Triage & fix plan:** within 5 business days
- **Coordinated disclosure:** once a patch is released to the registry and npm, we will publish a GitHub Security Advisory and credit the reporter (unless you prefer to remain anonymous).
