#!/usr/bin/env node

'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const BUILD_DIR = path.join(ROOT, 'dist', 'extension');
const RELEASE_DIR = path.join(ROOT, 'release');
const REQUIRED_ICON_SIZES = ['16', '32', '48', '128'];
const FORBIDDEN_FILE_PATTERNS = [
  /(^|\/)\.git(\/|$)/,
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)\.env(?:\.|$)/,
  /(^|\/)\.DS_Store$/,
  /\.(?:log|map|mov)$/i,
  /(^|\/)(?:test|tests|__tests__)(\/|$)/i,
  /\.(?:spec|test)\.[cm]?[jt]sx?$/i
];
const REMOTE_CODE_PATTERNS = [
  /<script[^>]+\bsrc\s*=\s*["']https?:\/\//i,
  /\bimportScripts\s*\(\s*["']https?:\/\//i,
  /\bimport\s*\(\s*["']https?:\/\//i,
  /\bimport\s+[^;]*?\bfrom\s*["']https?:\/\//i,
  /\brequire\s*\(\s*["']https?:\/\//i,
  /\.src\s*=\s*["']https?:\/\//i
];

function readManifest(baseDir) {
  const manifestPath = path.join(baseDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Missing manifest.json at ${manifestPath}`);
  }

  try {
    return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    throw new Error(`Invalid manifest.json: ${error.message}`);
  }
}

function normalizeRelativePath(value, label, errors) {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push(`${label} must be a non-empty relative path.`);
    return null;
  }

  const normalized = value.replace(/\\/g, '/').replace(/^\/+/, '');
  if (
    normalized.startsWith('../') ||
    normalized.includes('/../') ||
    path.isAbsolute(value) ||
    /^[a-z]+:\/\//i.test(value)
  ) {
    errors.push(`${label} must reference a local file: ${value}`);
    return null;
  }

  return normalized;
}

function walkFiles(baseDir) {
  if (!fs.existsSync(baseDir)) return [];

  const files = [];
  const visit = (currentDir) => {
    for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
      const absolute = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        visit(absolute);
      } else if (entry.isFile()) {
        files.push(path.relative(baseDir, absolute).split(path.sep).join('/'));
      }
    }
  };

  visit(baseDir);
  return files.sort();
}

function globToRegExp(pattern) {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped.replace(/\*/g, '[^/]*')}$`);
}

function addReference(baseDir, files, value, label, errors, allowGlob = false) {
  const relative = normalizeRelativePath(value, label, errors);
  if (!relative) return;

  if (relative.includes('*')) {
    if (!allowGlob) {
      errors.push(`${label} cannot contain a wildcard: ${value}`);
      return;
    }

    const matches = walkFiles(baseDir).filter(file => globToRegExp(relative).test(file));
    if (matches.length === 0) {
      errors.push(`${label} does not match any files: ${value}`);
      return;
    }
    matches.forEach(file => files.add(file));
    return;
  }

  if (!fs.existsSync(path.join(baseDir, relative))) {
    errors.push(`${label} does not exist: ${value}`);
    return;
  }
  files.add(relative);
}

function addIconReferences(baseDir, files, value, label, errors) {
  if (typeof value === 'string') {
    addReference(baseDir, files, value, label, errors);
    return;
  }
  if (!value || typeof value !== 'object') return;

  for (const [size, iconPath] of Object.entries(value)) {
    addReference(baseDir, files, iconPath, `${label}.${size}`, errors);
  }
}

function addHtmlReferences(baseDir, files, errors) {
  const inspected = new Set();
  let foundNewHtml = true;

  while (foundNewHtml) {
    foundNewHtml = false;
    for (const relative of [...files]) {
      if (!relative.endsWith('.html') || inspected.has(relative)) continue;
      inspected.add(relative);
      foundNewHtml = true;

      const html = fs.readFileSync(path.join(baseDir, relative), 'utf8');
      const referencePattern = /<(?:script|img)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']|<link\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi;
      for (const match of html.matchAll(referencePattern)) {
        const value = match[1] || match[2];
        if (/^(?:data:|#)/i.test(value)) continue;
        const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(relative), value));
        addReference(baseDir, files, resolved, `${relative} reference`, errors);
      }
    }
  }
}

function collectPackageFiles(baseDir, manifest, errors) {
  const files = new Set(['manifest.json']);

  addIconReferences(baseDir, files, manifest.icons, 'icons', errors);
  addIconReferences(baseDir, files, manifest.action && manifest.action.default_icon, 'action.default_icon', errors);

  const directReferences = [
    ['action.default_popup', manifest.action && manifest.action.default_popup],
    ['background.service_worker', manifest.background && manifest.background.service_worker],
    ['options_page', manifest.options_page],
    ['options_ui.page', manifest.options_ui && manifest.options_ui.page],
    ['devtools_page', manifest.devtools_page],
    ['side_panel.default_path', manifest.side_panel && manifest.side_panel.default_path]
  ];
  for (const [label, value] of directReferences) {
    if (value) addReference(baseDir, files, value, label, errors);
  }

  for (const [name, value] of Object.entries(manifest.chrome_url_overrides || {})) {
    addReference(baseDir, files, value, `chrome_url_overrides.${name}`, errors);
  }

  for (const [index, script] of (manifest.content_scripts || []).entries()) {
    for (const [fileIndex, value] of (script.js || []).entries()) {
      addReference(baseDir, files, value, `content_scripts[${index}].js[${fileIndex}]`, errors);
    }
    for (const [fileIndex, value] of (script.css || []).entries()) {
      addReference(baseDir, files, value, `content_scripts[${index}].css[${fileIndex}]`, errors);
    }
  }

  for (const [index, value] of (manifest.background && manifest.background.scripts || []).entries()) {
    addReference(baseDir, files, value, `background.scripts[${index}]`, errors);
  }

  for (const [index, resourceGroup] of (manifest.web_accessible_resources || []).entries()) {
    for (const [resourceIndex, value] of (resourceGroup.resources || []).entries()) {
      addReference(
        baseDir,
        files,
        value,
        `web_accessible_resources[${index}].resources[${resourceIndex}]`,
        errors,
        true
      );
    }
  }

  addHtmlReferences(baseDir, files, errors);
  return [...files].sort();
}

function validateManifest(manifest, errors) {
  if (manifest.manifest_version !== 3) errors.push('manifest_version must be 3.');

  for (const key of ['name', 'version', 'description']) {
    if (typeof manifest[key] !== 'string' || !manifest[key].trim()) {
      errors.push(`${key} must be a non-empty string.`);
    }
  }

  if (typeof manifest.name === 'string' && manifest.name.length > 75) {
    errors.push('name must be no more than 75 characters.');
  }
  if (typeof manifest.description === 'string' && manifest.description.length > 132) {
    errors.push('description must be no more than 132 characters.');
  }
  if (typeof manifest.version === 'string' && !/^\d+(?:\.\d+){0,3}$/.test(manifest.version)) {
    errors.push('version must contain one to four dot-separated numeric components.');
  }

  if (!manifest.icons || typeof manifest.icons !== 'object') {
    errors.push('icons must be declared for Chrome Web Store upload.');
  } else {
    for (const size of REQUIRED_ICON_SIZES) {
      if (!manifest.icons[size]) errors.push(`icons.${size} is required.`);
    }
  }

  const permissions = manifest.permissions || [];
  const unexpectedPermissions = permissions.filter(permission => permission !== 'storage');
  if (unexpectedPermissions.length > 0) {
    errors.push(`Unexpected permissions for this extension: ${unexpectedPermissions.join(', ')}`);
  }
  if (!permissions.includes('storage')) {
    errors.push('The storage permission is required because the extension uses chrome.storage.');
  }
  if (Array.isArray(manifest.host_permissions) && manifest.host_permissions.length > 0) {
    errors.push('host_permissions are not needed; static content_scripts.matches already declares where this extension runs.');
  }
}

function validatePackagedFiles(baseDir, files, errors, checkAllFiles) {
  const filesToCheck = checkAllFiles ? walkFiles(baseDir) : files;

  for (const relative of filesToCheck) {
    if (FORBIDDEN_FILE_PATTERNS.some(pattern => pattern.test(relative))) {
      errors.push(`Forbidden development artifact in package: ${relative}`);
    }
  }

  for (const relative of files) {
    const absolute = path.join(baseDir, relative);
    if (!fs.existsSync(absolute)) continue;
    if (!/\.(?:js|html)$/i.test(relative)) continue;

    const contents = fs.readFileSync(absolute, 'utf8');
    if (REMOTE_CODE_PATTERNS.some(pattern => pattern.test(contents))) {
      errors.push(`Remote executable code reference found in ${relative}`);
    }

    for (const match of contents.matchAll(/["'`](graphics\/[^"'`]+|icons\/[^"'`]+)["'`]/g)) {
      const assetPath = match[1];
      if (!assetPath.includes('*') && !fs.existsSync(path.join(baseDir, assetPath))) {
        errors.push(`Broken local asset reference in ${relative}: ${assetPath}`);
      }
    }
  }

  if (checkAllFiles) {
    const expected = new Set(files);
    for (const relative of walkFiles(baseDir)) {
      if (!expected.has(relative)) errors.push(`Unexpected file in package: ${relative}`);
    }
  }
}

function validateSourceRendererFiles(baseDir, files, warnings) {
  const packagedFiles = new Set(files);
  const sourceRendererFiles = walkFiles(baseDir).filter(file => /^[^/]+Renderer\.js$/.test(file));

  for (const relative of sourceRendererFiles) {
    if (!packagedFiles.has(relative)) {
      warnings.push(`Source renderer is not packaged: ${relative}. Remove/archive it or list it in manifest.json.`);
    }
  }
}

function validateJavaScript(baseDir, files, errors) {
  for (const relative of files.filter(file => file.endsWith('.js'))) {
    const result = spawnSync(process.execPath, ['--check', path.join(baseDir, relative)], {
      encoding: 'utf8'
    });
    if (result.status !== 0) {
      errors.push(`JavaScript syntax error in ${relative}: ${(result.stderr || result.stdout).trim()}`);
    }
  }
}

function validatePackage(baseDir, checkAllFiles) {
  const errors = [];
  const warnings = [];
  let manifest;

  try {
    manifest = readManifest(baseDir);
  } catch (error) {
    errors.push(error.message);
  }

  let files = [];
  if (manifest) {
    validateManifest(manifest, errors);
    files = collectPackageFiles(baseDir, manifest, errors);
    validatePackagedFiles(baseDir, files, errors, checkAllFiles);
    validateSourceRendererFiles(baseDir, files, warnings);
    validateJavaScript(baseDir, files, errors);
  }

  if (errors.length > 0) {
    throw new Error(`Extension validation failed:\n- ${errors.join('\n- ')}`);
  }

  for (const warning of warnings) {
    console.warn(`Warning: ${warning}`);
  }

  console.log(`Validated ${files.length} packaged files in ${path.relative(ROOT, baseDir) || '.'}.`);
  return { manifest, files, warnings };
}

function buildPackage() {
  const { files } = validatePackage(ROOT, false);
  fs.rmSync(BUILD_DIR, { recursive: true, force: true });

  for (const relative of files) {
    const source = path.join(ROOT, relative);
    const destination = path.join(BUILD_DIR, relative);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
  }

  validatePackage(BUILD_DIR, true);
  console.log(`Built unpacked extension at ${path.relative(ROOT, BUILD_DIR)}.`);
}

function getZipPath(manifest) {
  const safeName = manifest.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return path.join(RELEASE_DIR, `${safeName}-${manifest.version}.zip`);
}

function createZip() {
  if (!fs.existsSync(BUILD_DIR)) {
    throw new Error('Missing dist/extension. Run npm run build first.');
  }

  const { manifest } = validatePackage(BUILD_DIR, true);
  const zipPath = getZipPath(manifest);
  fs.mkdirSync(RELEASE_DIR, { recursive: true });
  fs.rmSync(zipPath, { force: true });

  const packageFiles = walkFiles(BUILD_DIR);
  const zipResult = spawnSync('zip', ['-X', '-q', zipPath, ...packageFiles], {
    cwd: BUILD_DIR,
    encoding: 'utf8'
  });
  if (zipResult.status !== 0) {
    throw new Error(`zip failed: ${(zipResult.stderr || zipResult.stdout).trim()}`);
  }

  const inspectResult = spawnSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' });
  if (inspectResult.status !== 0) {
    throw new Error(`Unable to inspect ZIP: ${(inspectResult.stderr || inspectResult.stdout).trim()}`);
  }

  const entries = inspectResult.stdout.trim().split(/\r?\n/).filter(Boolean);
  if (!entries.includes('manifest.json')) {
    throw new Error('ZIP validation failed: manifest.json is not at the ZIP root.');
  }
  if (entries.some(entry => FORBIDDEN_FILE_PATTERNS.some(pattern => pattern.test(entry)))) {
    throw new Error('ZIP validation failed: forbidden development artifacts are present.');
  }

  console.log(`Created and inspected ${path.relative(ROOT, zipPath)} (${entries.length} files).`);
  return zipPath;
}

function main() {
  const command = process.argv[2];

  if (command === 'build') {
    buildPackage();
  } else if (command === 'validate') {
    if (!fs.existsSync(BUILD_DIR)) {
      throw new Error('Missing dist/extension. Run npm run build first.');
    }
    validatePackage(BUILD_DIR, true);
  } else if (command === 'zip') {
    createZip();
  } else if (command === 'prepare') {
    buildPackage();
    createZip();
  } else {
    throw new Error('Usage: node tools/package-extension.js <build|validate|zip|prepare>');
  }
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
