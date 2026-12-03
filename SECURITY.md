# Security policy

Sukrify handles health-related tracking data, so security and privacy reports are taken seriously.

## Supported versions

| Version | Supported |
| --- | --- |
| Latest deployed release (1.x) | ✅ |
| Older releases | ❌ |

Security fixes ship on the latest release only. Self-hosted deployments should follow [DEPLOYMENT.md](docs/DEPLOYMENT.md#10-updating-the-app) to stay current.

## Reporting a vulnerability

Please report privately. Do **not** open a public issue for a security problem.

1. **GitHub private vulnerability reporting** (preferred): open the repository's **Security** tab and choose **Report a vulnerability**.
2. **Email**: [omar@farghaly.dev](mailto:omar@farghaly.dev). Use a clear subject such as `Sukrify security report`.

Include what you can:

- A description of the issue and its impact
- Steps to reproduce, with a proof of concept if possible
- Affected URL, route, or component
- Your environment (browser, OS, commit or version)
- Whether the report involves real user data (never send it; describe it instead)

## What to expect

- **Acknowledgment** within **3 business days**.
- **Initial assessment** within **7 business days**, including severity and a proposed remediation window.
- Coordinated disclosure: we ask that you keep the report private until a fix is released and we agree on a disclosure date. Credit is given on request.
- We will keep you updated when the fix ships.

## Scope

In scope:

- Authentication, sessions, password reset, and account takeover issues
- Authorization flaws, including access to another user's patients, readings, contributors, activity log, or exports
- Exposure of data from private profiles or share links, including email/full-name leaks
- Contributor approval bypasses or reading tampering
- OCR/AI data handling: image retention, prompt leakage, provider key exposure, rate-limit bypass
- Web Push subscription abuse or cross-user notifications
- XSS, CSRF, injection, SSRF, open redirects, and unsafe file handling
- PWA/service worker cache poisoning or stale sensitive data
- Core Web Vitals not relevant; focus on security impact

Out of scope:

- Denial of service, brute force, or volumetric attacks
- Social engineering and phishing
- Physical access to a device, or issues that require a compromised device/browser
- Misconfiguration of a self-hosted deployment (for example a public `ADMIN_EMAILS` value or a debug port)
- Vulnerabilities in third-party providers (OpenRouter, Google Gemini, OpenCode) or upstream dependencies without a Sukrify-specific impact
- Reports from automated scanners without a demonstrated, realistic impact
- Best-practice suggestions without an exploit path

## Rules for researchers

- Use **your own test accounts and test data**. Do not access, modify, or exfiltrate real users' health data.
- Do not disrupt the service for others; no destructive testing.
- Do not store data beyond what is needed to demonstrate the issue.
- Never share, publish, or sell any personal or health information you encounter.
- Report one issue per report where practical; include enough detail to reproduce.
- Comply with local law. If in doubt, contact us first.

## Safe harbor

We will not pursue legal action for good-faith research that follows this policy and avoids privacy harm, service disruption, and data destruction. If a third party brings a claim against you for such research, we will make that clear.

## Privacy

See the [Privacy Policy](https://sukrify.com/privacy) for how the hosted service stores and protects data.
