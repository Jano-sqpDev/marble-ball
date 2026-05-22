# Mobile Good Practices

Rules for Claude Code building mobile apps in React Native + Expo + Supabase. Extracted from real problems encountered while building two production apps (Olimp push-app, Padlement) in 2026. Updated with every new "lesson" learned from a bugfix.

Paste this file into `.claude/rules/mobile-good-practices.md` in your project — Claude Code will load it automatically and avoid these mistakes.

---

## 1. META — Silent failures are the norm in mobile

In mobile development ~80% of bugs are **silent failures**: typecheck/lint/test all green, bug only visible on the simulator. This is a fundamental difference vs web. The Operator screenshot checklist is mandatory, not optional.

### Rules

- ALWAYS take a screenshot on the iOS simulator (or Android emulator) after any UI change. `npx expo start` + manual verification — typecheck/lint/test are NOT proof that a feature works visually
- ALWAYS test 3 auth flow states: cold start with an active session + cold start without a session + logout → re-login. Race conditions only surface in one of them
- NEVER trust Vitest results for things that depend on native components (`SafeAreaView`, `Switch`, `Modal`, `Picker`, fullscreen Reanimated overlay) — react-native-web and jsdom have different semantics than native iOS/Android
- Bug "I don't see it in tests but I see it on the simulator" = NOT an environment artifact, it's a real bug to fix. Fix the code, not the test

---

## 2. Dependency management — preview/beta deps

NativeWind v5 and many key mobile libs are still preview/beta. Preview versioning does not respect semver — a patch bump can silently break the build.

### Rules

- ALWAYS pin EXACT versions for preview/beta/alpha dependencies. `"nativewind": "5.0.0-preview.2"`, NOT `"^5.0.0-preview.2"` — caret silently upgrades to a newer preview and breaks the build
- ALWAYS add `overrides` in `package.json` for transitive deps that can sneak in through peer dependencies. Example: `"overrides": { "lightningcss": "1.30.1", "tailwindcss": "4.1.18", "@tailwindcss/postcss": "4.1.18" }`
- After `bun install` ALWAYS restart Metro with `--clear`. False negative "Unable to resolve module" on a new dependency = stale cache, costs 15–30 min of debugging. Diagnostic: `ls node_modules/<scope>/<pkg>/package.json` → if it exists, it's cache. Do NOT debug `metro.config.js` or imports before trying `lsof -ti:8081 | xargs kill && bunx expo start --clear`

---

## 3. NativeWind v5 + Tailwind v4 quirks

The NativeWind v5 + Tailwind v4 stack is CSS-first (instead of JS-config-first like v3). Most bugs are silent no-ops — the class is applied but styles never reach the DOM/native view.

### Rules

- ALWAYS configure NativeWind v5 + Tailwind v4 exactly like this: pin EXACT versions, `@import "tailwindcss/..."` in `global.css` instead of legacy `@tailwind base/components/utilities`, `babel.config.js` WITHOUT `nativewind/babel` (only `babel-preset-expo`), transformation via `withNativewind` in `metro.config.js` + `lightningcss`
- ALWAYS define custom tokens in `@theme {}` in `global.css`, NEVER in `tailwind.config.js`. NativeWind v5 reads ONLY `@theme {}` — `theme.extend.*` in the JS config is a legacy v3 bridge and is NOT applied. Result: classes like `py-base`, `text-body-lg`, `rounded-pill`, `gap-xs` are silently discarded (silent no-op)
- ALWAYS use `styled()` from `nativewind` for third-party components that accept `className` (`SafeAreaView` from `react-native-safe-area-context`, `LottieView`, `MapView`, `FlatList` from another library). Raw `className` on them = silent no-op, the native view drops the unknown prop
- For display sizes (hero, wordmark) use inline `text-[48px] leading-[48px] tracking-tight`, NOT `--text-display-l--line-height` in `@theme {}`. The `--line-height` / `--letter-spacing` suffixes in `@theme {}` are silent no-ops in NativeWind v5 — RN falls back to font-default ~1.2× font-size, a 48px text takes up 600+px of height
- Do NOT use percentage transforms (`-translate-y-1/2`, `-translate-x-1/2`) in className. RN historically requires numeric pixels in transform — silent no-op, the absolute child lands in the top-right instead of being vertically centered. For vertical centering use `top-[Npx]` from Figma
- Override `--font-*` as a single string + `--text-*--line-height` as pixel values in `global.css`. Tailwind v4 generates line-height as a unitless multiplier (1.333), RN treats this as 1.333 PIXELS → text clipped to invisibility. Do NOT remove overrides during refactoring even if they look redundant
- First diagnostic test when "styling doesn't work" in RN: replace `<Text className="...">` with inline `<Text style={{ fontFamily, fontSize, lineHeight, color }}>` with concrete values. Inline works → bug in the pipeline (NativeWind/CSS-to-RN-style). Inline doesn't work → bug in the component/font

