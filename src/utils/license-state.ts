import {
	DEFAULT_LICENSE_INFO,
	DEFAULT_LICENSE_STORE,
	type ActivationCodeData,
	type EffectiveLicenseState,
	type LicenseEntitlement,
	type LicenseInfo,
	type LicenseStore,
	type LicensedProduct,
	type LicenseSource,
} from "../types/license";
import {
	normalizeSponsorDisplayPreference,
	normalizeSponsorNickname,
} from "./sponsor-nickname";

export const LICENSED_PRODUCTS = {
	WEAVE: "weave",
	EPUB: "weave-epub-reader",
	IR: "weave-incremental-reading",
	EXAM: "weave-exam",
	TODO: "todo",
} as const satisfies Record<string, LicensedProduct>;

export const LICENSE_ENTITLEMENTS = {
	WEAVE_PREMIUM: "weave-premium",
	EPUB_PREMIUM: "epub-premium",
	IR_PREMIUM: "ir-premium",
} as const satisfies Record<string, LicenseEntitlement>;

/** Suite / Review product ids (including pre-rename Tuanki codes). */
const LEGACY_WEAVE_PRODUCT_IDS = new Set<string>([
	"weave",
	"weave-obsidian-plugin",
	"tuanki-obsidian-plugin",
	"tuweave-main-plugin",
]);

const EPUB_PRODUCT_IDS = new Set<string>([LICENSED_PRODUCTS.EPUB]);
const IR_PRODUCT_IDS = new Set<string>([LICENSED_PRODUCTS.IR]);
const EXAM_PRODUCT_IDS = new Set<string>([LICENSED_PRODUCTS.EXAM]);

/** Any known Weave-series activation product id Todo will accept when pasted. */
const SUPPORTED_ACTIVATION_PRODUCT_IDS = new Set<string>([
	...LEGACY_WEAVE_PRODUCT_IDS,
	...EPUB_PRODUCT_IDS,
	...IR_PRODUCT_IDS,
	...EXAM_PRODUCT_IDS,
]);

function normalizeProductId(productId: string | undefined): string {
	return String(productId || "").trim().toLowerCase();
}

export function isLegacyWeaveProductId(productId: string | undefined): boolean {
	return LEGACY_WEAVE_PRODUCT_IDS.has(normalizeProductId(productId));
}

export function isSupportedWeaveActivationProductId(
	productId: string | undefined,
): boolean {
	return SUPPORTED_ACTIVATION_PRODUCT_IDS.has(normalizeProductId(productId));
}

function dedupeStrings(values: Array<string | null | undefined>): string[] {
	const seen = new Set<string>();
	const result: string[] = [];
	for (const value of values) {
		const normalized = typeof value === "string" ? value.trim() : "";
		if (!normalized || seen.has(normalized)) {
			continue;
		}
		seen.add(normalized);
		result.push(normalized);
	}
	return result;
}

export function normalizeEntitlements(
	values: Array<string | null | undefined>,
): LicenseEntitlement[] {
	const deduped = dedupeStrings(values);
	return deduped.filter(
		(value): value is LicenseEntitlement =>
			value === LICENSE_ENTITLEMENTS.WEAVE_PREMIUM ||
			value === LICENSE_ENTITLEMENTS.EPUB_PREMIUM ||
			value === LICENSE_ENTITLEMENTS.IR_PREMIUM,
	);
}

export function parseActivationCodePayloadUnsafe(
	activationCode: string,
): ActivationCodeData | null {
	const normalized = String(activationCode || "").replace(/\s+/g, "").trim();
	const parts = normalized.split(".");
	if (parts.length !== 2) {
		return null;
	}

	try {
		const data = JSON.parse(atob(parts[0])) as ActivationCodeData;
		if (!data || typeof data !== "object") {
			return null;
		}
		return data;
	} catch {
		return null;
	}
}

export function enrichLicenseFromActivationCode(license: LicenseInfo): LicenseInfo {
	if (!license.activationCode) {
		return license;
	}

	const payload = parseActivationCodePayloadUnsafe(license.activationCode);
	if (!payload) {
		return license;
	}

	const entitlements = normalizeEntitlements([
		...(license.entitlements ?? []),
		...mapActivationDataToEntitlements(payload),
	]);

	return {
		...license,
		entitlements,
		issuedProductId: license.issuedProductId || payload.productId,
		expiresAt: license.expiresAt || payload.expiresAt,
		userId: license.userId || payload.userId,
		licenseType:
			license.licenseType === "subscription" || license.licenseType === "lifetime"
				? license.licenseType
				: payload.licenseType === "subscription"
					? "subscription"
					: "lifetime",
		maxDevices: license.maxDevices ?? payload.maxDevices,
		features:
			license.features ??
			(Array.isArray(payload.features) ? dedupeStrings(payload.features) : undefined),
	};
}

