# QAXALE — Security Policy & Responsible Disclosure

*Last Updated: 2026*  
*Maintained by ORONID TECH Security Team*

---

## 1. Security Architecture Principles

QAXALE enforces rigorous security and privacy guardrails across all client and backend operations:

1. **Zero Client-Side Secrets:** API keys (Gemini, Google Cloud, external webhooks) are strictly confined to server-side environments and proxy routes. No production secrets are bundled in the client distribution.
2. **Deterministic Multi-User Isolation:** Every conversation, memory record, and autonomous mission is partitioned by cryptographic `userId` validation in Firestore Security Rules (`firestore.rules`).
3. **No Unsanitized LLM Forwarding:** Multi-turn conversation histories sent to Gemini undergo role sanitation (`sanitizeHistory`) and prompt-injection filtering.
4. **Resilient Rate Limiting & Failover:** Outbound API calls feature automatic cooldown timers and exponential backoffs to mitigate denial-of-service risks.

---

## 2. Reporting a Vulnerability

If you discover a security vulnerability or privacy flaw within the QAXALE codebase or hosted platform, we ask that you report it responsibly.

### How to Report:
- **Email:** `amoozaraya@gmail.com`
- **Subject Line:** `[SECURITY] QAXALE Vulnerability Report - <Brief Title>`

### What to Include in Your Report:
- Detailed description of the vulnerability.
- Steps to reproduce the issue (proof-of-concept script, request payload, or video recording).
- The affected component, file, or endpoint.
- Potential impact assessment.

---

## 3. Vulnerability Response Timeline

Our security team is committed to the following response targets:

| Stage | Target Timeline | Action |
| :--- | :--- | :--- |
| **Initial Acknowledgment** | Within **48 hours** | We confirm receipt and assign a triage engineer. |
| **Triage & Reproduction** | Within **5 business days** | We evaluate severity and determine mitigation strategy. |
| **Fix Deployment** | Within **14 business days** | We patch the defect, verify regression suites, and release the update. |
| **Public Disclosure** | Coordinated | Disclosure coordinated only after the patch is live. |

---

## 4. Scope

### In-Scope:
- Authentication & session authorization bypasses.
- Cross-tenant data leaks (accessing another user's conversations or memories).
- Server-side remote code execution or injection vulnerabilities.
- Secret or private credential exposure.
- Logic errors that compromise responsible gambling safety guardrails.

### Out-of-Scope:
- Denial of Service attacks requiring volumetric network floods.
- Social engineering against QAXALE developers or users.
- Issues related to out-of-date browser versions lacking modern WebCrypto support.
