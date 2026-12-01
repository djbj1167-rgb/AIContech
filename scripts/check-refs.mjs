// 정적 점검: HTML의 스크립트·CSS 경로, JS 모듈의 import 경로와 이름이 실제로 있는지, 문법 오류가 없는지 확인한다.
// 사용법: npm run check   (브라우저 렌더링·3D 동작은 직접 열어 확인해야 한다.)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public');
const problems = [];
const problem = (file, msg) => problems.push(`${path.relative(root, file)}: ${msg}`);

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const files = walk(pub);
const html = files.filter((f) => f.endsWith('.html'));
const js = files.filter((f) => f.endsWith('.js') && !f.includes(`${path.sep}vendor${path.sep}`));

const exportsCache = new Map();
function exportsOf(file) {
  if (exportsCache.has(file)) return exportsCache.get(file);
  const src = fs.readFileSync(file, 'utf8');
  const names = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(',')) {
      const n = part.trim().split(/\s+as\s+/).pop();
      if (n) names.add(n);
    }
  }
  exportsCache.set(file, names);
  return names;
}

/** 가져오기만 하고 쓰지 않는 이름을 찾는다. */
function checkUnusedImports(file, src) {
  for (const m of src.matchAll(/import\s*(?:([\w$]+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*['"][^'"]+['"]/g)) {
    const names = [m[1], ...(m[2] ? m[2].split(',').map((p) => p.trim().split(/\s+as\s+/).pop()) : [])].filter(Boolean);
    for (const n of names) {
      const uses = src.match(new RegExp(`(?<![\\w$])${n.replace(/\$/g, '\\$')}(?![\\w$])`, 'g'))?.length ?? 0;
      if (uses <= 1) problem(file, `쓰지 않는 import '${n}'`);
    }
  }
}

const resolveSpec = (from, spec) => (spec.startsWith('/') ? path.join(pub, spec) : path.resolve(path.dirname(from), spec));

for (const f of html) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const ref = m[1];
    if (!ref.startsWith('/') || ref.startsWith('//')) continue;
    if (!fs.existsSync(path.join(pub, ref.split('?')[0]))) problem(f, `없는 파일 참조 ${ref}`);
  }
}

for (const f of js) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/import\s*(?:([\w$]+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*['"]([^'"]+)['"]/g)) {
    const [, , names, spec] = m;
    if (!spec.startsWith('.') && !spec.startsWith('/')) continue;
    const target = resolveSpec(f, spec);
    if (!fs.existsSync(target)) { problem(f, `없는 모듈 ${spec}`); continue; }
    if (names) {
      const have = exportsOf(target);
      for (const part of names.split(',')) {
        const n = part.trim().split(/\s+as\s+/)[0];
        if (n && !have.has(n)) problem(f, `${spec}에 export '${n}'이(가) 없음`);
      }
    }
  }
  checkUnusedImports(f, src);
  for (const m of src.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = m[1];
    if ((spec.startsWith('.') || spec.startsWith('/')) && !fs.existsSync(resolveSpec(f, spec))) problem(f, `없는 모듈 ${spec}`);
  }
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status !== 0) problem(f, `문법 오류\n${r.stderr.split('\n').slice(0, 5).join('\n')}`);
}

// 서버 파일도 문법만 확인한다.
for (const f of walk(path.join(root, 'server')).concat(walk(path.join(root, 'scripts'))).filter((x) => x.endsWith('.js') || x.endsWith('.mjs'))) {
  checkUnusedImports(f, fs.readFileSync(f, 'utf8'));
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status !== 0) problem(f, `문법 오류\n${r.stderr.split('\n').slice(0, 5).join('\n')}`);
}

console.log(`HTML ${html.length}개, 클라이언트 JS ${js.length}개를 점검했습니다.`);
if (problems.length) {
  console.log(`문제 ${problems.length}건`);
  for (const p of problems) console.log(` - ${p}`);
  process.exit(1);
}
console.log('문제 없음');
