import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
	FREE_FEATURE_IDS,
	PREMIUM_FEATURES,
	TODO_PREMIUM_FEATURE_ORDER,
} from "../todo-premium-features";

describe("Todo premium feature catalog", () => {
	it("keeps the free daily loop ids separate from premium ids", () => {
		assert.equal(FREE_FEATURE_IDS.has("my-day"), true);
		assert.equal(FREE_FEATURE_IDS.has(PREMIUM_FEATURES.STATS_VIEW), false);
		assert.equal(
			TODO_PREMIUM_FEATURE_ORDER.includes(PREMIUM_FEATURES.STATS_VIEW),
			true,
		);
	});

	it("lists all gated premium feature ids", () => {
		const ids = Object.values(PREMIUM_FEATURES);
		assert.equal(ids.length, 10);
		assert.deepEqual(
			[...TODO_PREMIUM_FEATURE_ORDER].sort(),
			[...ids].sort(),
		);
	});
});
