// The vendor icon packs (owner sign-off 2026-12-01): the official Azure and Kubernetes icon sets.
//   - the files are kept as their owners publish them (the manifest's hashes, no script, no outside
//     address), and the manifest is what the files say; AWS and Google Cloud are not carried;
//   - each set's terms, credit and trademark notice are recorded (info.mjs, THIRD_PARTY.md, /credits);
//   - search finds them by name and service name, in search_icons and the shape packs;
//   - apply puts an icon on a note as its own photo note, in the icon's proportions, and a plan may
//     name only the served files;
//   - common services map to roles (S3 object storage, Lambda a function, EKS, AKS and GKE a
//     Kubernetes cluster) and to a vendor icon where the vendor's set is carried;
//   - the credits page and the file route exist, and the icon list stays out of the first download.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { VENDOR_ICON_ROWS } from "../web/app/imports/api/common/vendor-icons/manifest.mjs";
import { VENDOR_PACK_IDS, VENDOR_PACK_INFO, VENDOR_SETS_NOT_CARRIED } from "../web/app/imports/api/common/vendor-icons/info.mjs";
import { VENDOR_PACKS, searchVendorIcons, vendorIcon, vendorIconAt, vendorPhoto } from "../web/app/imports/api/common/vendor-icons/index.mjs";
import { VENDOR_SERVICES, roleOfService, serviceForType, vendorIconFor } from "../web/app/imports/api/common/vendor-icons/services.mjs";
import { ROLE_LOOKS, roleOf } from "../web/app/imports/api/common/architecture/roles.mjs";
import { ALL_PACK_IDS, createShapeService, packMatches, shapePlan, vendorIconBox } from "../web/app/server/shapes/shape-service.mjs";
import { makeExecWorld } from "./exec-test-world.mjs";

const appRequire = createRequire(new URL("../web/app/package.json", import.meta.url));
const { applyPlanToJSON } = appRequire("slateboxjs/operations");
const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const FOLDER = { "azure-icons": "web/app/private/vendor-icons/azure/", "kubernetes-icons": "web/app/private/vendor-icons/kubernetes/" };
const ada = { userId: "ada", teamId: null };
// An empty shape library: the packs need none.
const emptyLibrary = { find: () => { const c = { sort: () => c, limit: () => c, toArray: async () => [] }; return c; }, findOne: async () => null, countDocuments: async () => 0 };
const service = () => createShapeService({ shapes: emptyLibrary, newId: () => "x", request: async () => ({}), run: (fn) => fn() });
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = `${dir}/${name}`;
  return statSync(path).isDirectory() ? walk(path) : [path];
});

// ---- the files ----------------------------------------------------------------------------------

