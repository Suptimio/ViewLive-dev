// Builds the app around the editor page (that one is built by Vite, vite.config.mjs):
//   src/main.ts, src/preload.ts  -> dist/main.js, dist/preload.js   (Electron, Node)
//   src/shell/                   -> dist/shell/                     (the window's page)
const esbuild = require("esbuild");
const { cpSync, existsSync, mkdirSync, readFileSync } = require("node:fs");
const path = require("node:path");

const production = process.argv.includes("--production");
const watch = process.argv.includes("--watch");

/** @type {import('esbuild').Plugin} */
const esbuildProblemMatcherPlugin = {
	name: "esbuild-problem-matcher",

	setup(build) {
		build.onStart(() => {
			console.log("[watch] build started");
		});
		build.onEnd((result) => {
			result.errors.forEach(({ text, location }) => {
				console.error(`✘ [ERROR] ${text}`);
				console.error(`    ${location.file}:${location.line}:${location.column}:`);
			});
			console.log("[watch] build finished");
		});
	},
};

/**
 * The shell shares the editor page's icons and paper CSS (webview/src), which Vite imports as text
 * ("file.svg?raw", "file.css?inline"); here they are the file's text as well.
 * @type {import('esbuild').Plugin}
 */
const textImportPlugin = {
	name: "text-import",
	setup(build) {
		build.onResolve({ filter: /\?(raw|inline)$/ }, (args) => ({
			path: path.join(args.resolveDir, args.path.replace(/\?(raw|inline)$/, "")),
			namespace: "text",
		}));
		build.onLoad({ filter: /.*/, namespace: "text" }, (args) => ({ contents: readFileSync(args.path, "utf8"), loader: "text" }));
	},
};

const common = {
	bundle: true,
	minify: production,
	sourcemap: !production,
	sourcesContent: false,
	logLevel: "silent",
	plugins: [esbuildProblemMatcherPlugin],
};

async function main() {
	mkdirSync("dist/shell", { recursive: true });
	for (const file of ["index.html", "icon.svg"]) cpSync(`src/shell/${file}`, `dist/shell/${file}`);
	// The window icon (X11, Windows); made from icon.svg by linux/build.sh.
	if (existsSync("build/icon.png")) cpSync("build/icon.png", "dist/shell/icon.png");
	const contexts = await Promise.all([
		esbuild.context({
			...common,
			entryPoints: ["src/main.ts", "src/preload.ts"],
			format: "cjs",
			platform: "node",
			outdir: "dist",
			external: ["electron"],
		}),
		esbuild.context({
			...common,
			entryPoints: ["src/shell/shell.ts"],
			plugins: [esbuildProblemMatcherPlugin, textImportPlugin],
			format: "esm",
			platform: "browser",
			target: "chrome130",
			outdir: "dist/shell",
		}),
	]);
	if (watch) {
		await Promise.all(contexts.map((context) => context.watch()));
	} else {
		await Promise.all(contexts.map((context) => context.rebuild()));
		await Promise.all(contexts.map((context) => context.dispose()));
	}
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