export function mapProductIdToEntitlements(
	productId: string | undefined,
): LicenseEntitlement[] {
	const normalized = normalizeProductId(productId);
	if (!normalized) {
		return [];
	}

	if (isLegacyWeaveProductId(normalized) || EXAM_PRODUCT_IDS.has(normalized)) {
		return [
			LICENSE_ENTITLEMENTS.WEAVE_PREMIUM,
			LICENSE_ENTITLEMENTS.EPUB_PREMIUM,
			LICENSE_ENTITLEMENTS.IR_PREMIUM,
		];
	}

	if (EPUB_PRODUCT_IDS.has(normalized)) {
		return [LICENSE_ENTITLEMENTS.EPUB_PREMIUM];
	}

	if (IR_PRODUCT_IDS.has(normalized)) {
		return [LICENSE_ENTITLEMENTS.IR_PREMIUM];
	}

	return [];
}

export function mapActivationDataToEntitlements(
	data: ActivationCodeData,
): LicenseEntitlement[] {
	return normalizeEntitlements([
		...(Array.isArray(data.entitlements) ? data.entitlements : []),
		...(Array.isArray(data.features) ? data.features : []),
		...mapProductIdToEntitlements(data.productId),
	]);
}

export function normalizeLicenseInfo(
	value: Partial<LicenseInfo> | null | undefined,
	options?: {
		source?: LicenseSource;
		sourcePluginId?: string;
	},
): LicenseInfo {
	const raw = value ?? {};
	const activationCode =
		typeof raw.activationCode === "string" ? raw.activationCode.trim() : "";
	const source = options?.source ?? raw.source ?? "local";
	const sourcePluginId = options?.sourcePluginId ?? raw.sourcePluginId;
	const entitlements = normalizeEntitlements([
		...(Array.isArray(raw.entitlements) ? raw.entitlements : []),
		...(Array.isArray(raw.features) ? raw.features : []),
		...mapProductIdToEntitlements(raw.issuedProductId),
	]);

	const enriched = enrichLicenseFromActivationCode({
		...DEFAULT_LICENSE_INFO,
		...raw,
		activationCode,
		isActivated: Boolean(raw.isActivated && activationCode),
		activatedAt: typeof raw.activatedAt === "string" ? raw.activatedAt : "",
		deviceFingerprint:
			typeof raw.deviceFingerprint === "string" ? raw.deviceFingerprint : "",
		expiresAt: typeof raw.expiresAt === "string" ? raw.expiresAt : "",
		productVersion:
			typeof raw.productVersion === "string" ? raw.productVersion : "",
		licenseType: raw.licenseType === "subscription" ? "subscription" : "lifetime",
		boundEmail: typeof raw.boundEmail === "string" ? raw.boundEmail : undefined,
		sponsorNickname: (() => {
			const nickname = normalizeSponsorNickname(raw.sponsorNickname);
			return nickname || undefined;
		})(),
		sponsorDisplayPreference: (() => {
			const fromField = normalizeSponsorDisplayPreference(
				raw.sponsorDisplayPreference,
			);
			if (fromField) {
				return fromField;
			}
			return normalizeSponsorNickname(raw.sponsorNickname) ? "named" : undefined;
		})(),
		sponsorProfileSync:
			raw.sponsorProfileSync && typeof raw.sponsorProfileSync === "object"
				? raw.sponsorProfileSync
				: undefined,
		cloudSync: raw.cloudSync,
		fingerprintVersion:
			typeof raw.fingerprintVersion === "number"
				? raw.fingerprintVersion
				: undefined,
		userId: typeof raw.userId === "string" ? raw.userId : undefined,
		maxDevices: typeof raw.maxDevices === "number" ? raw.maxDevices : undefined,
		features: Array.isArray(raw.features)
			? dedupeStrings(raw.features)
			: undefined,
		entitlements,
		issuedProductId:
			typeof raw.issuedProductId === "string" ? raw.issuedProductId : undefined,
		source,
		sourcePluginId:
			typeof sourcePluginId === "string" ? sourcePluginId : undefined,
		metadata:
			raw.metadata && typeof raw.metadata === "object" ? raw.metadata : undefined,
	});

	return enriched;
}

export function normalizeLicenseStore(
	legacyLicense?: Partial<LicenseInfo> | null,
	store?: Partial<LicenseStore> | null,
): LicenseStore {
	const localFromStore = Array.isArray(store?.localLicenses)
		? store.localLicenses.map((license) => normalizeLicenseInfo(license))
		: [];
	const localLicenses =
		localFromStore.length > 0
			? localFromStore
			: legacyLicense?.activationCode
				? [normalizeLicenseInfo(legacyLicense)]
				: [];

	return {
		...DEFAULT_LICENSE_STORE,
		localLicenses,
		updatedAt:
			typeof store?.updatedAt === "string" ? store.updatedAt : undefined,
		localLicensesClearedAt:
			typeof store?.localLicensesClearedAt === "string"
				? store.localLicensesClearedAt
				: undefined,
	};
}