test("files: every icon the manifest lists is the file as published (its hash), with no script or outside address", () => {
  assert.deepEqual(Object.keys(VENDOR_ICON_ROWS), ["azure-icons", "kubernetes-icons"]);
  assert.ok(VENDOR_ICON_ROWS["azure-icons"].length >= 600);
  assert.equal(VENDOR_ICON_ROWS["kubernetes-icons"].length, 40);
  for (const [pack, rows] of Object.entries(VENDOR_ICON_ROWS)) {
    const keys = new Set();
    for (const [key, name, file, width, height, , hash] of rows) {
      assert.match(key, /^[a-z0-9-]{1,100}$/, key);
      assert.ok(!keys.has(key), `${pack}/${key} is unique`);
      keys.add(key);
      assert.ok(name && width > 0 && height > 0, key);
      const bytes = readFileSync(new URL(FOLDER[pack] + file, root));
      assert.equal(createHash("sha256").update(bytes).digest("hex").slice(0, 16), hash, `${pack}/${key} unchanged`);
      const svg = bytes.toString("utf8");
      assert.match(svg, /<svg\b/);
      assert.doesNotMatch(svg, /<script|<foreignObject|\son[a-z]+\s*=|javascript:/i, `${pack}/${key} runs nothing`);
      assert.doesNotMatch(svg, /(?:href|src)\s*=\s*["'](?!#)|url\(\s*["']?(?!#)/i, `${pack}/${key} reaches nothing outside itself`);
    }
  }
});

test("files: the manifest is what the files say, and only the carried sets are kept (each in its own folder, with its terms)", () => {
  const out = execFileSync(process.execPath, [fileURLToPath(new URL("scripts/vendor-icon-manifest.mjs", root)), "--check"], { encoding: "utf8" });
  assert.match(out, /matches/);
  assert.deepEqual(readdirSync(new URL("web/app/private/vendor-icons/", root)).sort(), ["azure", "kubernetes"]);
  assert.ok(existsSync(new URL(FOLDER["azure-icons"] + "Microsoft_Terms_of_Use.pdf", root)), "Microsoft's terms kept beside the icons");
  assert.match(read(FOLDER["kubernetes-icons"] + "icons/README.md"), /Apache-2\.0\s+or CC-BY-4\.0/);
  assert.match(read(FOLDER["kubernetes-icons"] + "LICENSE"), /Apache License/);
  const all = walk(fileURLToPath(new URL("web/app/private/vendor-icons", root)));
  // Every file is in a carried set's folder (an Azure icon may name another company's product, as Intune's "Device Security Google" does).
  assert.ok(all.every((p) => /vendor-icons\/(azure|kubernetes)\//.test(p)), "no AWS or Google Cloud set");
});

// ---- the terms ----------------------------------------------------------------------------------

test("terms: each carried set names its owner, license, source, credit and trademark notice; AWS and Google Cloud say why not", () => {
  assert.deepEqual(VENDOR_PACK_IDS, ["azure-icons", "kubernetes-icons"]);
  const [azure, k8s] = VENDOR_PACK_INFO;
  assert.match(azure.terms, /copy, distribute, and display the icons only for the permitted use/);
  assert.ok(azure.rules.some((r) => /crop, flip, rotate/.test(r)));
  assert.match(azure.trademark, /trademarks of the Microsoft group of companies/);
  assert.match(k8s.license, /CC BY 4\.0/);
  assert.match(k8s.credit, /The Kubernetes Authors, CC BY 4\.0/);
  assert.match(k8s.trademark, /registered trademark of The Linux Foundation/);
  for (const p of VENDOR_PACK_INFO) for (const k of ["owner", "license", "licenseUrl", "sourceUrl", "credit", "trademark"]) assert.ok(p[k], `${p.id} ${k}`);
  assert.deepEqual(VENDOR_SETS_NOT_CARRIED.map((s) => s.name), ["AWS Architecture Icons", "Google Cloud icons"]);
  const notice = read("THIRD_PARTY.md");
  for (const want of ["Azure Architecture Icons", "Kubernetes Icons Set", "not under the MIT License", "f293d99252b3638557dd08ccbff9f2529083473d39b373fb2af29a7200351339", "8d2d0bdc728290267aec0467cb5a0a46acba20a9", "Not included (terms do not allow redistribution)", "AWS Architecture Icons", "Google Cloud icons", "Linux Foundation"]) assert.ok(notice.includes(want), want);
  assert.match(read("LICENSING.md"), /vendor-icons/);
});

test("terms: every icon carries its credit and license in its metadata", () => {
  for (const pack of VENDOR_PACKS) {
    const info = VENDOR_PACK_INFO.find((p) => p.id === pack.id);
    for (const e of pack.icons) {
      assert.ok(e.credit.text.startsWith(`${e.name}: `) && e.credit.text.includes(info.credit), e.id);
      assert.equal(e.credit.url, info.sourceUrl);
      assert.equal(e.license, info.license);
      assert.equal(e.kind, "picture");
      assert.equal(e.src, `/sbimages/icons/${pack.id}/${e.key}.svg`);
    }
  }
});

// ---- search -------------------------------------------------------------------------------------

test("search: by name and service words, in the packs, the shape service and search_icons (no Noun Project key needed)", async () => {
  assert.equal(searchVendorIcons("storage accounts")[0].id, "pack:azure-icons/storage-accounts");
  assert.equal(searchVendorIcons("pod", { pack: "kubernetes-icons" })[0].id, "pack:kubernetes-icons/pod");
  assert.equal(searchVendorIcons("cosmos")[0].id, "pack:azure-icons/azure-cosmos-db");
  assert.equal(searchVendorIcons("", { pack: "kubernetes-icons" }).length, 40);
  // A vendor icon named by the words comes before an outline that only mentions them.
  assert.equal(packMatches("function apps", 5)[0].id, "pack:azure-icons/function-apps");
  assert.equal(packMatches("lifeline", 5)[0].id, "pack:sequence/lifeline");
  // S3 has no vendor icon (AWS is not carried): the vendor-neutral object storage answers.
  assert.equal(packMatches("s3", 5)[0].id, "pack:cloud/objectstore");
  const shapes = service();
  assert.deepEqual(ALL_PACK_IDS.slice(-2), ["azure-icons", "kubernetes-icons"]);
  const azure = shapes.packs({ pack: "azure-icons", q: "key vault" }).shapes;
  assert.equal(azure[0].id, "pack:azure-icons/key-vaults");
  assert.equal(azure[0].kind, "picture");
  assert.ok(azure[0].src && azure[0].credit && azure[0].license && !("file" in azure[0]) && !("hash" in azure[0]));
  const found = await shapes.icons.search(ada, { q: "deployment" });
  assert.ok(found.icons.some((i) => i.id === "pack:kubernetes-icons/deployment" && i.kind === "picture"));
});

// ---- apply --------------------------------------------------------------------------------------

test("apply: an icon goes on each note as its own photo note, in the icon's proportions, grouped, the words below", async () => {
  const shapes = service();
  const resolved = await shapes.resolve(ada, "pack:azure-icons/storage-accounts");
  assert.equal(resolved.picture.id, "pack:azure-icons/storage-accounts");
  assert.equal((await shapes.resolve(ada, "Storage Accounts")).picture.id, "pack:azure-icons/storage-accounts", "by its name too");
  const slate = { options: { id: "s" }, nodes: [{ options: { id: "n1", text: "files", xPos: 100, yPos: 200, width: 200, height: 120, textYAlign: "middle" }, relationships: { associations: [] } }] };
  const plan = shapePlan(resolved, ["n1"], { nodes: slate.nodes });
  assert.deepEqual(plan.operations.map((o) => o.kind), ["update_nodes", "add_nodes"]);
  const { slate: after } = applyPlanToJSON(structuredClone(slate), plan, { requireMatches: true });
  const note = after.nodes.find((n) => n.options.id === "n1").options;
  const icon = after.nodes.find((n) => n.options.id !== "n1").options;
  assert.equal(note.textYAlign, "bottom");
  assert.equal(icon.image, "/sbimages/icons/azure-icons/storage-accounts.svg", "the served file, unchanged");
  assert.equal(icon.groupId, note.groupId);
  assert.equal(icon.text, "");
  assert.equal(icon.photo.alt, "Storage Accounts");
  // Its box keeps the icon's proportions (a photo note covers its box: other proportions would crop).
  const e = vendorIcon("azure-icons/storage-accounts");
  assert.ok(Math.abs(icon.width / icon.height - e.aspect) < 0.03);
  assert.ok(icon.xPos >= 100 && icon.xPos + icon.width <= 300 && icon.yPos >= 200, "on its note");
  for (const aspect of [0.9, 1, 1.29]) {
    const box = vendorIconBox({ x: 0, y: 0, width: 60, height: 40 }, aspect);
    assert.ok(Math.abs(box.width / box.height - aspect) < 0.02 && Math.min(box.width, box.height) >= 20, `aspect ${aspect}`);
  }
  assert.deepEqual(vendorPhoto(vendorIcon("kubernetes-icons/pod")), { url: "/sbimages/icons/kubernetes-icons/pod.svg", width: 100, height: 97, alt: "Pod" });
});

test("apply: a plan may name a served icon file as a photo, never another address under it", async (t) => {
  assert.ok(vendorIconAt("/sbimages/icons/azure-icons/storage-accounts.svg"));
  for (const url of ["https://evil.example/sbimages/icons/azure-icons/storage-accounts.svg", "/sbimages/icons/azure-icons/nope.svg", "/sbimages/icons/../x.svg", null]) assert.equal(vendorIconAt(url), null, String(url));
  const world = makeExecWorld();
  t.after(() => world.close());
  world.deps.shapes = service();
  world.deps.loadUser = async (id) => ({ _id: id, orgId: null });
  world.deps.photoAllowed = () => false; // no stored photo in this world
  const principal = await world.principalFor(["slates:read", "slates:write"]);
  const applied = await world.registry.run(principal, "shapes.apply", { shareId: "demo", ids: ["welcome"], shape: "pack:kubernetes-icons/pod" });
  const body = applied.body ?? applied;
  assert.equal(body.ok, true);
  assert.deepEqual(body.shape, { name: "Pod", id: null, pack: "pack:kubernetes-icons/pod" });
  assert.ok(world.slate("demo").nodes.some((n) => n.options.image === "/sbimages/icons/kubernetes-icons/pod.svg"));
  const listed = await world.registry.run(principal, "shapes.list", { pack: "kubernetes-icons", q: "ingress" });
  assert.equal((listed.body ?? listed).shapes[0].id, "pack:kubernetes-icons/ingress");
  const searched = await world.registry.run(principal, "shapes.searchIcons", { q: "storage accounts" });
  assert.equal((searched.body ?? searched).icons[0].id, "pack:azure-icons/storage-accounts");
  // Any other photo address is still refused when the store does not know it.
  const rev = world.slate("demo").revision ?? 0;
  await assert.rejects(world.registry.run(principal, "slates.applyOperations", { shareId: "demo", expectedRevision: rev, plan: { message: "x", operations: [{ kind: "add_nodes", count: 1, photo: { url: "/sbimages/icons/azure-icons/nope.svg", width: 10, height: 10 } }] } }), (e) => e.status === 400);
});

// ---- services and roles -------------------------------------------------------------------------

test("services: S3 is object storage, Lambda a function, EKS, AKS and GKE a Kubernetes cluster, with vendor icons where carried", () => {
  assert.equal(roleOfService("S3"), "objectstore");
  assert.equal(roleOfService("AWS Lambda"), "function");
  assert.equal(roleOfService("Azure Functions"), "function");
  assert.equal(roleOfService("Cloud Storage"), "objectstore");
  for (const name of ["EKS", "AKS", "GKE"]) assert.equal(roleOfService(name), "container", name);
  assert.equal(roleOfService("a toaster"), null);
  for (const s of VENDOR_SERVICES) {
    assert.ok(ROLE_LOOKS[s.role], `${s.name}: ${s.role} is a role`);
    if (s.icon) assert.ok(vendorIcon(s.icon), `${s.name}: ${s.icon} is carried`);
    if (s.provider === "aws" || s.provider === "gcp") assert.ok(!s.icon || s.icon.startsWith("kubernetes-icons/"), `${s.name}: no AWS or Google art`);
  }
  // The Terraform types the scan already reads (roles.mjs) agree with the service rows.
  for (const [type, role] of [["aws_s3_bucket", "objectstore"], ["aws_lambda_function", "function"], ["azurerm_storage_account", "objectstore"], ["azurerm_function_app", "function"], ["azurerm_kubernetes_cluster", "container"], ["google_container_cluster", "container"], ["aws_eks_cluster", "container"], ["azurerm_redis_cache", "cache"], ["azurerm_cosmosdb_account", "database"], ["google_pubsub_topic", "stream"]]) {
    assert.equal(serviceForType(type).role, role, type);
    assert.equal(roleOf({ source: "tf", name: `${type}.x`, kind: "service" }), role, `roles.mjs agrees for ${type}`);
  }
  assert.equal(vendorIconFor({ source: "tf", name: "azurerm_storage_account.files" }, "objectstore"), "azure-icons/storage-accounts");
  assert.equal(vendorIconFor({ source: "tf", name: "azurerm_kubernetes_cluster.main" }, "container"), "azure-icons/kubernetes-services");
  assert.equal(vendorIconFor({ source: "tf", name: "aws_eks_cluster.main" }, "container"), "kubernetes-icons/control-plane");
  assert.equal(vendorIconFor({ source: "tf", name: "aws_s3_bucket.b" }, "objectstore"), null, "AWS: the neutral look");
  assert.equal(vendorIconFor({ source: "k8s", name: "api", workload: "Deployment" }, "service"), "kubernetes-icons/deployment");
  assert.equal(vendorIconFor({ source: "k8s", name: "db", workload: "StatefulSet" }, "database"), null, "a database keeps its role's icon");
  assert.equal(vendorIconFor({ source: "compose", name: "api" }, "service"), null);
});

// ---- the page, the route, the weight ------------------------------------------------------------

test("credits: the page lists every set with its license, source and trademark notice, at /credits, and the file route serves only listed icons", () => {
  const page = read("web/app/imports/ui/pages/Credits.jsx");
  for (const want of ["VENDOR_PACK_INFO", "VENDOR_SETS_NOT_CARRIED", "p.license", "p.sourceUrl", "p.trademark", "p.credit", "THIRD_PARTY.md", "Credits and licenses"]) assert.ok(page.includes(want), want);
  assert.doesNotMatch(page, /defaultProps|\sref="/);
  const routes = read("web/app/imports/ui/SBRoutes.jsx");
  assert.match(routes, /const Credits = lazy\(\(\) => import\('\.\/pages\/Credits'\)\)/);
  assert.match(routes, /<Route path="\/credits" element={<Credits \/>} \/>/);
  const route = read("web/app/server/vendor-icons.js");
  assert.match(route, /app\.get\('\/sbimages\/icons\/:pack\/:file'/);
  assert.match(route, /vendorIcon\(/, "by manifest key, never a path from the request");
  assert.match(route, /'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox"/);
  assert.match(route, /'X-Content-Type-Options': 'nosniff'/);
  assert.match(read("web/app/server/main.js"), /import '\.\/vendor-icons'/);
});

test("weight: the icon list is loaded only on demand; the style bar offers the sets and links the credits", () => {
  const bar = read("web/app/imports/ui/components/stylebar/NoteBar.jsx");
  assert.match(bar, /import\('\.\.\/\.\.\/\.\.\/api\/common\/vendor-icons\/index\.mjs'\)/);
  assert.doesNotMatch(bar, /^import [^\n]*vendor-icons\/(index|manifest)/m);
  assert.match(bar, /VENDOR_PACK_INFO/);
  assert.match(bar, /onPicture=\{packPicture\}/);
  assert.match(bar, /href="\/credits"/);
  for (const file of ["web/app/imports/api/common/shape-packs.mjs", "web/app/imports/api/common/vendor-icons/info.mjs"]) assert.doesNotMatch(read(file), /vendor-icons\/(index|manifest)|manifest\.mjs/, file);
  assert.ok(readFileSync(new URL("web/app/imports/api/common/vendor-icons/info.mjs", root)).length < 9000, "the eager part stays small");
  // No client file imports the list statically.
  const ui = walk(fileURLToPath(new URL("web/app/imports/ui", root))).filter((p) => /\.(jsx?|mjs)$/.test(p));
  for (const p of ui) assert.doesNotMatch(readFileSync(p, "utf8"), /^import [^\n]*vendor-icons\/(index|manifest)\.mjs/m, p);
});