---

## 4. Async race conditions in RN

Auth + multi-source data + shared setState is a classic mobile trap. An `isMounted` flag is not enough — `INITIAL_SESSION` from the auth SDK fires synchronously during subscription.

### Rules

- Multi-source async + shared setState ALWAYS requires a `generation counter` via `useRef`. `const latestGenerationRef = useRef(0)` + at the start of every callback `const generation = ++latestGenerationRef.current` + after every `await` guard `if (!isMounted || generation !== latestGenerationRef.current) return;`
- Auth bootstrap (`getSession()`) + `onAuthStateChange()` callback MUST use a generation counter — without it, a cold start with an active session flickers `loading → authenticated → unauthenticated → authenticated`, the Welcome screen flashes, and E2E tests become non-deterministic
- Snapshot local values BEFORE an async mutation that clears the store. When `await submit()` resets state in Zustand/Redux and the next screen (summary, confirmation) needs those values — make a local copy of the variable before `await`, then inject it into `setState`
- Mutually exclusive operations (load preview, reconnect, parallel preview loaders) ALWAYS block the next one until the previous has finished or failed. Without this, race conditions silently corrupt the UI

---

## 5. React Context patterns

The Context default value is a common trap — a full object as default is indistinguishable from a legitimate state from a Provider.

### Rules

- ALWAYS use sentinel `null` as the default value in `createContext`. `createContext<T | null>(null)` + the hook does `if (state === null) throw new Error('useXxx must be used within Provider');`. A full object as default = non-deterministic guard, false positive "must be used within Provider" errors even when the consumer IS in the tree
- ALWAYS write user-scoped dependencies as `[user?.id]` (or `[userId]` after destructuring), NEVER `[user]` or `[session]` or `[session?.user]`. Supabase emits `TOKEN_REFRESHED` every ~1h → new user object → re-fetch of profile/list/data despite unchanged id. `Object.is` on a primitive `string | undefined` is stable between emissions

---

## 6. Supabase

The Supabase backend has 4 specific traps: migrations, auth bootstrap, storage upload, user-scoped hooks.

### Rules

- SQL migrations MUST be idempotent. Every `create trigger` preceded by `drop trigger if exists <name> on <schema>.<table>;`. `create or replace function` instead of `create function`. RLS policies: `drop policy if exists` + `create policy`. Re-applying a migration on both a clean and existing database must pass without error. Test: `grep -B 1 "create trigger" supabase/migrations/*.sql | grep -q "drop trigger if exists"`
- After `await signInWithEmail` NEVER call `router.replace` inline. `SessionProvider` flips state asynchronously via `onAuthStateChange` — the protected route guard sees `userId === undefined` and redirects back to auth (flickering). Pattern: intent flag in `useRef` + `useEffect` reacting to `session.status === 'authenticated'` calls `router.replace`. `SessionProvider` is the single source of truth for session state
- Binary upload to Supabase Storage from RN — ALWAYS use `Uint8Array`, NEVER `Blob` from `fetch().blob()`. supabase-js does not serialize Blob in RN, resulting in a 0-byte file + status 200 (silent failure). Fetch as base64 (`expo-file-system` `readAsStringAsync` or `manipulateAsync` with `base64: true`), decode via `atob` to `Uint8Array`. After upload verify `(metadata->>'size')::bigint > 0` in `storage.objects` — mock supabase-js will NOT catch an empty body
- User-scoped hook (`useProfile`, `useHomeTournaments`) when `user → null` ALWAYS reset state to `loading` or `{ status: 'idle', data: null }` BEFORE the final setState. Without this, logout has a PII flash — the screen renders the previous user's data (nickname, avatar, list) for 1 frame before routing to Welcome. Tests must cover the `userId: "abc" → null` transition

---

## 7. Expo Router + Navigation

Typed routes and contentStyle are two places where silence replaces an error.

### Rules

