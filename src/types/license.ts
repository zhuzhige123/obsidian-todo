/**
 * Weave Todo license types.
 * Shared series activation codes unlock Todo — no standalone todo product SKU.
 */

export type LicensedProduct =
	| "weave"
	| "weave-epub-reader"
	| "weave-incremental-reading"
	| "weave-exam"
	| "todo";

export type LicenseEntitlement = "weave-premium" | "epub-premium" | "ir-premium";

export type LicenseSource = "local" | "inherited";

/**
 * Sponsor display preference:
 * - named / anonymous: explicit public-ack choice
 * - deferred: local-only skip so the prompt does not reappear every launch
 */
export type SponsorDisplayPreference = "named" | "anonymous" | "deferred";

export interface SponsorProfileSyncInfo {
	status: "pending" | "synced" | "failed";
	syncedAt?: string;
	errorMessage?: string;
}

export interface CloudSyncInfo {
	status: "pending" | "synced" | "failed";
	syncedAt: string;
	lastValidatedAt: string;
	/** Server-signed short-lived offline lease (`data.sig`). */
	offlineLease?: string;
	needsOnlineReconcile?: boolean;
	deviceId?: string;
	devicesUsed?: number;
	devicesMax?: number;
	errorMessage?: string;
}

export interface LicenseInfo {
	activationCode: string;
	isActivated: boolean;
	activatedAt: string;
	deviceFingerprint: string;
	expiresAt: string;
	productVersion: string;
	licenseType: "lifetime" | "subscription";
	fingerprintVersion?: number;
	boundEmail?: string;
	sponsorNickname?: string;
	sponsorDisplayPreference?: SponsorDisplayPreference;
	sponsorProfileSync?: SponsorProfileSyncInfo;
	cloudSync?: CloudSyncInfo;
	userId?: string;
	maxDevices?: number;
	features?: string[];
	entitlements?: LicenseEntitlement[];
	issuedProductId?: string;
	source?: LicenseSource;
	sourcePluginId?: string;
	metadata?: Record<string, unknown>;
}

export interface ActivationCodeData {
	userId: string;
	email?: string;
	productId: string;
	licenseType: "lifetime" | "subscription";
	expiresAt: string;
	maxDevices: number;
	features: string[];
	entitlements?: LicenseEntitlement[];
	issuedAt: string;
	metadata?: Record<string, unknown>;
}

export interface LicenseStore {
	localLicenses: LicenseInfo[];
	updatedAt?: string;
	/** Set when the user explicitly clears local activation. */
	localLicensesClearedAt?: string;
}

export interface EffectiveLicenseState {
	product: LicensedProduct;
	localLicenses: LicenseInfo[];
	inheritedLicenses: LicenseInfo[];
	activeLicenses: LicenseInfo[];
	entitlements: LicenseEntitlement[];
	primaryLicense: LicenseInfo | null;
	isPremiumActive: boolean;
}

export type ActivationSuccessPayload = Pick<
	LicenseInfo,
	"boundEmail" | "activationCode" | "sponsorNickname"
>;

export const DEFAULT_LICENSE_INFO: LicenseInfo = {
	activationCode: "",
	isActivated: false,
	activatedAt: "",
	deviceFingerprint: "",
	expiresAt: "",
	productVersion: "",
	licenseType: "lifetime",
	entitlements: [],
	source: "local",
};

export const DEFAULT_LICENSE_STORE: LicenseStore = {
	localLicenses: [],
};
