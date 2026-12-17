// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { startApplication } from "./main/application";

startApplication();

/*
 * NOTE: Ok, Same kind of indirection here. Is this actually how you're supposed to organize an
 * electron app? How should this be organized in relation to the actual React code that runs inside
 * of it? For example, we have main.ts here that basically does nothing. But then we open up the
 * main folder and inside of it the entry point is actually application.ts Right? This is all very
 * confusing. Is this standard?
 *
 * And then also we have the same kind of issue where I think it's not clear how it's built from the
 * file structure Still, I think it's optimized for something else...
 */
