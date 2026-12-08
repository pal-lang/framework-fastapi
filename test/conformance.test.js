import { frameworkConformance } from "@pal-lang/sdk/testing";
import plugin from "../index.js";

frameworkConformance(plugin, { sources: new URL("../conformance/", import.meta.url), languages: ["python"] });
