import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
	LICENSED_PRODUCTS,
	licenseAppliesToProduct,
	mapProductIdToEntitlements,
	isSupportedWeaveActivationProductId,
	resolveEffectiveLicenseState,
} from "./license-state";
import type { LicenseInfo } from "../types/license";

function license(
	overrides: Partial<LicenseInfo> & Pick<LicenseInfo, "entitlements">,
): LicenseInfo {
	return {
		activationCode: "CODE",
		isActivated: true,
		activatedAt: "2026-01-01T00:00:00.000Z",
		deviceFingerprint: "fp",
		expiresAt: "2099-01-01T00:00:00.000Z",
		productVersion: "1.0.0",
		licenseType: "lifetime",
		...overrides,
	};
}

describe("Todo license-state", () => {
	it("accepts all known Weave series product ids", () => {
		assert.equal(isSupportedWeaveActivationProductId("weave"), true);
		assert.equal(
			isSupportedWeaveActivationProductId("weave-epub-reader"),
			true,
		);
		assert.equal(
			isSupportedWeaveActivationProductId("weave-incremental-reading"),
			true,
		);
		assert.equal(isSupportedWeaveActivationProductId("unknown-product"), false);
	});

	it("maps Reader / IR / suite product ids to entitlements", () => {
		assert.deepEqual(mapProductIdToEntitlements("weave-epub-reader"), [
			"epub-premium",
		]);
		assert.deepEqual(
			mapProductIdToEntitlements("weave-incremental-reading"),
			["ir-premium"],
		);
		assert.ok(
			mapProductIdToEntitlements("weave").includes("weave-premium"),
		);
	});

	it("unlocks Todo with any series entitlement", () => {
		assert.equal(
			licenseAppliesToProduct(
				license({ entitlements: ["epub-premium"] }),
				LICENSED_PRODUCTS.TODO,
			),
			true,
		);
		assert.equal(
			licenseAppliesToProduct(
				license({ entitlements: ["ir-premium"] }),
				LICENSED_PRODUCTS.TODO,
			),
			true,
		);
		assert.equal(
			licenseAppliesToProduct(
				license({ entitlements: ["weave-premium"] }),
				LICENSED_PRODUCTS.TODO,
			),
			true,
		);
	});

	it("resolves premium active from Reader-only license for Todo", () => {
		const state = resolveEffectiveLicenseState({
			product: LICENSED_PRODUCTS.TODO,
			localLicenses: [license({ entitlements: ["epub-premium"] })],
		});
		assert.equal(state.isPremiumActive, true);
		assert.deepEqual(state.entitlements, ["epub-premium"]);
	});
});
