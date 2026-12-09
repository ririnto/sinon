import { defineConfig } from "oxlint";

import profile from "./oxlint.profile.ts";

const { options: _rootOptions, ...nested } = profile;

/**
 * Apply profile rules during repository lint; type awareness is root-only.
 */
export default defineConfig(nested);