- After adding a route group (`app/(auth)/`, `app/(onboarding)/`) or a new file in a segment, ALWAYS manually regenerate router types: `bunx expo customize tsconfig.json`. `.expo/types/router.d.ts` is cached — hot reload does NOT regenerate types automatically. Commit the file to the repo so CI / the next developer doesn't hit a typecheck error `Argument "/(auth)" is not assignable to parameter Href`
- Stack `contentStyle.backgroundColor` MUST be consistent throughout the root → child Stack hierarchy. A 3-point brightness difference between brand colors (`COLORS.marble #F5F1E8` vs `DAYLIGHT.cream #F8F2E5`) creates silent bleed-through in the safe area status-bar + home-indicator + slide-from-right transition. Single source of truth: root Stack = brand color, child Stack does not duplicate it unless it's a deliberate decision (modal overlay)
- Color consistency diagnostic: `grep -rn "contentStyle.*backgroundColor" app/` before merging — all Stacks should use the same token

---

## 8. Expo / EAS build & prebuild

The first EAS build has 3 common blockers, each failure costs ~15 min of pipeline time. Native configuration changes require a deliberate prebuild.

### Rules

- Preflight before `eas build --profile development` (DO THIS ONCE after `create-expo-app`): (1) `npx expo install expo-dev-client`, (2) `ios.bundleIdentifier` + `android.package` in `app.json` (convention: `com.<owner>.<app>`), (3) `SENTRY_DISABLE_AUTO_UPLOAD=true` in EAS env vars for all 3 environments if using the `@sentry/react-native/expo` plugin (defer source maps upload to release build with `SENTRY_AUTH_TOKEN` + org slug). Without this the first `--non-interactive` build fails 3× in a row (~45 min wasted)
- Changing the app icon ALWAYS requires `expo prebuild --clean -p ios`. `bun run ios` / `expo run:ios` does a sync-prebuild that applies config plugins but does NOT regenerate the base AppIcon asset catalog (`ios/<App>/Images.xcassets/AppIcon.appiconset/`) — old/empty icon despite a correct `app.config.ts`. Diagnostic after rebuild: screenshot the home screen
- EAS build / TestFlight is fine without `--clean` (fresh prebuild from scratch). The `--clean` flag only applies to local development

---

## 9. Reanimated + RN Image quirks

New Architecture (SDK 55+ Fabric) has a specific bug you won't catch in tests.

### Rules

- In a fullscreen Reanimated overlay with an image ALWAYS use `RNImage` from `react-native` + explicit `width`/`height` from `useWindowDimensions()`, NOT a wrapper (`@/components/rn.Image`) + `StyleSheet.absoluteFillObject`. Fabric + react-native-css wrapper + `Animated.View` parent + absoluteFill on Image = `resizeMode` ignored, Image renders the PNG's native intrinsic dimensions (e.g. 941×1672), overflowing the viewport. Pattern: `<Animated.View style={[absoluteFillObject, { alignItems: 'center', justifyContent: 'center' }]}><RNImage style={{ width, height }} resizeMode="contain" /></Animated.View>` (container flexbox centering as a safety net)

---

## 10. Testing (Vitest for RN)

Vitest for RN requires 4 mandatory setup elements. RNTL officially supports only Jest — in Vitest use @testing-library/react.

### Rules

- Vitest config for RN MUST have 4 elements: (1) pin `vitest@3.2.4` EXACT (NOT 4.x — peer dep vite^7), (2) inline asset stub plugin in `vitest.config.ts` returning `export default 1` for `.ttf/.otf/.woff/.png/.jpg/.svg/.webp/.mp3/.mp4` (Vitest has no transformer for RN assets), (3) `resolve.alias` for every native Expo SDK to `__mocks__/[sdk].ts` (Vitest does NOT auto-discover `__mocks__/` like Jest, missing alias = silently loads the real native module), (4) `globalThis.__DEV__ = true` in `vitest.setup.ts` (Metro injects this at runtime, jsdom does not)
- Jest → Vitest migration: `jest.fn`→`vi.fn`, `jest.mock`→`vi.mock`, `require()` in `it()` → `await import()`, no weakening of assertions. Remove `jest`/`jest-expo`/`@types/jest` completely — two runners is chaos
- Testing RN components in Vitest — via `react-native-web` + `@testing-library/react@16.x` (DOM-based), NOT RNTL. Add a custom Vite plugin `reactNativeFlowReplacementPlugin` in `vitest.config.ts` with a `load` hook replacing `react-native/index.js` with `export * from 'react-native-web'` (esbuild cannot parse Flow `import typeof` in RN core). `optimizeDeps.exclude: ['react-native']` + `server.deps.inline: [/react-native/]`. Use `fireEvent.click()` (DOM), not `fireEvent.press()` (RNTL)
- Test behaviour (`getByText`, `getByRole`, callback fired, `data-testid`), NOT className assertions. NativeWind via RNW compiles Tailwind classes to a CSS-in-JS hash (`class="css-view-g5y9jx ..."`) — `expect(el.className).toContain('bg-burgundy')` will always be false. Visual parity of variants/colors → playground (`/dev/components`) + Operator checklist on the simulator