export function dedupeLicenses(licenses: LicenseInfo[]): LicenseInfo[] {
	const seen = new Set<string>();
	const result: LicenseInfo[] = [];
	for (const license of licenses.map((item) => normalizeLicenseInfo(item))) {
		const code = String(license.activationCode || "").trim();
		if (!code || seen.has(code)) {
			continue;
		}
		seen.add(code);
		result.push(license);
	}
	return result;
}

export function getPrimaryLicense(licenses: LicenseInfo[]): LicenseInfo | null {
	const activated = licenses.find(
		(license) => license.isActivated && license.activationCode,
	);
	if (activated) {
		return activated;
	}
	return licenses.find((license) => license.activationCode) ?? null;
}

export function getLegacyPrimaryLicense(licenses: LicenseInfo[]): LicenseInfo {
	return getPrimaryLicense(licenses) ?? DEFAULT_LICENSE_INFO;
}

export function cloneLicenseAsInherited(
	license: LicenseInfo,
	sourcePluginId: string,
): LicenseInfo {
	return normalizeLicenseInfo(license, {
		source: "inherited",
		sourcePluginId,
	});
}

export function licenseHasEntitlement(
	license: LicenseInfo | null | undefined,
	entitlement: LicenseEntitlement,
): boolean {
	return Boolean(license?.entitlements?.includes(entitlement));
}

/**
 * Todo accepts any Weave-series entitlement (suite / Reader / IR).
 * Sibling product rules kept for inheritance filtering helpers.
 */
export function licenseAppliesToProduct(
	license: LicenseInfo | null | undefined,
	product: LicensedProduct,
): boolean {
	if (!license?.activationCode || !license.isActivated) {
		return false;
	}

	const hasSuite = licenseHasEntitlement(
		license,
		LICENSE_ENTITLEMENTS.WEAVE_PREMIUM,
	);
	const hasEpub = licenseHasEntitlement(
		license,
		LICENSE_ENTITLEMENTS.EPUB_PREMIUM,
	);
	const hasIr = licenseHasEntitlement(license, LICENSE_ENTITLEMENTS.IR_PREMIUM);

	if (product === LICENSED_PRODUCTS.TODO) {
		return hasSuite || hasEpub || hasIr;
	}

	if (product === LICENSED_PRODUCTS.WEAVE || product === LICENSED_PRODUCTS.EXAM) {
		return hasSuite;
	}

	if (product === LICENSED_PRODUCTS.EPUB) {
		return hasEpub || hasSuite;
	}

	if (product === LICENSED_PRODUCTS.IR) {
		return hasIr || hasSuite;
	}

	return hasSuite;
}

export function resolveEffectiveLicenseState(input: {
	product: LicensedProduct;
	localLicenses?: LicenseInfo[];
	inheritedLicenses?: LicenseInfo[];
}): EffectiveLicenseState {
	const localLicenses = dedupeLicenses(input.localLicenses ?? []);
	const inheritedLicenses = dedupeLicenses(input.inheritedLicenses ?? []);
	const activeLicenses = [...localLicenses, ...inheritedLicenses].filter(
		(license) => licenseAppliesToProduct(license, input.product),
	);
	const entitlements = normalizeEntitlements(
		activeLicenses.flatMap((license) => license.entitlements ?? []),
	);

	return {
		product: input.product,
		localLicenses,
		inheritedLicenses,
		activeLicenses,
		entitlements,
		primaryLicense: getPrimaryLicense(activeLicenses),
		isPremiumActive: activeLicenses.length > 0,
	};
}

export function getProductFromPluginId(
	pluginId: string | undefined,
): LicensedProduct {
	if (pluginId === LICENSED_PRODUCTS.EPUB) {
		return LICENSED_PRODUCTS.EPUB;
	}
	if (pluginId === LICENSED_PRODUCTS.IR) {
		return LICENSED_PRODUCTS.IR;
	}
	if (pluginId === LICENSED_PRODUCTS.EXAM) {
		return LICENSED_PRODUCTS.EXAM;
	}
	if (pluginId === "todo" || pluginId === LICENSED_PRODUCTS.TODO) {
		return LICENSED_PRODUCTS.TODO;
	}
	return LICENSED_PRODUCTS.WEAVE;
}

export { LEGACY_WEAVE_PRODUCT_IDS, SUPPORTED_ACTIVATION_PRODUCT_IDS };
