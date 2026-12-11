import { test } from "node:test";
import { deepStrictEqual } from "node:assert";
import { rankEntries } from "../src/lib/citations/rank.js";

const entries = [
  { key: "porter1985", title: "Competitive Advantage", author: "Porter, Michael", issued: "1985" },
  { key: "doe2024", title: "Evidence Based Reports", author: "Doe, Jane", issued: "2024" },
  { key: "smith2020", title: "Market Entry", author: "Smith, Ada", issued: "2020" },
];

const keys = (query: string) => rankEntries(query, entries).map((entry) => entry.key);

test("a key prefix beats author, title and year", () => {
  deepStrictEqual(keys("d"), ["doe2024"]);
  const mixed = [
    { key: "alpha", title: "Zeta", author: "Yvonne", issued: "1999" },
    { key: "beta", title: "Alpha study", author: "Xavier", issued: "2001" },
  ];
  deepStrictEqual(
    rankEntries("al", mixed).map((entry) => entry.key),
    ["alpha", "beta"],
  );
});

test("author words beat title words", () => {
  const list = [
    { key: "t1", title: "Porter on strategy", author: "Nobody", issued: "2000" },
    { key: "t2", title: "Other", author: "Porter, Michael", issued: "2000" },
  ];
  deepStrictEqual(
    rankEntries("porter", list).map((entry) => entry.key),
    ["t2", "t1"],
  );
});

test("title words beat the year", () => {
  const list = [
    { key: "t1", title: "Unrelated", author: "Nobody", issued: "2024" },
    { key: "t2", title: "Market view", author: "Nobody", issued: "1999" },
  ];
  deepStrictEqual(
    rankEntries("market", list).map((entry) => entry.key),
    ["t2"],
  );
});

test("ties break by key and an empty query sorts by key", () => {
  const list = [
    { key: "b", title: "Same", author: "A", issued: "2000" },
    { key: "a", title: "Same", author: "A", issued: "2000" },
  ];
  deepStrictEqual(
    rankEntries("same", list).map((entry) => entry.key),
    ["a", "b"],
  );
  deepStrictEqual(
    rankEntries("", list).map((entry) => entry.key),
    ["a", "b"],
  );
});

test("case is ignored and year prefixes match", () => {
  deepStrictEqual(keys("DOE"), ["doe2024"]);
  deepStrictEqual(keys("2020"), ["smith2020"]);
});
