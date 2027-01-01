/** User-facing messages that must not echo bound emails. */

export const ACTIVATION_EMAIL_BOUND_USER_MESSAGE =
	"该激活码已被绑定，请输入正确的邮箱";

/**
 * Strip emails / secrets from cloud error strings before showing them.
 */
export function sanitizeCloudLicenseUserMessage(message: string): string {
	const raw = String(message || "").trim();
	if (!raw) {
		return raw;
	}
	return raw
		.replace(
			/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
			"[email]",
		)
		.replace(/\b[A-Fa-f0-9]{32,}\b/g, "[token]");
}
