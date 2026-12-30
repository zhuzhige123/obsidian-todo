import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { TodoPluginData } from "../types";
import { toLocalDateKey } from "../utils/dates";
import { MyDayStore } from "./my-day-store";

function data(today: string, ids: string[] = []): TodoPluginData {
	return {
		settings: {} as TodoPluginData["settings"],
		myDayDate: today,
		myDayIds: [...ids],
		lastTab: "suggest",
	};
}

describe("MyDayStore", () => {
	it("ensureToday clears ids and reports change on day roll", () => {
		const today = toLocalDateKey();
		const payload = data(today, ["a", "b"]);
		const store = new MyDayStore(payload);
		assert.equal(store.ensureToday(today), false);
		assert.deepEqual(payload.myDayIds, ["a", "b"]);
		assert.equal(store.ensureToday("2099-06-01"), true);
		assert.equal(payload.myDayDate, "2099-06-01");
		assert.deepEqual(payload.myDayIds, []);
	});

	it("pruneMissing drops missing ids and reports change", () => {
		const today = toLocalDateKey();
		const payload = data(today, ["keep", "gone"]);
		const store = new MyDayStore(payload);
		assert.equal(store.pruneMissing(new Set(["keep"]), today), true);
		assert.deepEqual(payload.myDayIds, ["keep"]);
		assert.equal(store.pruneMissing(new Set(["keep"]), today), false);
	});

	it("pruneMissing reports change when day rolls even if list already empty", () => {
		const today = toLocalDateKey();
		const payload = data(today, []);
		const store = new MyDayStore(payload);
		assert.equal(store.pruneMissing(new Set(), "2099-06-02"), true);
		assert.equal(payload.myDayDate, "2099-06-02");
		assert.deepEqual(payload.myDayIds, []);
	});

	it("remapIds rewrites membership and dedupes", () => {
		const today = toLocalDateKey();
		const payload = data(today, ["old", "keep"]);
		const store = new MyDayStore(payload);
		const remaps = new Map([
			["old", "new"],
			["keep", "new"],
		]);
		assert.equal(store.remapIds(remaps), true);
		assert.deepEqual(payload.myDayIds, ["new"]);
	});
});