---

## 11. E2E Maestro

Native iOS containers and animated overlays have specific quirks that are undetectable by typecheck/lint/test.

### Rules

- `testID` on native iOS containers (`<Modal>`, wheel-picker `@react-native-picker/picker`) does NOT exist in the a11y tree. Native `<Modal>` from RN does not propagate `testID` to the presentation container level — Maestro only sees the modal's children, not the node itself. `assertVisible`/`tapOn` ALWAYS target a specific child (title, CTA — give them `testID`), not the container. `Picker.Item` is not a separately tappable node — `tapOn` per item is impossible; design the E2E flow around the picker's default value and move value-change verification to the Operator checklist
- The first Maestro action after a cold start with an animated splash overlay ALWAYS wrap in `retry` or `extendedWaitUntil`. `accessibilityElementsHidden` on the overlay hides it from the a11y tree (Maestro) but NOT from the touch layer — Maestro targets the element underneath, but the tap physically hits the overlay while the fade-out animation is still running

---

## 12. Mobile-specific architecture

3 architectural rules that apply to every production app.

### Rules

- Tombstone columns in SQLite < 3.35: SQLite before 3.35.0 does not support `DROP COLUMN`. A refactor that removes a field from the model → LEAVE the old column in the schema with a comment "tombstone — cleanup in a future migration", stop reading/writing it in production code. Zod/domain schemas can still parse it for backwards compatibility. Never generate `DROP COLUMN` in Drizzle migrations for old SQLite — it fails at runtime on devices with older versions, not in tests with better-sqlite3
- TZ-aware day bucketing ALWAYS via `Intl.DateTimeFormat('en-CA', { timeZone })` returning a native `YYYY-MM-DD` in the target TZ (alternative: `sv-SE`). NEVER `toISOString().slice(0,10)` (returns UTC date — fails in TZs with a large offset past local midnight) or concatenating parts from an `en-US` formatter (brittle, locale may reorder the parts). For a full "today range" in TZ: calculate UTC midnight from parts, measure the offset by formatting `Date.UTC(Y,M,D,0,0,0)` back in TZ, subtract the offset
- Trust Figma's directional layout — horizontal in the mockup = horizontal in the implementation. When a mockup shows `[ control | hero | control ]` on one line, do NOT convert it to a vertical stack just because it's "easier" in RN flexbox. The designer optimised the composition for the viewport budget (iPhone 14/15 Pro 844px, iPhone SE 667px). A vertical stack consumes ~80px more height and pushes the footer off the viewport. Pattern for `[control | flex-1 hero | control]`: `flexDirection: row, justifyContent: space-between, alignItems: center` on the container; `flex: 1, textAlign: center` on the hero

---

## 13. RN native API quirks

2 specific native RN quirks that crash the app on startup or break the first interaction.

### Rules

- NEVER load `react-native` via a dynamic import or enumerate its exports. `await import('react-native')` and helpers like `importAll` iterate the entire module namespace, which touches the deprecated `PushNotificationIOS` getter — on New Architecture merely accessing it throws an `Invariant Violation` and crashes the app on startup. ALWAYS use a static named import for specific APIs: `import { Platform } from 'react-native'`. Silent bug — typecheck/test/lint all green, crash only on a physical New Architecture build
- `@gorhom/bottom-sheet` — set the initial state declaratively via the `index` prop, NOT imperatively with `bottomSheetRef.current?.expand()` in `useEffect([])`. Imperative `expand()` right after mount races with layout — the sheet doesn't know its snap points yet, `expand()` is a no-op (no error, no warning). Pattern: `<BottomSheet index={0} ...>`. Reserve the imperative API for state changes triggered by user interaction, when the layout is already stable

---

## Quality gate — pre-build checklist (mobile)

Before `eas build` / `expo prebuild` / deploying to TestFlight/Play Console:

1. Screenshot iOS simulator for all new/changed screens
2. Screenshot Android emulator (if multiplatform) for the same screens
3. All 3 auth flow states tested manually (cold start with session + cold start without + logout → re-login)
4. `bun run typecheck` green
5. `bun run lint` green
6. All Vitest tests green (despite limitations vs native)
7. `npx expo export --platform ios --output-dir /tmp/test` passes without error (tests the bundle pipeline)
8. `npx expo export --platform android` passes (if multiplatform)
9. AppIcon verified via home screen screenshot (after `prebuild --clean` if icon was changed)
10. `grep -rn "any\b" src/` — zero `any` types in new code
