import type { App } from "obsidian";
import { get } from "../../utils/mini-store";
import {
	ensureTodoPremiumFeature,
	isTodoPremiumLicenseActive,
} from "./todo-premium";
import { PREMIUM_FEATURES } from "./todo-premium-features";
import { PremiumFeatureGuard } from "./PremiumFeatureGuard";

export { PREMIUM_FEATURES };

export function isTodoPremiumActive(app: App): boolean {
	return isTodoPremiumLicenseActive(app);
}

export function canUseTodoPremium(
	app: App,
	featureId: string,
): boolean {
	if (isTodoPremiumActive(app)) {
		const guard = PremiumFeatureGuard.getInstance();
		return guard.canUseFeature(featureId);
	}
	return PremiumFeatureGuard.getInstance().canUseFeature(featureId);
}

/** Soft check without opening the gate. */
export function hasTodoPremium(app: App, featureId: string): boolean {
	return canUseTodoPremium(app, featureId);
}

/** Hard gate: opens activate / notice path when locked. */
export function requireTodoPremium(app: App, featureId: string): boolean {
	return ensureTodoPremiumFeature(app, featureId);
}

export function shouldShowTodoPremiumEntry(app: App, featureId: string): boolean {
	const guard = PremiumFeatureGuard.getInstance();
	return guard.shouldShowFeatureEntry(featureId, {
		isPremium: get(guard.isPremiumActive) || isTodoPremiumActive(app),
	});
}
