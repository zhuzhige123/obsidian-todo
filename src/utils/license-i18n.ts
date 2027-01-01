/**
 * Minimal i18n bridge used by ported licenseManager / sponsor helpers.
 * Wired from main via bindLicenseI18n once Todo runtime translate is ready.
 */

type TranslateFn = (key: string, vars?: Record<string, string | number>) => string;

let translate: TranslateFn = (key) => key;

const FALLBACKS: Record<string, string> = {
	"about.license.validation.invalidFormat": "激活码格式无效",
	"about.license.validation.signatureFailed": "激活码签名校验失败",
	"about.license.validation.corruptedPayload": "激活码数据已损坏",
	"about.license.validation.wrongProduct": "激活码不适用于 Weave 系列产品",
	"about.license.validation.expired": "激活码已过期",
	"about.license.validation.codeDataInvalid": "激活码数据格式无效",
	"about.license.validation.codeExpiredTimeInvalid": "激活码过期时间无效",
	"about.license.validation.deviceLimit": "已达到设备数量上限",
	"about.license.validation.emailMismatch": "邮箱与激活码绑定邮箱不一致",
	"about.license.validation.networkError": "网络错误，无法完成云端验证",
	"about.license.validation.unknown": "激活失败，请稍后重试",
};

export function bindLicenseI18n(fn: TranslateFn): void {
	translate = fn;
}

export const i18n = {
	t(key: string, vars?: Record<string, string | number>): string {
		const raw = translate(key, vars);
		let text = raw === key ? (FALLBACKS[key] ?? key) : raw;
		if (vars) {
			for (const [name, value] of Object.entries(vars)) {
				text = text.replace(new RegExp(`\\{${name}\\}`, "g"), String(value));
			}
		}
		return text;
	},
	hasTranslation(key: string): boolean {
		const raw = translate(key);
		return raw !== key || Boolean(FALLBACKS[key]);
	},
};
