# T-001: Initialize Package Manifest, TypeScript Config & Repository Layout

- **Status:** `done`
- **Phase:** Phase 0: Foundation
- **Depends On:** None
- **Unblocks:** `T-002`
- **Spec References:**
  - `docket_v1_0_technical_architecture_implementation_specification.md` §2 (Tech Stack & Foundational Dependencies, lines 19–37)
  - §5, §5.1, §5.2 (Repository Layout & Build Configuration, lines 152–234)

## Goal
Scaffold the Node.js `>= 24.0.0` ESM TypeScript project manifest, strict `tsconfig.json`, `.gitignore`, and directory layout for `docket`.

## Files to Create / Modify
- `package.json`
- `tsconfig.json`
- `.gitignore`
- Directory placeholders (via `.gitkeep` or initial structure as needed): `src/gate/`, `src/git/`, `src/github/`, `src/agent/`, `templates/`, `tests/`

## Implementation Requirements
1. **`package.json`** (exact match to Spec §5.1):
   - `"name": "docket"`, `"version": "1.0.0"`, `"type": "module"`
   - `"bin": { "docket": "./dist/cli.js" }`
   - `"files": ["dist", "templates"]`
   - `"engines": { "node": ">=24.0.0" }`
   - `"scripts"`:
     - `"build": "tsdown src/cli.ts --format esm --dts --clean"`
     - `"typecheck": "tsc --noEmit"`
     - `"test": "node --test"`
   - **Production dependencies (4 total, no extras):**
     - `"commander": "^15.1.0"`
     - `"picomatch": "^4.0.2"`
     - `"yaml": "^2.6.0"`
     - `"zod": "^4.6.7"`
   - **Dev dependencies:**
     - `"@types/node": "^24.0.0"`
     - `"@types/picomatch": "^4.0.0"`
     - `"tsdown": "^0.23.0"`
     - `"typescript": "^5.8.2"`
2. **`tsconfig.json`** (exact match to Spec §5.2):
   - `"target": "ES2024"`, `"module": "NodeNext"`, `"moduleResolution": "NodeNext"`
   - `"outDir": "dist"`, `"rootDir": "src"`
   - `"strict": true`, `"noUncheckedIndexedAccess": true`
   - `"esModuleInterop": true`, `"skipLibCheck": true`, `"forceConsistentCasingInFileNames": true`
   - `"include": ["src/**/*"]`
3. **`.gitignore`**:
   - Ignore `node_modules/`, `dist/`, `.docket/`, `*.tsbuildinfo`, `.DS_Store`.

## Acceptance Criteria
- `package.json` contains only the 4 permitted production dependencies and exact scripts/engines.
- `tsconfig.json` enforces `strict: true`, `noUncheckedIndexedAccess: true`, and `NodeNext` module resolution.
- Directory layout matches Spec §5 (`src/gate`, `src/git`, `src/github`, `src/agent`, `templates`, `tests`).

## Verification Steps
```bash
node -v   # Confirm >= 24.0.0
npm install
```
