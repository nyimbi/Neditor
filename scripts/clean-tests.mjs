// Stale compiled tests must not run, or keep passing after their source is gone.
import { rmSync } from "node:fs";

rmSync(".tmp-tests", { recursive: true, force: true });
