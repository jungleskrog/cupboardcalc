import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as Ch from "../app/js/chat.js";
import * as L from "../app/js/learn.js";

const map = L.indexMap(L.MAP_FILES.flatMap(f => JSON.parse(readFileSync(`app/map/${f}.json`, "utf8"))));

test("a meal's conversation starts with its reflection reply and keeps order; replies are checked", () => {
  const events = [
    { id: "r", type: "meal.reflection", meal: "m1", reply: "Sticking usually means the pan wasn't hot enough.", map_id: "principle.hot-pan-first", at: "1" },
    { id: "a", type: "chat.msg", thread: "m1", role: "cook", text: "The oil was shimmering though?", at: "2" },
    { id: "b", type: "chat.msg", thread: "m1", role: "ai", text: "Then it was turned too soon.", map_id: "technique.searing", at: "3" },
    { id: "c", type: "chat.msg", thread: "other", role: "cook", text: "x", at: "4" } ];
  const t = Ch.thread(events, new Set(), "m1");
  assert.deepEqual(t.map(m => m.role), ["ai", "cook", "ai"]);
  assert.equal(Ch.checkChat({ reply: " Wait for the crust. ", map_id: "technique.searing" }, map).map_id, "technique.searing");
  assert.equal(Ch.checkChat({ reply: "x", map_id: "nope" }, map).map_id, null);
  assert.equal(Ch.checkChat({ reply: "" }, map), null);
  const text = Ch.chatText({ recipe: null, history: t, stockLines: [], mapList: ["a | b"], stepIndex: 2 });
  assert.match(text, /on step 3/); assert.match(text, /Cook: The oil was shimmering/);
});
