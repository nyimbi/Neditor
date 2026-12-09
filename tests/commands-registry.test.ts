import { test } from "node:test";
import { throws, strictEqual, deepStrictEqual } from "node:assert";
import { listCommands, registerCommand, runCommand, type Command, type CommandContext } from "../src/lib/commands/registry.js";

const context: CommandContext = { docId: "doc-1", hasSelection: false, workspaceOpen: false };

function command(overrides: Partial<Command> = {}): Command {
  return {
    id: "file.save",
    title: "Save",
    category: "File",
    keywords: ["write"],
    enabled: () => true,
    run: () => undefined,
    ...overrides,
  };
}

test("a duplicate id throws", () => {
  const unregister = registerCommand(command());
  throws(() => registerCommand(command()), /already registered/);
  unregister();
});

test("Mod-Shift-a and Shift-Mod-A collide", () => {
  const unregister = registerCommand(command({ id: "edit.first", keys: "Mod-Shift-a" }));
  throws(() => registerCommand(command({ id: "edit.second", keys: "Shift-Mod-A" })), /already bound/);
  unregister();
  const unregisterSecond = registerCommand(command({ id: "edit.second", keys: "Shift-Mod-A" }));
  unregisterSecond();
});

test("a disabled command does not run", async () => {
  let ran = false;
  const unregister = registerCommand(command({ enabled: () => false, run: () => { ran = true; } }));
  strictEqual(await runCommand("file.save", context), false);
  strictEqual(ran, false);
  unregister();
});

test("an unknown command does not run", async () => {
  strictEqual(await runCommand("file.missing", context), false);
});

test("an enabled command runs and reports true", async () => {
  const seen: CommandContext[] = [];
  const unregister = registerCommand(command({ run: (ctx) => { seen.push(ctx); } }));
  strictEqual(await runCommand("file.save", context), true);
  deepStrictEqual(seen, [context]);
  unregister();
});

test("commands list sorted by category then title", () => {
  const unregisters = [
    registerCommand(command({ id: "view.zoom", title: "Zoom", category: "View" })),
    registerCommand(command({ id: "file.open", title: "Open", category: "File" })),
    registerCommand(command({ id: "file.copy", title: "Copy", category: "File" })),
  ];
  deepStrictEqual(
    listCommands().map((entry) => `${entry.category}/${entry.title}`),
    ["File/Copy", "File/Open", "View/Zoom"],
  );
  for (const unregister of unregisters) unregister();
});
