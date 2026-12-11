// Download and verify the Typst sidecar binary and the vendored mitex package.
// See scripts/typst-sidecar.json for pinned versions and SHA-256 hashes.
import {
  chmodSync,
  copyFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "scripts", "typst-sidecar.json"), "utf8"));
const binariesDir = join(root, "src-tauri", "binaries");
const resourceDir = join(root, "src-tauri", "resources");
const args = new Set(process.argv.slice(2));
const extension = process.platform === "win32" ? ".exe" : "";
const targetTriple = process.env.NEDITOR_TYPST_TARGET_TRIPLE || rustTargetTriple();
const asset = manifest.assets[targetTriple];

if (!asset) {
  fail(`No Typst asset is pinned for ${targetTriple}. Add it to scripts/typst-sidecar.json.`);
}

const work = mkdtempSync(join(tmpdir(), "neditor-typst-"));
try {
  const archive = join(work, asset.asset);
  await download(
    `https://github.com/typst/typst/releases/download/v${manifest.version}/${asset.asset}`,
    archive,
  );
  verify(archive, asset.sha256, asset.asset);
  extract(archive, work);
  const binary = findBinary(work, `typst${extension}`);
  mkdirSync(binariesDir, { recursive: true });
  const target = join(binariesDir, `typst-${targetTriple}${extension}`);
  copyFileSync(binary, target);
  chmodSync(target, 0o755);
  const version = spawnSync(target, ["--version"], { encoding: "utf8" });
  if (version.status !== 0) {
    fail(`Typst ${targetTriple} did not run: ${version.stderr || version.stdout}`);
  }
  const size = statSync(target).size;
  console.log(`Prepared typst ${version.stdout.trim()} (${targetTriple}, ${size} bytes).`);

  const mitexDir = join(resourceDir, manifest.mitex.resource);
  if (!existsSync(join(mitexDir, "mitex.wasm"))) {
    const mitexArchive = join(work, `mitex-${manifest.mitex.version}.tar.gz`);
    await download(manifest.mitex.url, mitexArchive);
    verify(mitexArchive, manifest.mitex.sha256, `mitex-${manifest.mitex.version}.tar.gz`);
    const unpacked = join(work, "mitex");
    mkdirSync(unpacked, { recursive: true });
    run("tar", ["-xzf", mitexArchive, "-C", unpacked]);
    mkdirSync(mitexDir, { recursive: true });
    run("cp", ["-R", `${unpacked}/.`, mitexDir]);
    console.log(`Unpacked mitex ${manifest.mitex.version} into ${relative(mitexDir)}.`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

async function download(url, path) {
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok || !response.body) {
    fail(`Download failed (${response.status}) for ${url}`);
  }
  await pipeline(Readable.fromWeb(response.body), createWriteStream(path));
}

function verify(path, expected, name) {
  const actual = createHash("sha256").update(readFileSync(path)).digest("hex");
  if (actual !== expected) {
    fail(`SHA-256 mismatch for ${name}: expected ${expected}, found ${actual}`);
  }
}

function extract(archive, into) {
  if (archive.endsWith(".zip")) {
    if (process.platform === "win32") run("tar", ["-xf", archive, "-C", into]);
    else run("unzip", ["-o", "-q", archive, "-d", into]);
  } else {
    run("tar", ["-xJf", archive, "-C", into]);
  }
}

function findBinary(dir, name) {
  for (const entry of walk(dir)) {
    if (entry.endsWith(`/${name}`) || entry === join(dir, name)) return entry;
  }
  return fail(`No ${name} in the Typst archive.`);
}

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

function rustTargetTriple() {
  const direct = spawnSync("rustc", ["--print", "host-tuple"], { encoding: "utf8" });
  if (direct.status === 0 && direct.stdout.trim()) return direct.stdout.trim();
  const verbose = spawnSync("rustc", ["-vV"], { encoding: "utf8" });
  if (verbose.status !== 0) fail("could not determine Rust host target triple");
  const match = verbose.stdout.match(/^host:\s*(\S+)/m);
  if (!match) fail("rustc -vV did not report a host target triple");
  return match[1];
}

function run(command, commandArgs) {
  const result = spawnSync(command, commandArgs, { cwd: root, stdio: "inherit" });
  if (result.status !== 0) fail(`${command} ${commandArgs.join(" ")} failed with exit code ${result.status}`);
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

function relative(path) {
  return path.startsWith(root) ? path.slice(root.length + 1) : path;
}
